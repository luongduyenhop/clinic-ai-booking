from importlib import import_module
from types import SimpleNamespace

import pytest
from sqlalchemy import select

from app.models.user import ChuyenKhoa

DEPARTMENTS = {
    "Nội tổng quát": "KHOA_NOI_GAP",
    "Tai Mũi Họng": "KHOA_TMH_GAP",
    "Răng": "KHOA_RANG_GAP",
    "Ngoại": "KHOA_NGOAI_GAP",
    "Mắt": "KHOA_MAT_GAP",
}


async def _ensure_departments(db_session) -> None:
    for name, code in DEPARTMENTS.items():
        exists = (
            await db_session.execute(select(ChuyenKhoa).where(ChuyenKhoa.ten_chuyen_khoa == name))
        ).scalar_one_or_none()
        if exists is None:
            db_session.add(ChuyenKhoa(ma_chuyen_khoa=code, ten_chuyen_khoa=name))
    await db_session.flush()


async def _top(api_client, text):
    response = await api_client.post("/api/v1/ai/analyze-symptoms", json={"trieu_chung": text})
    assert response.status_code == 200, response.text
    data = response.json()["data"]
    return data, data["suggested_specialties"][0]["ten_chuyen_khoa"]


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "text,expected",
    [
        ("Khó nghe tai phải, chảy dịch tai", "Tai Mũi Họng"),
        ("Chảy máu cam nhiều lần", "Tai Mũi Họng"),
        ("Hôi miệng, nhiệt miệng lâu khỏi", "Răng"),
        ("Đau lưng sau khi bê vác nặng", "Ngoại"),
        ("Có khối u nhỏ dưới da cánh tay, không đau", "Ngoại"),
    ],
)
async def test_common_phrasings_route_to_their_department(api_client, db_session, text, expected):
    await _ensure_departments(db_session)
    data, top = await _top(api_client, text)
    assert top == expected
    assert data["default_assigned"] is False


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "text",
    [
        "Tôi thấy trong người hơi khó chịu và uể oải từ hôm qua",
        "Tiểu buốt, tiểu rắt, đau lưng vùng thận",
    ],
)
async def test_vague_or_internal_complaints_stay_in_general_medicine(api_client, db_session, text):
    await _ensure_departments(db_session)
    _, top = await _top(api_client, text)
    assert top == "Nội tổng quát"


@pytest.mark.asyncio
@pytest.mark.parametrize(
    "confidence,expected_top,expected_default",
    [(0.86, "Tai Mũi Họng", False), (0.70, "Nội tổng quát", True)],
)
async def test_single_sign_keeps_confident_specialty_but_asks_for_more(
    api_client, db_session, monkeypatch, confidence, expected_top, expected_default
):
    await _ensure_departments(db_session)
    service_module = import_module("app.services.ai_triage.ai_service")
    result = {
        "specialties": [
            {"specialty": "Tai Mũi Họng", "probability": confidence},
            {"specialty": "Nội tổng quát", "probability": 1 - confidence},
        ],
        "diseases": [],
        "recognized_symptoms": ["chảy máu mũi"],
        "clinical_match_count": 1,
    }
    monkeypatch.setattr(
        service_module, "get_ai_triage_model",
        lambda: SimpleNamespace(analyze=lambda *args, **kwargs: result),
    )
    monkeypatch.setattr(service_module, "route_by_keywords", lambda text: None)
    data, top = await _top(api_client, "Một triệu chứng duy nhất")
    assert top == expected_top
    assert data["default_assigned"] is expected_default
    assert data["needs_more_information"] is True
