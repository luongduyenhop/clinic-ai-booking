from types import SimpleNamespace
from unittest.mock import patch

import pytest
from sqlalchemy import select

from app.models.compliance import NhatKyTruyCapDuLieuYTe
from app.models.user import VaiTroEnum
from app.services.ai_triage.typesafe_triage_service import TypeSafeTriageService
from tests.test_p2_prescription_gateway_and_compliance import _create_encounter_and_draft_rx

SEPAY_TOKEN = "tok_batch8"


def _sepay_settings():
    return patch(
        "app.services.billing.cashier_webhook_service.settings",
        SimpleNamespace(is_hosted=False, DEBUG=False, SEPAY_WEBHOOK_TOKEN=SEPAY_TOKEN, SEPAY_API_KEY=None),
    )


async def _sign(api_client, booking, db_session, drug):
    enc_id, rx_id = await _create_encounter_and_draft_rx(api_client, booking, db_session, drug)
    token = booking.tokens["bs_x"]
    assert (await api_client.post(f"/api/v1/clinical/prescriptions/{rx_id}/validate", headers=token)).status_code == 200
    res = await api_client.post(
        f"/api/v1/clinical/prescriptions/{rx_id}/sign",
        json={"chu_ky_so": f"SHA256:SIG:{enc_id}:B8"},
        headers=token,
    )
    assert res.status_code == 200, res.text
    return enc_id, rx_id


@pytest.mark.asyncio
async def test_typesafe_khong_goi_ra_ngoai_khi_chua_cau_hinh():
    calls = []

    async def fake_post(self, url, **kwargs):
        calls.append(url)
        raise AssertionError("không được gọi mạng")

    service = TypeSafeTriageService()
    with patch("httpx.AsyncClient.post", fake_post):
        result = await service.score_cls_return_priority(
            service_name="Công thức máu", service_group="XN", result_summary="Bình thường",
        )
    assert calls == []
    assert result.source != "typesafe_jev"


@pytest.mark.asyncio
async def test_typesafe_phan_hoi_sai_kieu_khong_lam_hong_duyet_va_khong_gui_nguoi_duyet():
    sent = []

    def judge(**kwargs):
        sent.append(kwargs["state"])
        return {"score": "high", "confidence": "rat cao"}

    service = TypeSafeTriageService(jev_caller=judge)
    result = await service.score_cls_return_priority(
        service_name="Công thức máu",
        service_group="XN",
        result_summary="Bình thường",
        result_details={"wbc": 7.2, "duyet": {"ho_ten": "KTV Nguyễn Văn A", "id": 9}},
    )
    assert result.source != "typesafe_jev"
    assert sent and "KTV Nguyễn Văn A" not in sent[0] and "duyet" not in sent[0]


@pytest.mark.asyncio
async def test_cong_don_thuoc_la_sandbox_co_nhan_va_khong_ghi_export(api_client, booking, db_session):
    _, rx_id = await _sign(api_client, booking, db_session, "Losartan 50mg")
    res = await api_client.post(f"/api/v1/compliance/prescriptions/{rx_id}/sync", headers=booking.tokens["bs_x"])
    assert res.status_code == 200, res.text
    body = res.json()
    data = body["data"]
    assert data["bien_nhan_giao_dich"].startswith("SANDBOX-")
    assert data["ma_don_quoc_gia"].startswith("SANDBOX-")
    assert data["gateway_mode"] == "SANDBOX"
    assert "Sandbox" in body["message"]
    exports = (await db_session.execute(
        select(NhatKyTruyCapDuLieuYTe).where(
            NhatKyTruyCapDuLieuYTe.action == "EXPORT", NhatKyTruyCapDuLieuYTe.resource_id == rx_id
        )
    )).scalars().all()
    assert exports == []
    ping = (await api_client.get("/api/v1/compliance/gateway-ping", headers=booking.tokens["admin"])).json()["data"]
    assert ping["connected"] is False and ping["mode"] == "SANDBOX"


@pytest.mark.asyncio
async def test_sepay_chuyen_khoan_khong_khop_duoc_luu_de_doi_soat(api_client, booking, db_session):
    await booking.tao_tai_khoan("le_tan", VaiTroEnum.LE_TAN.value)
    await db_session.commit()
    payload = {
        "id": 880001, "gateway": "MBBank", "transferType": "in", "transferAmount": 250000,
        "content": "CHUYEN TIEN KHONG RO NOI DUNG", "referenceCode": "FT880001",
    }
    with _sepay_settings():
        for _ in range(2):
            res = await api_client.post(
                "/api/v1/webhook/sepay", json=payload, headers={"Authorization": f"Apikey {SEPAY_TOKEN}"},
            )
            assert res.status_code == 200, res.text
            assert res.json()["success"] is True
    rows = (await db_session.execute(
        select(NhatKyTruyCapDuLieuYTe).where(NhatKyTruyCapDuLieuYTe.action == "SEPAY_UNMATCHED")
    )).scalars().all()
    assert len(rows) == 1
    listed = await api_client.get("/api/v1/cashier/sepay-unmatched", headers=booking.tokens["le_tan"])
    assert listed.status_code == 200, listed.text
    item = listed.json()["data"][0]
    assert item["so_tien"] == "250000" and item["ma_giao_dich"]


@pytest.mark.asyncio
async def test_danh_sach_benh_nhan_le_tan_co_meta_phan_trang(api_client, booking, db_session):
    await booking.tao_tai_khoan("le_tan", VaiTroEnum.LE_TAN.value)
    await db_session.commit()
    res = await api_client.get(
        "/api/v1/reception/patients", params={"page": 1, "page_size": 1}, headers=booking.tokens["le_tan"],
    )
    assert res.status_code == 200, res.text
    meta = res.json()["meta"]
    assert meta["total_items"] >= 2
    assert meta["has_next"] is True


DEAD_ROUTES = [
    ("get", "/api/v1/billing/encounters/{encounter_id}/fee-sheet"),
    ("post", "/api/v1/billing/encounters/{encounter_id}/create-invoice"),
    ("post", "/api/v1/payments/webhook"),
    ("get", "/api/v1/cashier/encounters/{encounter_id}/fee-sheet"),
    ("post", "/api/v1/cashier/encounters/{encounter_id}/create-invoice"),
    ("post", "/api/v1/cashier/invoices/{invoice_id}/generate-vietqr"),
    ("post", "/api/v1/cashier/payments/webhook"),
    ("get", "/api/v1/admin/staff/roles"),
    ("put", "/api/v1/admin/staff/staff"),
    ("post", "/api/v1/reception/create-encounter"),
    ("get", "/api/v1/medical/academic-degrees"),
]


@pytest.mark.parametrize("method,path", DEAD_ROUTES)
def test_route_khong_con_caller_da_go(method, path):
    from app.main import app

    paths = app.openapi()["paths"]
    assert method not in paths.get(path, {}), f"{method} {path} vẫn còn"
