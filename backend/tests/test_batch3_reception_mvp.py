import asyncio
import os
import uuid
from datetime import datetime, time, timedelta, timezone

import httpx
import pytest
from sqlalchemy import delete, select
from sqlalchemy.engine import make_url
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine
from sqlalchemy.pool import NullPool

from app.core.config import settings
from app.core.database import Base, get_db
from app.core.security import create_access_token
from app.main import app
from app.models.appointment import (
    CaLamViecEnum,
    HangDoiKham,
    LichKham,
    LichLamViec,
    LoaiHangDoiEnum,
    NghiPhepBacSi,
    TrangThaiHangDoiEnum,
    TrangThaiLichEnum,
    TrangThaiNghiPhepEnum,
)
from app.models.medical import DanhMucICD10, LuotKham
from app.models.user import BacSi, BenhNhan, ChuyenKhoa, NguoiDung, PhongKham, TaiKhoan, VaiTroEnum


def _clinic_now():
    tz = timezone(timedelta(hours=settings.CLINIC_UTC_OFFSET_HOURS))
    return datetime.now(tz).replace(tzinfo=None)


async def _seed_reception_context(db_session, booking):
    suffix = booking.suffix
    today = _clinic_now().date()

    ck = ChuyenKhoa(
        ma_chuyen_khoa=f"CK-B3-{suffix}",
        ten_chuyen_khoa="Nội tổng quát B3",
        vi_tri_phong="Tầng 1",
    )
    db_session.add(ck)
    await db_session.flush()

    p1 = PhongKham(ma_phong=f"PK1-{suffix}", ten_phong="Phòng Khám 1", chuyen_khoa_id=ck.id, is_active=True)
    p2 = PhongKham(ma_phong=f"PK2-{suffix}", ten_phong="Phòng Khám 2", chuyen_khoa_id=ck.id, is_active=True)
    db_session.add_all([p1, p2])
    await db_session.flush()

    booking.bs_x.chuyen_khoa_id = ck.id
    booking.bs_x.phong_kham_id = p1.id
    booking.bs_y.chuyen_khoa_id = ck.id
    booking.bs_y.phong_kham_id = p2.id

    await booking.tao_tai_khoan("le_tan", VaiTroEnum.LE_TAN.value)
    await booking.tao_tai_khoan("thu_ngan", VaiTroEnum.THU_NGAN.value)

    shifts = []
    for doc, room in ((booking.bs_x, p1), (booking.bs_y, p2)):
        for ca, start_t, end_t in (("sang", time(7, 30), time(11, 30)), ("chieu", time(13, 30), time(17, 0))):
            sh = LichLamViec(
                bac_si_id=doc.id,
                phong_kham_id=room.id,
                ngay_lam_viec=today,
                ca_lam_viec=ca,
                gio_bat_dau=start_t,
                gio_ket_thuc=end_t,
                gioi_han_ca_kham=8,
                han_muc_dat_truoc=6,
                han_muc_vang_lai=5,
                is_active=True,
            )
            shifts.append(sh)
            db_session.add(sh)

    icd = (await db_session.execute(select(DanhMucICD10).where(DanhMucICD10.ma_icd10 == "J00"))).scalar_one_or_none()
    if not icd:
        db_session.add(DanhMucICD10(ma_icd10="J00", ten_benh="Viêm mũi họng cấp", is_active=True))

    await db_session.commit()
    return {"today": today, "ck": ck, "p1": p1, "p2": p2, "shifts": shifts}


@pytest.mark.asyncio
async def test_b3_checkin_valid_once_and_rejects_duplicate_or_terminal_statuses(api_client, booking, db_session):
    ctx = await _seed_reception_context(db_session, booking)
    today = ctx["today"]
    letan_hdr = booking.tokens["le_tan"]

    lich_valid = LichKham(
        ma_lich_kham=f"LK-OK-{booking.suffix}",
        benh_nhan_id=booking.bn_a.id,
        bac_si_id=booking.bs_x.id,
        ngay_kham=today,
        gio_kham=time(8, 30),
        ca_kham="sang",
        trang_thai=TrangThaiLichEnum.DA_XAC_NHAN.value,
    )
    db_session.add(lich_valid)
    await db_session.commit()

    res1 = await api_client.post("/api/v1/reception/check-in", json={"lich_kham_id": lich_valid.id}, headers=letan_hdr)
    assert res1.status_code == 201

    res2 = await api_client.post("/api/v1/reception/check-in", json={"lich_kham_id": lich_valid.id}, headers=letan_hdr)
    assert res2.status_code == 409

    tickets = (
        await db_session.execute(select(HangDoiKham).where(HangDoiKham.lich_kham_id == lich_valid.id))
    ).scalars().all()
    assert len(tickets) == 1

    terminal_statuses = [
        TrangThaiLichEnum.DA_HUY.value,
        TrangThaiLichEnum.TU_DONG_HUY.value,
        TrangThaiLichEnum.NO_SHOW.value,
        TrangThaiLichEnum.DANG_KHAM.value,
        TrangThaiLichEnum.DA_KHAM.value,
        TrangThaiLichEnum.DA_TIEP_NHAN.value,
    ]
    for idx, st in enumerate(terminal_statuses, start=1):
        lich_bad = LichKham(
            ma_lich_kham=f"LK-BAD-{idx}-{booking.suffix}",
            benh_nhan_id=booking.bn_b.id,
            bac_si_id=booking.bs_x.id,
            ngay_kham=today,
            gio_kham=time(9, idx),
            ca_kham="sang",
            trang_thai=st,
        )
        db_session.add(lich_bad)
        await db_session.commit()

        res_bad = await api_client.post("/api/v1/reception/check-in", json={"lich_kham_id": lich_bad.id}, headers=letan_hdr)
        assert res_bad.status_code == 409, f"Expected 409 for status {st}, got {res_bad.status_code}"


@pytest.mark.asyncio
async def test_b3_walkin_blocks_duplicate_active_and_respects_booked_plus_walkin_quota(api_client, booking, db_session):
    ctx = await _seed_reception_context(db_session, booking)
    today = ctx["today"]
    letan_hdr = booking.tokens["le_tan"]

    shift_sang = next(s for s in ctx["shifts"] if s.bac_si_id == booking.bs_x.id and s.ca_lam_viec == "sang")
    shift_sang.gioi_han_ca_kham = 2
    shift_sang.han_muc_vang_lai = 5

    online_booking = LichKham(
        ma_lich_kham=f"LK-QUOTA-{booking.suffix}",
        benh_nhan_id=booking.bn_a.id,
        bac_si_id=booking.bs_x.id,
        lich_lam_viec_id=shift_sang.id,
        ngay_kham=today,
        gio_kham=time(8, 0),
        ca_kham="sang",
        trang_thai=TrangThaiLichEnum.DA_XAC_NHAN.value,
    )
    db_session.add(online_booking)
    await db_session.commit()

    walkin_payload_b = {
        "benh_nhan_id": booking.bn_b.id,
        "bac_si_id": booking.bs_x.id,
        "ca_kham": "sang",
        "ly_do_kham": "Đau đầu",
    }
    res_w1 = await api_client.post("/api/v1/reception/walk-in", json=walkin_payload_b, headers=letan_hdr)
    assert res_w1.status_code == 201
    created_lich_id = res_w1.json()["data"]["lich_kham_id"]
    created_lich = await db_session.get(LichKham, created_lich_id)
    assert created_lich.lich_lam_viec_id == shift_sang.id

    # Double-submit same patient in same shift -> 409
    res_w_dup = await api_client.post("/api/v1/reception/walk-in", json=walkin_payload_b, headers=letan_hdr)
    assert res_w_dup.status_code == 409

    # Different patient when 1 un-checked-in online + 1 walk-in == 2 == gioi_han_ca_kham -> 409
    res_w_full = await api_client.post(
        "/api/v1/reception/walk-in",
        json={
            "ho_ten": "Khách Đầy Ca",
            "so_dien_thoai": f"099{int(uuid.uuid4().hex[:7], 16) % 10000000:07d}",
            "bac_si_id": booking.bs_x.id,
            "ca_kham": "sang",
            "ly_do_kham": "Sốt",
        },
        headers=letan_hdr,
    )
    assert res_w_full.status_code == 409
    assert "giới hạn tiếp nhận" in res_w_full.json()["message"]


@pytest.mark.asyncio
async def test_b3_rebalance_and_transfer_preserve_patient_in_doctor_workspace(api_client, booking, db_session):
    ctx = await _seed_reception_context(db_session, booking)
    today = ctx["today"]
    letan_hdr = booking.tokens["le_tan"]
    bs_y_hdr = booking.tokens["bs_y"]

    lich = LichKham(
        ma_lich_kham=f"LK-REBAL-{booking.suffix}",
        benh_nhan_id=booking.bn_a.id,
        bac_si_id=booking.bs_x.id,
        ngay_kham=today,
        gio_kham=time(9, 0),
        ca_kham="sang",
        trang_thai=TrangThaiLichEnum.DANG_KHAM.value,
    )
    db_session.add(lich)
    await db_session.flush()

    ticket = HangDoiKham(
        lich_kham_id=lich.id,
        benh_nhan_id=booking.bn_a.id,
        bac_si_id=booking.bs_x.id,
        phong_kham_id=ctx["p1"].id,
        ngay_kham=today,
        ca_kham="sang",
        so_thu_tu_kham=1,
        loai_hang_doi=LoaiHangDoiEnum.DUNG_HEN.value,
        muc_do_uu_tien=2,
        trang_thai=TrangThaiHangDoiEnum.TAM_HOAN.value,
        thoi_gian_check_in=datetime.now(timezone.utc),
    )
    db_session.add(ticket)
    await db_session.flush()

    luot = LuotKham(
        ma_kcb=f"KCB-REB-{booking.suffix}",
        lich_kham_id=lich.id,
        hang_doi_kham_id=ticket.id,
        bac_si_id=booking.bs_x.id,
        benh_nhan_id=booking.bn_a.id,
        thoi_gian_bat_dau=datetime.now(timezone.utc),
        is_locked=False,
    )
    db_session.add(luot)
    leave = NghiPhepBacSi(
        bac_si_id=booking.bs_x.id,
        phong_kham_id=ctx["p1"].id,
        tu_ngay=today,
        den_ngay=today,
        ca_lam_viec="sang",
        ly_do="Nghỉ đột xuất test",
        trang_thai=TrangThaiNghiPhepEnum.DA_DUYET.value,
    )
    db_session.add(leave)
    await db_session.commit()
    ticket_id = ticket.id
    luot_id = luot.id
    bs_x_id = booking.bs_x.id
    bs_y_id = booking.bs_y.id
    p1_id = ctx["p1"].id
    bs_x_hdr = booking.tokens["bs_x"]

    res_reb = await api_client.post(
        "/api/v1/reception/incidents/rebalance-queue",
        json={"nghi_phep_bac_si_id": leave.id, "bac_si_nhan_id": bs_y_id},
        headers=letan_hdr,
    )
    assert res_reb.status_code == 200
    assert res_reb.json()["data"]["so_ve_chuyen"] == 1

    db_session.expire_all()
    luot_after = await db_session.get(LuotKham, luot_id)
    assert luot_after.bac_si_id == bs_x_id
    assert luot_after.tiep_quan_boi_id == bs_y_id

    res_ws = await api_client.get("/api/v1/clinical/workspace-state", headers=bs_y_hdr)
    assert res_ws.status_code == 200
    ws_ids = [item["ticket_id"] for item in res_ws.json()["data"]["queue"]]
    assert ticket_id in ws_ids

    # Transfer ticket back to bs_x room p1 and verify bs_x sees patient via tiep_quan_boi_id
    res_tfr = await api_client.post(
        f"/api/v1/reception/queue/{ticket_id}/transfer",
        json={"phong_kham_id": p1_id, "bac_si_id": bs_x_id, "ly_do": "Chuyển lại phòng khám 1"},
        headers=letan_hdr,
    )
    assert res_tfr.status_code == 200
    db_session.expire_all()
    luot_back = await db_session.get(LuotKham, luot_id)
    assert luot_back.tiep_quan_boi_id == bs_x_id

    res_ws_x = await api_client.get("/api/v1/clinical/workspace-state", headers=bs_x_hdr)
    assert res_ws_x.status_code == 200
    assert ticket_id in [item["ticket_id"] for item in res_ws_x.json()["data"]["queue"]]


@pytest.mark.asyncio
async def test_b3_golden_path_checkin_to_doctor_start_and_complete_syncs_queue(api_client, booking, db_session):
    ctx = await _seed_reception_context(db_session, booking)
    today = ctx["today"]
    letan_hdr = booking.tokens["le_tan"]
    bs_x_hdr = booking.tokens["bs_x"]

    lich = LichKham(
        ma_lich_kham=f"LK-GOLD-{booking.suffix}",
        benh_nhan_id=booking.bn_a.id,
        bac_si_id=booking.bs_x.id,
        ngay_kham=today,
        gio_kham=time(8, 30),
        ca_kham="sang",
        trang_thai=TrangThaiLichEnum.DA_XAC_NHAN.value,
    )
    db_session.add(lich)
    await db_session.commit()
    lich_id = lich.id

    res_ci = await api_client.post("/api/v1/reception/check-in", json={"lich_kham_id": lich_id}, headers=letan_hdr)
    assert res_ci.status_code == 201
    ticket_id = res_ci.json()["data"]["id"]

    res_enc = await api_client.post(
        "/api/v1/clinical/encounters",
        json={"lich_kham_id": lich_id, "ly_do_vao_kham": "Khám tổng quát"},
        headers=bs_x_hdr,
    )
    assert res_enc.status_code == 201
    enc_id = res_enc.json()["data"]["id"]

    db_session.expire_all()
    enc = await db_session.get(LuotKham, enc_id)
    ticket_mid = await db_session.get(HangDoiKham, ticket_id)
    assert enc.hang_doi_kham_id == ticket_id
    assert ticket_mid.trang_thai == TrangThaiHangDoiEnum.DANG_KHAM.value
    assert ticket_mid.thoi_gian_bat_dau is not None

    res_dx = await api_client.post(
        f"/api/v1/clinical/encounters/{enc_id}/diagnoses",
        json={"ma_icd10": "J00", "ten_benh_chan_doan": "Viêm mũi họng", "loai_chan_doan": "chinh"},
        headers=bs_x_hdr,
    )
    assert res_dx.status_code in (200, 201)

    res_comp = await api_client.post(
        f"/api/v1/clinical/encounters/{enc_id}/complete",
        json={"ket_luan_dieu_tri": "Ổn định"},
        headers=bs_x_hdr,
    )
    assert res_comp.status_code == 200

    db_session.expire_all()
    ticket_done = await db_session.get(HangDoiKham, ticket_id)
    lich_done = await db_session.get(LichKham, lich_id)
    assert ticket_done.trang_thai == TrangThaiHangDoiEnum.DA_KHAM.value
    assert lich_done.trang_thai == TrangThaiLichEnum.DA_KHAM.value


@pytest.mark.asyncio
async def test_b3_close_and_leave_sync_appointment_and_hide_from_doctor_shift(api_client, booking, db_session):
    ctx = await _seed_reception_context(db_session, booking)
    today = ctx["today"]
    letan_hdr = booking.tokens["le_tan"]
    bs_x_hdr = booking.tokens["bs_x"]

    lich_leave = LichKham(
        ma_lich_kham=f"LK-LV-{booking.suffix}",
        benh_nhan_id=booking.bn_a.id,
        bac_si_id=booking.bs_x.id,
        ngay_kham=today,
        gio_kham=time(8, 30),
        ca_kham="sang",
        trang_thai=TrangThaiLichEnum.DA_TIEP_NHAN.value,
    )
    lich_cancelled = LichKham(
        ma_lich_kham=f"LK-CXL-{booking.suffix}",
        benh_nhan_id=booking.bn_b.id,
        bac_si_id=booking.bs_x.id,
        ngay_kham=today,
        gio_kham=None,
        ca_kham="sang",
        trang_thai=TrangThaiLichEnum.DA_HUY.value,
    )
    lich_no_time = LichKham(
        ma_lich_kham=f"LK-NT-{booking.suffix}",
        benh_nhan_id=booking.bn_b.id,
        bac_si_id=booking.bs_x.id,
        ngay_kham=today,
        gio_kham=None,
        ca_kham="chieu",
        trang_thai=TrangThaiLichEnum.DA_XAC_NHAN.value,
    )
    db_session.add_all([lich_leave, lich_cancelled, lich_no_time])
    await db_session.flush()

    ticket = HangDoiKham(
        lich_kham_id=lich_leave.id,
        benh_nhan_id=booking.bn_a.id,
        bac_si_id=booking.bs_x.id,
        phong_kham_id=ctx["p1"].id,
        ngay_kham=today,
        ca_kham="sang",
        so_thu_tu_kham=1,
        loai_hang_doi=LoaiHangDoiEnum.DUNG_HEN.value,
        muc_do_uu_tien=2,
        trang_thai=TrangThaiHangDoiEnum.CHO_KHAM.value,
        thoi_gian_check_in=datetime.now(timezone.utc),
    )
    db_session.add(ticket)
    await db_session.commit()

    res_leave = await api_client.patch(
        f"/api/v1/reception/queue/{ticket.id}/leave",
        json={"ly_do": "Bệnh nhân về sớm"},
        headers=letan_hdr,
    )
    assert res_leave.status_code == 200

    res_shift = await api_client.get(
        f"/api/v1/appointments/doctor-shift?date={today.isoformat()}",
        headers=bs_x_hdr,
    )
    assert res_shift.status_code == 200
    shift_ids = [item["id"] for item in res_shift.json()["data"]]
    assert lich_leave.id not in shift_ids
    assert lich_cancelled.id not in shift_ids
    assert lich_no_time.id in shift_ids

    res_ws = await api_client.get("/api/v1/clinical/workspace-state", headers=bs_x_hdr)
    assert res_ws.status_code == 200
    assert all(q["ticket_id"] != ticket.id for q in res_ws.json()["data"]["queue"])


@pytest.mark.asyncio
async def test_b3_rbac_letan_thungan_noshow_and_ktv_blocked_and_stream_removed(api_client, booking, db_session):
    await _seed_reception_context(db_session, booking)
    letan_hdr = booking.tokens["le_tan"]
    thungan_hdr = booking.tokens["thu_ngan"]
    await booking.tao_tai_khoan("ktv_b3", VaiTroEnum.KY_THUAT_VIEN.value)
    ktv_hdr = booking.tokens["ktv_b3"]

    past_dt = _clinic_now() - timedelta(minutes=30)
    lich = await booking.tao_lich(booking.bn_a, booking.bs_x, past_dt)
    lich_tn = await booking.tao_lich(booking.bn_b, booking.bs_x, past_dt - timedelta(minutes=30))
    await db_session.commit()

    # Non-reception roles cannot mark no-show or run reception mutations
    res_tn_noshow = await api_client.post(
        f"/api/v1/appointments/{lich.id}/no-show",
        json={"ghi_chu": "KTV thử bấm"},
        headers=ktv_hdr,
    )
    assert res_tn_noshow.status_code == 403

    res_tn_checkin = await api_client.post(
        "/api/v1/reception/check-in",
        json={"lich_kham_id": lich.id},
        headers=ktv_hdr,
    )
    assert res_tn_checkin.status_code == 403

    res_tn_walkin = await api_client.post(
        "/api/v1/reception/walk-in",
        json={"benh_nhan_id": booking.bn_b.id, "bac_si_id": booking.bs_x.id, "ly_do_kham": "Test"},
        headers=ktv_hdr,
    )
    assert res_tn_walkin.status_code == 403

    res_thungan_noshow = await api_client.post(
        f"/api/v1/appointments/{lich_tn.id}/no-show",
        json={"ghi_chu": "Lễ tân kiêm thu ngân ghi vắng mặt"},
        headers=thungan_hdr,
    )
    assert res_thungan_noshow.status_code == 200, res_thungan_noshow.text

    # LE_TAN can mark NO_SHOW
    res_lt_noshow = await api_client.post(
        f"/api/v1/appointments/{lich.id}/no-show",
        json={"ghi_chu": "Bệnh nhân vắng mặt"},
        headers=letan_hdr,
    )
    assert res_lt_noshow.status_code == 200
    assert res_lt_noshow.json()["data"]["trang_thai"] == TrangThaiLichEnum.NO_SHOW.value

    # Queue stream stub removed (no longer matches streaming endpoint; hits {doctor_id: int} validation or 404)
    res_stream = await api_client.get("/api/v1/reception/queue/stream", headers=letan_hdr)
    assert res_stream.status_code in (404, 422)


@pytest.mark.asyncio
async def test_b3_postgres_concurrent_checkin_row_lock():
    raw_pg = os.environ.get("BATCH1_POSTGRES_TEST_URL", "").strip()
    if not raw_pg:
        pytest.skip("BATCH1_POSTGRES_TEST_URL chưa được thiết lập; bỏ qua kiểm thử concurrency PostgreSQL.")
    parsed = make_url(raw_pg)
    db_name = (parsed.database or "").lower()
    if "postgresql" not in parsed.drivername or ("isolated" not in db_name and "test" not in db_name):
        pytest.fail("BATCH1_POSTGRES_TEST_URL phải trỏ tới PostgreSQL test/isolated database.")

    engine = create_async_engine(raw_pg, poolclass=NullPool)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    session_factory = async_sessionmaker(engine, expire_on_commit=False)
    suffix = uuid.uuid4().hex[:8]
    today = _clinic_now().date()

    async def override_get_db():
        async with session_factory() as session:
            try:
                yield session
            except Exception:
                await session.rollback()
                raise

    app.dependency_overrides[get_db] = override_get_db
    created_user_ids = []
    lich_id = None
    doc_id = None
    bn_id = None
    try:
        async with session_factory() as db:
            nd_lt = NguoiDung(ho_ten=f"PG LT {suffix}", email=f"pg.lt.{suffix}@test.local")
            nd_bs = NguoiDung(ho_ten=f"PG BS {suffix}", email=f"pg.bs.{suffix}@test.local")
            nd_bn = NguoiDung(ho_ten=f"PG BN {suffix}", email=f"pg.bn.{suffix}@test.local")
            db.add_all([nd_lt, nd_bs, nd_bn])
            await db.flush()
            created_user_ids.extend([nd_lt.id, nd_bs.id, nd_bn.id])

            tk_lt = TaiKhoan(nguoi_dung_id=nd_lt.id, email=nd_lt.email, mat_khau_hash="x", vai_tro=VaiTroEnum.LE_TAN.value, is_active=True)
            bs = BacSi(nguoi_dung_id=nd_bs.id, hoc_vi="BS", chung_chi_hanh_nghe=f"PG-CCHN-{suffix}")
            bn = BenhNhan(nguoi_dung_id=nd_bn.id, ma_dinh_danh_y_te=f"BN-PG-{suffix}")
            db.add_all([tk_lt, bs, bn])
            await db.flush()
            doc_id = bs.id
            bn_id = bn.id

            shift = LichLamViec(
                bac_si_id=bs.id,
                ngay_lam_viec=today,
                ca_lam_viec="sang",
                gio_bat_dau=time(7, 30),
                gio_ket_thuc=time(11, 30),
                gioi_han_ca_kham=8,
                is_active=True,
            )
            lich = LichKham(
                ma_lich_kham=f"LK-PG-{suffix}",
                benh_nhan_id=bn.id,
                bac_si_id=bs.id,
                ngay_kham=today,
                gio_kham=time(8, 30),
                ca_kham="sang",
                trang_thai=TrangThaiLichEnum.DA_XAC_NHAN.value,
            )
            db.add_all([shift, lich])
            await db.commit()
            lich_id = lich.id
            headers = {"Authorization": f"Bearer {create_access_token(subject=tk_lt.id, role=VaiTroEnum.LE_TAN.value)}"}

        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            r1, r2 = await asyncio.gather(
                client.post("/api/v1/reception/check-in", json={"lich_kham_id": lich_id}, headers=headers),
                client.post("/api/v1/reception/check-in", json={"lich_kham_id": lich_id}, headers=headers),
            )
        codes = sorted([r1.status_code, r2.status_code])
        assert codes == [201, 409]

        async with session_factory() as verify_db:
            rows = (
                await verify_db.execute(select(HangDoiKham).where(HangDoiKham.lich_kham_id == lich_id))
            ).scalars().all()
            assert len(rows) == 1
    finally:
        app.dependency_overrides.pop(get_db, None)
        async with session_factory() as cleanup_db:
            if lich_id:
                await cleanup_db.execute(delete(HangDoiKham).where(HangDoiKham.lich_kham_id == lich_id))
                await cleanup_db.execute(delete(LichKham).where(LichKham.id == lich_id))
            if doc_id:
                await cleanup_db.execute(delete(LichLamViec).where(LichLamViec.bac_si_id == doc_id))
                await cleanup_db.execute(delete(BacSi).where(BacSi.id == doc_id))
            if bn_id:
                await cleanup_db.execute(delete(BenhNhan).where(BenhNhan.id == bn_id))
            if created_user_ids:
                await cleanup_db.execute(delete(TaiKhoan).where(TaiKhoan.nguoi_dung_id.in_(created_user_ids)))
                await cleanup_db.execute(delete(NguoiDung).where(NguoiDung.id.in_(created_user_ids)))
            await cleanup_db.commit()
        await engine.dispose()


@pytest.mark.asyncio
async def test_b3_rebalance_quota_enforced_across_consecutive_specified_and_auto_tickets(
    api_client, booking, db_session
):
    ctx = await _seed_reception_context(db_session, booking)
    today = ctx["today"]
    letan_hdr = booking.tokens["le_tan"]
    p1 = ctx["p1"]
    p2 = ctx["p2"]
    ck = ctx["ck"]

    shift_y = next(
        s for s in ctx["shifts"] if s.bac_si_id == booking.bs_y.id and s.ca_lam_viec == "sang"
    )
    shift_y.gioi_han_ca_kham = 2

    p3 = PhongKham(ma_phong=f"PK3-{booking.suffix}", ten_phong="Phòng Khám 3", chuyen_khoa_id=ck.id, is_active=True)
    nd_bn_c = NguoiDung(ho_ten=f"BN C {booking.suffix}", email=f"bn.c.{booking.suffix}@test.local")
    nd_bs_z = NguoiDung(ho_ten=f"BS Z {booking.suffix}", email=f"bs.z.{booking.suffix}@test.local")
    db_session.add_all([p3, nd_bn_c, nd_bs_z])
    await db_session.flush()
    bn_c = BenhNhan(nguoi_dung_id=nd_bn_c.id, ma_dinh_danh_y_te=f"BN-C-{booking.suffix}")
    bs_z = BacSi(
        nguoi_dung_id=nd_bs_z.id,
        chuyen_khoa_id=ck.id,
        phong_kham_id=p3.id,
        hoc_vi="ThS.BS",
        chung_chi_hanh_nghe=f"CCHN-Z-{booking.suffix}",
        trang_thai_giay_phep="ACTIVE",
        is_active=True,
    )
    db_session.add_all([bn_c, bs_z])
    await db_session.flush()

    shift_z = LichLamViec(
        bac_si_id=bs_z.id,
        phong_kham_id=p3.id,
        ngay_lam_viec=today,
        ca_lam_viec="sang",
        gio_bat_dau=time(7, 30),
        gio_ket_thuc=time(11, 30),
        gioi_han_ca_kham=1,
        han_muc_dat_truoc=1,
        han_muc_vang_lai=1,
        is_active=True,
    )
    leave = NghiPhepBacSi(
        bac_si_id=booking.bs_x.id,
        phong_kham_id=p1.id,
        loai_nghi="DOT_XUAT",
        tu_ngay=today,
        den_ngay=today,
        ca_lam_viec="sang",
        ly_do="Bác sĩ bận đột xuất",
        trang_thai=TrangThaiNghiPhepEnum.DA_DUYET.value,
    )
    existing_y_ticket = HangDoiKham(
        benh_nhan_id=bn_c.id,
        bac_si_id=booking.bs_y.id,
        phong_kham_id=p2.id,
        ngay_kham=today,
        ca_kham="sang",
        so_thu_tu_kham=1,
        loai_hang_doi=LoaiHangDoiEnum.VANG_LAI.value,
        muc_do_uu_tien=5,
        trang_thai=TrangThaiHangDoiEnum.CHO_KHAM.value,
        thoi_gian_check_in=datetime.now(timezone.utc),
    )
    t_a = HangDoiKham(
        benh_nhan_id=booking.bn_a.id,
        bac_si_id=booking.bs_x.id,
        phong_kham_id=p1.id,
        ngay_kham=today,
        ca_kham="sang",
        so_thu_tu_kham=1,
        loai_hang_doi=LoaiHangDoiEnum.DUNG_HEN.value,
        muc_do_uu_tien=2,
        trang_thai=TrangThaiHangDoiEnum.CHO_KHAM.value,
        thoi_gian_check_in=datetime.now(timezone.utc),
    )
    t_b = HangDoiKham(
        benh_nhan_id=booking.bn_b.id,
        bac_si_id=booking.bs_x.id,
        phong_kham_id=p1.id,
        ngay_kham=today,
        ca_kham="sang",
        so_thu_tu_kham=2,
        loai_hang_doi=LoaiHangDoiEnum.DUNG_HEN.value,
        muc_do_uu_tien=2,
        trang_thai=TrangThaiHangDoiEnum.CHO_KHAM.value,
        thoi_gian_check_in=datetime.now(timezone.utc),
    )
    db_session.add_all([shift_z, leave, existing_y_ticket, t_a, t_b])
    await db_session.commit()
    bs_x_id = booking.bs_x.id
    bs_y_id = booking.bs_y.id
    bs_z_id = bs_z.id
    p1_id = p1.id
    leave_id = leave.id
    t_a_id = t_a.id
    t_b_id = t_b.id

    res_spec_over = await api_client.post(
        "/api/v1/reception/incidents/rebalance-queue",
        json={"nghi_phep_bac_si_id": leave_id, "bac_si_nhan_id": bs_y_id},
        headers=letan_hdr,
    )
    assert res_spec_over.status_code == 409

    res_auto = await api_client.post(
        "/api/v1/reception/incidents/rebalance-queue",
        json={"nghi_phep_bac_si_id": leave_id},
        headers=letan_hdr,
    )
    assert res_auto.status_code == 200
    assert res_auto.json()["data"]["so_ve_chuyen"] == 2

    db_session.expire_all()
    ta_after = await db_session.get(HangDoiKham, t_a_id)
    tb_after = await db_session.get(HangDoiKham, t_b_id)
    assert sorted([ta_after.bac_si_id, tb_after.bac_si_id]) == sorted([bs_y_id, bs_z_id])

    nd_bn_d = NguoiDung(ho_ten=f"BN D {booking.suffix}", email=f"bn.d.{booking.suffix}@test.local")
    db_session.add(nd_bn_d)
    await db_session.flush()
    bn_d = BenhNhan(nguoi_dung_id=nd_bn_d.id, ma_dinh_danh_y_te=f"BN-D-{booking.suffix}")
    db_session.add(bn_d)
    await db_session.flush()
    t_d = HangDoiKham(
        benh_nhan_id=bn_d.id,
        bac_si_id=bs_x_id,
        phong_kham_id=p1_id,
        ngay_kham=today,
        ca_kham="sang",
        so_thu_tu_kham=3,
        loai_hang_doi=LoaiHangDoiEnum.DUNG_HEN.value,
        muc_do_uu_tien=2,
        trang_thai=TrangThaiHangDoiEnum.CHO_KHAM.value,
        thoi_gian_check_in=datetime.now(timezone.utc),
    )
    leave_ref = await db_session.get(NghiPhepBacSi, leave_id)
    leave_ref.trang_thai = TrangThaiNghiPhepEnum.DA_DUYET.value
    db_session.add(t_d)
    await db_session.commit()

    res_auto_full = await api_client.post(
        "/api/v1/reception/incidents/rebalance-queue",
        json={"nghi_phep_bac_si_id": leave_id},
        headers=letan_hdr,
    )
    assert res_auto_full.status_code == 409
