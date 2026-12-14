from datetime import date, datetime, timedelta, timezone

import pytest
from pydantic import ValidationError
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import StaticPool

from app.core.database import Base
from app.models.appointment import LichKham, LichLamViec, TrangThaiLichEnum
from app.models.medical import ChiDinh, DonThuoc, HoaDon, LuotKham, PhieuKetQuaCLS
from app.models.user import BacSi, BenhNhan, NguoiDung, TaiKhoan, VaiTroEnum
from app.schemas.queue import WalkInCheckInRequest
from app.schemas.reception import ReceptionPatientCreateRequest, ReceptionPatientUpdateRequest
from app.services.subclinical.cls_result_state import PHIEU_DA_DUYET
from scripts.seed_one_week_realistic import seed_week_and_today_cases
from tests.test_batch5_emr_prescription import _complete, _create_prescription, _sign, _start_encounter

APP_CLS_STATUSES = {"da_chi_dinh", "CHO_THUC_HIEN", "da_thanh_toan", "dang_thuc_hien", "da_co_ket_qua", "da_huy"}
SEED_NOW = datetime(2026, 11, 20, 3, 0, tzinfo=timezone.utc)
SEED_DAY = date(2026, 11, 20)


def _clinic_year(monkeypatch, year):
    monkeypatch.setattr("app.schemas.reception.clinic_today", lambda: date(year, 1, 2), raising=False)


def _walk_in(nam_sinh):
    return WalkInCheckInRequest(ho_ten="Bệnh nhân năm sinh", so_dien_thoai="0912345678", nam_sinh=nam_sinh, chuyen_khoa_id=1)


def _create(nam_sinh):
    return ReceptionPatientCreateRequest(ho_ten="Bệnh nhân năm sinh", so_dien_thoai="0912345678", nam_sinh=nam_sinh)


def _update(nam_sinh):
    return ReceptionPatientUpdateRequest(nam_sinh=nam_sinh)


@pytest.mark.parametrize("build", [_walk_in, _create, _update])
def test_birth_year_accepts_the_current_clinic_year(monkeypatch, build):
    _clinic_year(monkeypatch, 2027)
    assert build(2027).nam_sinh == 2027


@pytest.mark.parametrize("build", [_walk_in, _create, _update])
def test_birth_year_rejects_a_future_year(monkeypatch, build):
    _clinic_year(monkeypatch, 2027)
    with pytest.raises(ValidationError):
        build(2028)
    with pytest.raises(ValidationError):
        build(1899)


@pytest.mark.asyncio
async def test_reception_creates_patient_born_in_the_current_clinic_year(api_client, booking, monkeypatch):
    _clinic_year(monkeypatch, 2027)
    await booking.tao_tai_khoan("le_tan", VaiTroEnum.LE_TAN.value)
    res = await api_client.post(
        "/api/v1/reception/patients",
        json={"ho_ten": "Bé sơ sinh", "so_dien_thoai": f"09{int(booking.suffix, 16) % 10**8:08d}", "nam_sinh": 2027},
        headers=booking.tokens["le_tan"],
    )
    assert res.status_code == 201, res.text


@pytest.mark.asyncio
async def test_starting_exam_twice_for_one_appointment_is_rejected(api_client, booking, db_session):
    lich = await booking.tao_lich(booking.bn_a, booking.bs_x, datetime.now(timezone.utc))
    payload = {"lich_kham_id": lich.id, "ly_do_vao_kham": "Đau đầu"}
    first = await api_client.post("/api/v1/clinical/encounters", json=payload, headers=booking.tokens["bs_x"])
    assert first.status_code == 201, first.text
    second = await api_client.post("/api/v1/clinical/encounters", json=payload, headers=booking.tokens["bs_x"])
    assert second.status_code == 409, second.text
    count = await db_session.scalar(select(func.count()).select_from(LuotKham).where(LuotKham.lich_kham_id == lich.id))
    assert count == 1


@pytest.mark.asyncio
async def test_patient_cannot_open_another_patients_prescription_or_invoice_by_id(api_client, booking, db_session):
    token_bs = booking.tokens["bs_x"]
    enc_id = await _start_encounter(api_client, booking, db_session, token_bs)
    rx_id = await _create_prescription(api_client, token_bs, enc_id)
    await _sign(api_client, token_bs, rx_id)
    assert (await _complete(api_client, token_bs, enc_id)).status_code == 200

    own = await api_client.get(f"/api/v1/clinical/prescriptions/{rx_id}", headers=booking.tokens["bn_a"])
    assert own.status_code == 200, own.text
    other = await api_client.get(f"/api/v1/clinical/prescriptions/{rx_id}", headers=booking.tokens["bn_b"])
    assert other.status_code in (403, 404), other.text

    invoice_id = await db_session.scalar(select(HoaDon.id).where(HoaDon.luot_kham_id == enc_id))
    assert invoice_id is not None
    for patient_key in ("bn_a", "bn_b"):
        res = await api_client.get(f"/api/v1/cashier/invoices/{invoice_id}", headers=booking.tokens[patient_key])
        assert res.status_code in (403, 404), res.text
    other_list = await api_client.get("/api/v1/patient/invoices", headers=booking.tokens["bn_b"])
    assert all(row["id"] != invoice_id for row in other_list.json()["data"])


@pytest.mark.asyncio
async def test_workspace_cannot_edit_a_locked_encounter(api_client, booking, db_session):
    token_bs = booking.tokens["bs_x"]
    enc_id = await _start_encounter(api_client, booking, db_session, token_bs)
    assert (await _complete(api_client, token_bs, enc_id)).status_code == 200

    res = await api_client.put(
        "/api/v1/clinical/workspace-state",
        json={"encounters": {str(enc_id): {"id": enc_id, "ket_luan_dieu_tri": "Sửa sau khi khóa"}}},
        headers=token_bs,
    )
    assert res.status_code == 409, res.text
    encounter = await db_session.get(LuotKham, enc_id)
    await db_session.refresh(encounter)
    assert encounter.ket_luan_dieu_tri == "Huyết áp ổn định"


async def _seeded_session_factory():
    engine = create_async_engine("sqlite+aiosqlite:///:memory:", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    factory = async_sessionmaker(engine, expire_on_commit=False)
    for run_at in (SEED_NOW, SEED_NOW + timedelta(hours=1)):
        async with factory() as session:
            async with session.begin():
                await seed_week_and_today_cases(session, "Demo@12345678", now_override=run_at)
    return engine, factory


async def _demo_people(session):
    doctor = await session.scalar(
        select(BacSi).join(TaiKhoan, TaiKhoan.nguoi_dung_id == BacSi.nguoi_dung_id).where(TaiKhoan.email == "doctor.demo@clinic-ai.test")
    )
    patient = await session.scalar(
        select(BenhNhan).join(NguoiDung, NguoiDung.id == BenhNhan.nguoi_dung_id).where(NguoiDung.email == "patient01@clinic-ai.test")
    )
    return doctor, patient


@pytest.mark.asyncio
async def test_seed_gives_every_doctor_shifts_a_month_ahead():
    engine, factory = await _seeded_session_factory()
    try:
        async with factory() as session:
            doctors = (await session.scalars(select(BacSi))).all()
            assert len(doctors) >= 6
            for doctor in doctors:
                last_day = await session.scalar(select(func.max(LichLamViec.ngay_lam_viec)).where(LichLamViec.bac_si_id == doctor.id))
                assert last_day >= SEED_DAY + timedelta(days=30)
            dup = await session.scalar(
                select(func.count()).select_from(
                    select(LichLamViec.bac_si_id, LichLamViec.ngay_lam_viec, LichLamViec.ca_lam_viec)
                    .group_by(LichLamViec.bac_si_id, LichLamViec.ngay_lam_viec, LichLamViec.ca_lam_viec)
                    .having(func.count() > 1)
                    .subquery()
                )
            )
            assert dup == 0
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_seed_gives_patient01_an_appointment_today_and_a_locked_history():
    engine, factory = await _seeded_session_factory()
    try:
        async with factory() as session:
            doctor, patient = await _demo_people(session)
            assert doctor is not None and patient is not None
            today_appts = (await session.scalars(
                select(LichKham).where(LichKham.benh_nhan_id == patient.id, LichKham.ngay_kham == SEED_DAY)
            )).all()
            assert len(today_appts) == 1
            assert today_appts[0].bac_si_id == doctor.id
            assert today_appts[0].trang_thai == TrangThaiLichEnum.DA_XAC_NHAN.value

            history = (await session.scalars(select(LuotKham).where(LuotKham.benh_nhan_id == patient.id))).all()
            assert len(history) == 1
            assert history[0].is_locked is True
            rx = (await session.scalars(select(DonThuoc).where(DonThuoc.luot_kham_id == history[0].id))).all()
            assert [item.trang_thai for item in rx] == ["SIGNED"]
            orders = (await session.scalars(select(ChiDinh).where(ChiDinh.luot_kham_id == history[0].id))).all()
            assert [order.trang_thai for order in orders] == ["da_co_ket_qua"]
            phieu = await session.scalar(select(PhieuKetQuaCLS).where(PhieuKetQuaCLS.chi_dinh_id == orders[0].id))
            assert phieu.trang_thai == PHIEU_DA_DUYET
            invoices = (await session.scalars(select(HoaDon).where(HoaDon.benh_nhan_id == patient.id))).all()
            assert [inv.trang_thai for inv in invoices] == ["da_thu"]
    finally:
        await engine.dispose()


@pytest.mark.asyncio
async def test_seed_uses_the_app_cls_status_vocabulary():
    engine, factory = await _seeded_session_factory()
    try:
        async with factory() as session:
            statuses = set((await session.scalars(select(ChiDinh.trang_thai).distinct())).all())
            assert statuses <= APP_CLS_STATUSES, statuses - APP_CLS_STATUSES
            legacy = ChiDinh(
                luot_kham_id=(await session.scalar(select(LuotKham.id).limit(1))),
                dich_vu_id=(await session.scalar(select(ChiDinh.dich_vu_id).limit(1))),
                don_gia_tai_thoi_diem=0,
                thanh_tien=0,
                trang_thai="hoan_thanh",
            )
            session.add(legacy)
            await session.commit()
            async with session.begin():
                await seed_week_and_today_cases(session, "Demo@12345678", now_override=SEED_NOW + timedelta(hours=2))
            await session.refresh(legacy)
            assert legacy.trang_thai == "da_co_ket_qua"
    finally:
        await engine.dispose()
