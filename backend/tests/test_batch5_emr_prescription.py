from datetime import datetime, timedelta, timezone
from decimal import Decimal

import pytest
from sqlalchemy import select
from sqlalchemy.orm import selectinload

from app.models.medical import ChiDinh, DichVu, DonThuoc, LuotKham
from tests.test_clinical_skeleton import _dam_bao_ma_icd10

RX_ITEMS = [
    {
        "ten_thuoc": "Amlodipin 5mg",
        "hoat_chat": "Amlodipine",
        "don_vi_tinh": "Viên",
        "so_luong": 30,
        "lieu_sang": "1",
        "so_ngay_dung": 30,
        "cach_dung": "Sáng 1 viên sau ăn",
    }
]


async def _start_encounter(api_client, booking, db_session, token, minutes=0):
    lich = await booking.tao_lich(booking.bn_a, booking.bs_x, datetime.now(timezone.utc) + timedelta(minutes=minutes))
    res = await api_client.post(
        "/api/v1/clinical/encounters",
        json={"lich_kham_id": lich.id, "ly_do_vao_kham": "Đau đầu, chóng mặt"},
        headers=token,
    )
    assert res.status_code == 201, res.text
    enc_id = res.json()["data"]["id"]
    await _dam_bao_ma_icd10(db_session, "I10", "Tăng huyết áp vô căn")
    res_dx = await api_client.post(
        f"/api/v1/clinical/encounters/{enc_id}/diagnoses",
        json={"ma_icd10": "I10", "ten_benh_chan_doan": "Tăng huyết áp vô căn", "loai_chan_doan": "chinh"},
        headers=token,
    )
    assert res_dx.status_code in (200, 201), res_dx.text
    return enc_id


async def _create_prescription(api_client, token, enc_id):
    res = await api_client.post(
        f"/api/v1/clinical/encounters/{enc_id}/prescriptions",
        json={"loi_dan": "Uống buổi sáng", "danh_sach_thuoc": RX_ITEMS},
        headers=token,
    )
    assert res.status_code == 201, res.text
    return res.json()["data"]["id"]


async def _sign(api_client, token, rx_id):
    res_validate = await api_client.post(f"/api/v1/clinical/prescriptions/{rx_id}/validate", headers=token)
    assert res_validate.status_code == 200, res_validate.text
    res_sign = await api_client.post(
        f"/api/v1/clinical/prescriptions/{rx_id}/sign", json={"chu_ky_so": f"SIG-B5-{rx_id}"}, headers=token
    )
    assert res_sign.status_code == 200, res_sign.text


async def _complete(api_client, token, enc_id):
    return await api_client.post(
        f"/api/v1/clinical/encounters/{enc_id}/complete",
        json={"ket_luan_dieu_tri": "Huyết áp ổn định", "loi_dan_bac_si": "Ăn nhạt"},
        headers=token,
    )


@pytest.mark.asyncio
async def test_complete_rejects_unsigned_prescription(api_client, booking, db_session):
    token = booking.tokens["bs_x"]
    enc_id = await _start_encounter(api_client, booking, db_session, token)
    rx_id = await _create_prescription(api_client, token, enc_id)

    res_unsigned = await _complete(api_client, token, enc_id)
    assert res_unsigned.status_code == 422
    assert "chưa được ký" in res_unsigned.json()["message"]

    await _sign(api_client, token, rx_id)
    res_signed = await _complete(api_client, token, enc_id)
    assert res_signed.status_code == 200, res_signed.text
    assert res_signed.json()["data"]["is_locked"] is True


@pytest.mark.asyncio
async def test_complete_keeps_existing_conclusion_when_field_omitted(api_client, booking, db_session):
    token = booking.tokens["bs_x"]
    enc_id = await _start_encounter(api_client, booking, db_session, token)
    lk = await db_session.get(LuotKham, enc_id)
    lk.loi_dan_bac_si = "Tái khám sau 2 tuần"
    await db_session.flush()

    res = await api_client.post(
        f"/api/v1/clinical/encounters/{enc_id}/complete",
        json={"ket_luan_dieu_tri": "Ổn định"},
        headers=token,
    )
    assert res.status_code == 200, res.text
    await db_session.refresh(lk)
    assert lk.loi_dan_bac_si == "Tái khám sau 2 tuần"


@pytest.mark.asyncio
async def test_signed_prescription_cannot_be_overwritten_by_workspace_sync(api_client, booking, db_session):
    token = booking.tokens["bs_x"]
    enc_id = await _start_encounter(api_client, booking, db_session, token)
    rx_id = await _create_prescription(api_client, token, enc_id)
    await _sign(api_client, token, rx_id)

    res_sync = await api_client.put(
        "/api/v1/clinical/workspace-state",
        json={
            "encounters": {
                str(enc_id): {
                    "id": enc_id,
                    "trang_thai_don_thuoc": "DRAFT",
                    "danh_sach_thuoc": [
                        {"ten_thuoc": "Thuốc chèn sau khi ký", "don_vi_tinh": "Viên", "sang": "1", "so_ngay_dung": 3}
                    ],
                }
            }
        },
        headers=token,
    )
    assert res_sync.status_code == 200, res_sync.text

    rx = (
        await db_session.execute(
            select(DonThuoc).options(selectinload(DonThuoc.danh_sach_chi_tiet)).where(DonThuoc.id == rx_id)
        )
    ).scalar_one()
    await db_session.refresh(rx, attribute_names=["danh_sach_chi_tiet", "trang_thai"])
    assert rx.trang_thai == "SIGNED"
    assert [item.ten_thuoc for item in rx.danh_sach_chi_tiet] == ["Amlodipin 5mg"]


@pytest.mark.asyncio
async def test_workspace_sync_cannot_self_sign_prescription(api_client, booking, db_session):
    token = booking.tokens["bs_x"]
    enc_id = await _start_encounter(api_client, booking, db_session, token)

    res_sync = await api_client.put(
        "/api/v1/clinical/workspace-state",
        json={
            "encounters": {
                str(enc_id): {
                    "id": enc_id,
                    "trang_thai_don_thuoc": "SIGNED",
                    "chu_ky_so": "SHA256:SIG:FAKE",
                    "danh_sach_thuoc": [
                        {"ten_thuoc": "Paracetamol 500mg", "don_vi_tinh": "Viên", "sang": "1", "toi": "1", "so_ngay_dung": 3}
                    ],
                }
            }
        },
        headers=token,
    )
    assert res_sync.status_code == 200, res_sync.text

    rx = (
        await db_session.execute(
            select(DonThuoc).options(selectinload(DonThuoc.danh_sach_chi_tiet)).where(DonThuoc.luot_kham_id == enc_id)
        )
    ).scalar_one()
    assert rx.trang_thai == "DRAFT"
    assert rx.danh_sach_chi_tiet[0].so_luong == 6


@pytest.mark.asyncio
async def test_workspace_rejects_invalid_icd_and_multiple_primary(api_client, booking, db_session):
    token = booking.tokens["bs_x"]
    enc_id = await _start_encounter(api_client, booking, db_session, token)

    def payload(diagnoses):
        return {"encounters": {str(enc_id): {"id": enc_id, "danh_sach_chan_doan": diagnoses}}}

    res_format = await api_client.put(
        "/api/v1/clinical/workspace-state",
        json=payload([{"ma_icd10": "abc", "ten_benh_chan_doan": "Sai mã", "loai_chan_doan": "chinh"}]),
        headers=token,
    )
    assert res_format.status_code == 422

    res_two_primary = await api_client.put(
        "/api/v1/clinical/workspace-state",
        json=payload([
            {"ma_icd10": "I10", "ten_benh_chan_doan": "Tăng huyết áp", "loai_chan_doan": "chinh"},
            {"ma_icd10": "J02.9", "ten_benh_chan_doan": "Viêm họng cấp", "loai_chan_doan": "chinh"},
        ]),
        headers=token,
    )
    assert res_two_primary.status_code == 422
    assert "một chẩn đoán chính" in res_two_primary.json()["message"]

    lk = (
        await db_session.execute(
            select(LuotKham).options(selectinload(LuotKham.danh_sach_chan_doan)).where(LuotKham.id == enc_id)
        )
    ).scalar_one()
    assert [d.ma_icd10 for d in lk.danh_sach_chan_doan] == ["I10"]


@pytest.mark.asyncio
async def test_patient_only_sees_clinical_content_after_lock(api_client, booking, db_session):
    token_bs = booking.tokens["bs_x"]
    token_bn = booking.tokens["bn_a"]
    enc_id = await _start_encounter(api_client, booking, db_session, token_bs)
    lk = await db_session.get(LuotKham, enc_id)
    lk.benh_su = "Bệnh sử nháp chưa duyệt"
    lk.ket_luan_dieu_tri = "Kết luận nháp"
    await db_session.flush()

    res_records = await api_client.get("/api/v1/patient/medical-records", headers=token_bn)
    assert res_records.status_code == 200, res_records.text
    record = next(r for r in res_records.json()["data"] if r["luot_kham_id"] == enc_id)
    assert record["benh_su"] is None
    assert record["ket_luan_dieu_tri"] is None
    assert record["danh_sach_chan_doan"] == []
    assert record["ma_icd10"] == "N/A"

    res_detail = await api_client.get(f"/api/v1/clinical/encounters/{enc_id}", headers=token_bn)
    assert res_detail.status_code == 403
    res_history = await api_client.get("/api/v1/clinical/my-history", headers=token_bn)
    assert res_history.status_code == 200
    assert enc_id not in [e["id"] for e in res_history.json()["data"]]

    res_lock = await _complete(api_client, token_bs, enc_id)
    assert res_lock.status_code == 200, res_lock.text

    res_detail_locked = await api_client.get(f"/api/v1/clinical/encounters/{enc_id}", headers=token_bn)
    assert res_detail_locked.status_code == 200
    res_history_locked = await api_client.get("/api/v1/clinical/my-history", headers=token_bn)
    assert enc_id in [e["id"] for e in res_history_locked.json()["data"]]


@pytest.mark.asyncio
async def test_only_admin_approves_amendment_and_original_record_is_kept(api_client, booking, db_session):
    token_x = booking.tokens["bs_x"]
    token_y = booking.tokens["bs_y"]
    token_admin = booking.tokens["admin"]
    enc_id = await _start_encounter(api_client, booking, db_session, token_x)
    res_lock = await _complete(api_client, token_x, enc_id)
    assert res_lock.status_code == 200, res_lock.text

    res_req = await api_client.post(
        f"/api/v1/clinical/encounters/{enc_id}/amendments",
        json={
            "thuc_the_loai": "KET_LUAN",
            "thuc_the_id": enc_id,
            "ly_do_ma": "BO_SUNG_LOI_DAN",
            "ly_do_text": "Bổ sung lời dặn",
            "noi_dung_moi_json": {"loi_dan_bac_si": "Kiêng muối hoàn toàn"},
            "muc_do_nghiem_trong": "THAP",
        },
        headers=token_x,
    )
    assert res_req.status_code == 201, res_req.text
    amend_id = res_req.json()["data"]["id"]

    res_other_doctor = await api_client.post(
        f"/api/v1/clinical/amendments/{amend_id}/approve", json={"ghi_chu": "Duyệt hộ"}, headers=token_y
    )
    assert res_other_doctor.status_code == 403

    res_admin = await api_client.post(
        f"/api/v1/clinical/amendments/{amend_id}/approve", json={"ghi_chu": "Đồng ý"}, headers=token_admin
    )
    assert res_admin.status_code == 200, res_admin.text

    lk = await db_session.get(LuotKham, enc_id)
    await db_session.refresh(lk)
    assert lk.loi_dan_bac_si == "Ăn nhạt"


@pytest.mark.asyncio
async def test_locked_encounter_blocks_prescription_and_cls_changes(api_client, booking, db_session):
    token = booking.tokens["bs_x"]
    enc_id = await _start_encounter(api_client, booking, db_session, token)
    rx_id = await _create_prescription(api_client, token, enc_id)
    await _sign(api_client, token, rx_id)
    res_lock = await _complete(api_client, token, enc_id)
    assert res_lock.status_code == 200, res_lock.text

    res_supersede = await api_client.post(
        f"/api/v1/clinical/prescriptions/{rx_id}/supersede",
        json={"ly_do": "Đổi thuốc", "danh_sach_thuoc": RX_ITEMS},
        headers=token,
    )
    assert res_supersede.status_code in (409, 422)

    dich_vu = DichVu(
        ma_dich_vu=f"DV-B5-{booking.suffix}",
        ten_dich_vu="Điện tâm đồ",
        ma_nhom_byt="TDCN",
        don_gia=Decimal("100000.00"),
        don_vi_tinh="Lần",
        is_active=True,
    )
    db_session.add(dich_vu)
    await db_session.flush()
    order = ChiDinh(
        luot_kham_id=enc_id,
        dich_vu_id=dich_vu.id,
        so_luong=1,
        don_gia_tai_thoi_diem=Decimal("100000.00"),
        trang_thai="cho_thuc_hien",
    )
    db_session.add(order)
    await db_session.flush()

    res_cancel = await api_client.post(f"/api/v1/subclinical/orders/{order.id}/cancel", headers=token)
    assert res_cancel.status_code == 409
    assert "đã khóa" in res_cancel.json()["message"]


@pytest.mark.asyncio
async def test_admin_cannot_sign_prescription(api_client, booking, db_session):
    token = booking.tokens["bs_x"]
    enc_id = await _start_encounter(api_client, booking, db_session, token)
    rx_id = await _create_prescription(api_client, token, enc_id)
    res_validate = await api_client.post(f"/api/v1/clinical/prescriptions/{rx_id}/validate", headers=token)
    assert res_validate.status_code == 200, res_validate.text

    res_admin_sign = await api_client.post(
        f"/api/v1/clinical/prescriptions/{rx_id}/sign",
        json={"chu_ky_so": "SIG-ADMIN"},
        headers=booking.tokens["admin"],
    )
    assert res_admin_sign.status_code in (403, 404)
    rx = await db_session.get(DonThuoc, rx_id)
    await db_session.refresh(rx)
    assert rx.trang_thai == "VALIDATED"


@pytest.mark.asyncio
async def test_allergy_check_detects_combination_drug_without_blocking(api_client, booking, db_session):
    booking.bn_a.di_ung_thuoc = "Amoxicillin (nổi mề đay)"
    await db_session.flush()

    res = await api_client.post(
        "/api/v1/clinical/allergy-check",
        json={"patient_id": booking.bn_a.id, "active_ingredient": "Amoxicillin + Clavulanic Acid", "drug_name": "Augmentin 1g"},
        headers=booking.tokens["bs_x"],
    )
    assert res.status_code == 200, res.text
    data = res.json()["data"]
    assert data["has_conflict"] is True
    assert data["is_blocked"] is False

    res_safe = await api_client.post(
        "/api/v1/clinical/allergy-check",
        json={"patient_id": booking.bn_a.id, "active_ingredient": "Paracetamol", "drug_name": "Panadol"},
        headers=booking.tokens["bs_x"],
    )
    assert res_safe.json()["data"]["has_conflict"] is False


@pytest.mark.asyncio
async def test_copy_prescription_maps_items_from_previous_visit(api_client, booking, db_session):
    token = booking.tokens["bs_x"]
    enc_old = await _start_encounter(api_client, booking, db_session, token)
    rx_old = await _create_prescription(api_client, token, enc_old)
    await _sign(api_client, token, rx_old)
    assert (await _complete(api_client, token, enc_old)).status_code == 200

    enc_new = await _start_encounter(api_client, booking, db_session, token, minutes=30)
    res_copy = await api_client.post(
        f"/api/v1/clinical/encounters/{enc_new}/copy-prescription/{rx_old}", headers=token
    )
    assert res_copy.status_code == 201, res_copy.text
    items = res_copy.json()["data"]["danh_sach_chi_tiet"]
    assert len(items) == 1
    assert items[0]["ten_thuoc"] == "Amlodipin 5mg"
    assert items[0]["hoat_chat"] == "Amlodipine"
    assert items[0]["lieu_sang"] == "1"
    assert res_copy.json()["data"]["trang_thai"] == "DRAFT"


@pytest.mark.asyncio
async def test_seal_and_sign_route_is_removed(api_client, booking, db_session):
    token = booking.tokens["bs_x"]
    enc_id = await _start_encounter(api_client, booking, db_session, token)
    res = await api_client.post(f"/api/v1/clinical/encounters/{enc_id}/seal-and-sign", json={}, headers=token)
    assert res.status_code in (404, 405)
