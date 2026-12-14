from datetime import datetime, timedelta, timezone
from decimal import Decimal
from types import SimpleNamespace
from unittest.mock import patch

import pytest
from sqlalchemy import func, select

from app.models.medical import ChiDinh, ChiTietHoaDon, DichVu, GiaoDichThanhToan, HoaDon
from app.services.billing.cashier_service import cashier_service


def _mock_sepay_settings(token: str = "test_merge_sepay_tok"):
    return patch(
        "app.services.billing.cashier_webhook_service.settings",
        SimpleNamespace(is_hosted=False, DEBUG=False, SEPAY_WEBHOOK_TOKEN=token, SEPAY_API_KEY=None),
    )


async def _create_encounter_invoice(
    api_client,
    booking,
    db_session,
    service_name: str,
    price: float,
    reason: str,
    slot_offset_min: int = 0,
):
    now = datetime.now(timezone.utc) + timedelta(minutes=slot_offset_min)
    lich = await booking.tao_lich(booking.bn_a, booking.bs_x, now)
    res_start = await api_client.post(
        "/api/v1/clinical/encounters",
        json={"lich_kham_id": lich.id, "ly_do_vao_kham": reason},
        headers=booking.tokens["bs_x"],
    )
    assert res_start.status_code == 201, res_start.text
    enc_id = res_start.json()["data"]["id"]

    dv = DichVu(
        ma_dich_vu=f"CLS-{booking.suffix}-{abs(hash(service_name)) % 100000}",
        ten_dich_vu=service_name,
        don_gia=Decimal(str(price)),
        don_vi_tinh="Lần",
        is_active=True,
    )
    db_session.add(dv)
    await db_session.flush()

    res_order = await api_client.post(
        f"/api/v1/clinical/encounters/{enc_id}/orders",
        json={"dich_vu_id": dv.id, "so_luong": 1},
        headers=booking.tokens["bs_x"],
    )
    assert res_order.status_code == 201, res_order.text
    chi_dinh_id = res_order.json()["data"]["id"]

    res_bill = await api_client.post(
        "/api/v1/cashier/invoices",
        json={"luot_kham_id": enc_id, "mien_giam": 0},
        headers=booking.tokens["admin"],
    )
    assert res_bill.status_code == 201, res_bill.text
    return enc_id, chi_dinh_id, res_bill.json()["data"]


@pytest.mark.asyncio
async def test_merge_invoices_preserves_service_lines_and_auto_reconciles_sepay(api_client, booking, db_session):
    token_admin = booking.tokens["admin"]
    enc1_id, cd1_id, inv1 = await _create_encounter_invoice(
        api_client, booking, db_session, "Xét nghiệm công thức máu", 180000, "Khám đợt 1", slot_offset_min=0
    )
    enc2_id, cd2_id, inv2 = await _create_encounter_invoice(
        api_client, booking, db_session, "Siêu âm ổ bụng tổng quát", 270000, "Khám đợt 2", slot_offset_min=30
    )

    merge_res = await api_client.post(
        "/api/v1/cashier/invoices/merge",
        json={"invoice_ids": [inv1["id"], inv2["id"]], "ghi_chu": "Gộp quét 1 QR"},
        headers=token_admin,
    )
    assert merge_res.status_code == 201, merge_res.text
    merged = merge_res.json()["data"]
    assert merged["ma_hoa_don"].startswith("HD-")
    assert merged["luot_kham_id"] is None
    assert merged["trang_thai"] == "chua_thu"

    expected_total = Decimal(str(inv1["thuc_thu"])) + Decimal(str(inv2["thuc_thu"]))
    assert Decimal(str(merged["thuc_thu"])) == expected_total

    line_names = [line["ten_khoan_thu"] for line in merged["chi_tiet_hoa_don"]]
    assert "Xét nghiệm công thức máu" in line_names
    assert "Siêu âm ổ bụng tổng quát" in line_names
    assert len(line_names) == len(inv1["chi_tiet_hoa_don"]) + len(inv2["chi_tiet_hoa_don"])
    assert all(line.get("ghi_chu") for line in merged["chi_tiet_hoa_don"])

    child1 = (await db_session.execute(select(HoaDon).where(HoaDon.id == inv1["id"]))).scalar_one()
    child2 = (await db_session.execute(select(HoaDon).where(HoaDon.id == inv2["id"]))).scalar_one()
    assert child1.trang_thai == "da_gop"
    assert child2.trang_thai == "da_gop"

    unbilled_res = await api_client.get("/api/v1/cashier/unbilled-encounters", headers=token_admin)
    assert unbilled_res.status_code == 200
    unbilled_ids = {item["luot_kham_id"] for item in unbilled_res.json()["data"]["items"]}
    assert enc1_id not in unbilled_ids
    assert enc2_id not in unbilled_ids

    list_all_res = await api_client.get("/api/v1/cashier/invoices?trang_thai=tat_ca&page_size=200", headers=token_admin)
    assert list_all_res.status_code == 200
    listed_ids = {item["id"] for item in list_all_res.json()["data"]["items"]}
    assert merged["id"] in listed_ids
    assert inv1["id"] not in listed_ids
    assert inv2["id"] not in listed_ids

    sync_res = await cashier_service.sync_pending_invoice_if_exists(enc1_id, db_session)
    assert sync_res is None

    compact_code = merged["ma_hoa_don"].replace("-", "")
    with _mock_sepay_settings("tok_merge_1"):
        underpay = await api_client.post(
            "/api/v1/cashier/webhook/sepay",
            headers={"Authorization": "Apikey tok_merge_1"},
            json={
                "id": 880001,
                "gateway": "MBBank",
                "transferType": "in",
                "transferAmount": float(expected_total - Decimal("10000")),
                "referenceCode": "FT_UNDER",
                "content": f"CLINIC {compact_code}",
            },
        )
        assert underpay.status_code == 200
        assert underpay.json()["data"]["success"] is False

        ok_pay = await api_client.post(
            "/api/v1/cashier/webhook/sepay",
            headers={"Authorization": "Apikey tok_merge_1"},
            json={
                "id": 880002,
                "gateway": "MBBank",
                "transferType": "in",
                "transferAmount": float(expected_total),
                "referenceCode": "FT_MERGE_OK",
                "content": f"CLINIC {compact_code} {booking.bn_a.ma_dinh_danh_y_te}",
            },
        )
        replay_pay = await api_client.post(
            "/api/v1/cashier/webhook/sepay",
            headers={"Authorization": "Apikey tok_merge_1"},
            json={
                "id": 880002,
                "gateway": "MBBank",
                "transferType": "in",
                "transferAmount": float(expected_total),
                "referenceCode": "FT_MERGE_OK",
                "content": f"CLINIC {compact_code} {booking.bn_a.ma_dinh_danh_y_te}",
            },
        )

    assert ok_pay.status_code == 200
    assert ok_pay.json()["data"]["success"] is True
    assert ok_pay.json()["data"]["invoice_id"] == merged["id"]
    assert replay_pay.status_code == 200 and replay_pay.json()["data"]["success"] is True

    tx_cnt = (
        await db_session.execute(
            select(func.count(GiaoDichThanhToan.id)).where(GiaoDichThanhToan.hoa_don_id == merged["id"])
        )
    ).scalar_one()
    assert tx_cnt == 1

    detail_res = await api_client.get(f"/api/v1/cashier/invoices/{merged['id']}", headers=token_admin)
    assert detail_res.status_code == 200
    detail = detail_res.json()["data"]
    assert detail["trang_thai"] == "da_thu"
    assert detail["phuong_thuc_thanh_toan"] == "chuyen_khoan"
    assert len(detail["chi_tiet_hoa_don"]) == len(line_names)

    cd1 = (await db_session.execute(select(ChiDinh).where(ChiDinh.id == cd1_id))).scalar_one()
    cd2 = (await db_session.execute(select(ChiDinh).where(ChiDinh.id == cd2_id))).scalar_one()
    assert cd1.trang_thai == "da_thanh_toan"
    assert cd2.trang_thai == "da_thanh_toan"

    unmerge_after_paid = await api_client.post(
        f"/api/v1/cashier/invoices/{merged['id']}/unmerge",
        headers=token_admin,
    )
    assert unmerge_after_paid.status_code == 409


@pytest.mark.asyncio
async def test_merge_validation_and_unmerge_before_payment(api_client, booking, db_session):
    token_admin = booking.tokens["admin"]
    _, _, inv_a1 = await _create_encounter_invoice(
        api_client, booking, db_session, "Nội soi tai mũi họng", 220000, "Khám TMH 1", slot_offset_min=0
    )
    _, _, inv_a2 = await _create_encounter_invoice(
        api_client, booking, db_session, "Đo thính lực", 150000, "Khám TMH 2", slot_offset_min=30
    )

    now = datetime.now(timezone.utc) + timedelta(minutes=60)
    lich_b = await booking.tao_lich(booking.bn_b, booking.bs_x, now)
    enc_b = await api_client.post(
        "/api/v1/clinical/encounters",
        json={"lich_kham_id": lich_b.id, "ly_do_vao_kham": "Khám BN B"},
        headers=booking.tokens["bs_x"],
    )
    inv_b = await api_client.post(
        "/api/v1/cashier/invoices",
        json={"luot_kham_id": enc_b.json()["data"]["id"], "mien_giam": 0},
        headers=token_admin,
    )

    diff_patient_res = await api_client.post(
        "/api/v1/cashier/invoices/merge",
        json={"invoice_ids": [inv_a1["id"], inv_b.json()["data"]["id"]]},
        headers=token_admin,
    )
    assert diff_patient_res.status_code == 422

    dup_res = await api_client.post(
        "/api/v1/cashier/invoices/merge",
        json={"invoice_ids": [inv_a1["id"], inv_a1["id"]]},
        headers=token_admin,
    )
    assert dup_res.status_code == 422

    merge_res = await api_client.post(
        "/api/v1/cashier/invoices/merge",
        json={"invoice_ids": [inv_a1["id"], inv_a2["id"]]},
        headers=token_admin,
    )
    assert merge_res.status_code == 201
    merged_id = merge_res.json()["data"]["id"]

    remerge_res = await api_client.post(
        "/api/v1/cashier/invoices/merge",
        json={"invoice_ids": [inv_a1["id"], inv_b.json()["data"]["id"]]},
        headers=token_admin,
    )
    assert remerge_res.status_code == 422

    unmerge_res = await api_client.post(
        f"/api/v1/cashier/invoices/{merged_id}/unmerge",
        headers=token_admin,
    )
    assert unmerge_res.status_code == 200
    assert unmerge_res.json()["data"]["trang_thai"] == "da_huy"

    c1 = (await db_session.execute(select(HoaDon).where(HoaDon.id == inv_a1["id"]))).scalar_one()
    c2 = (await db_session.execute(select(HoaDon).where(HoaDon.id == inv_a2["id"]))).scalar_one()
    assert c1.trang_thai == "chua_thu"
    assert c2.trang_thai == "chua_thu"
