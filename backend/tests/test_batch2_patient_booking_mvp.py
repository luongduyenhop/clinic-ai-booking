from datetime import date, datetime, time, timedelta, timezone
from pathlib import Path
import pytest
from sqlalchemy import select

from app.core.config import settings
from app.models.appointment import (
    CaLamViecEnum,
    LichKham,
    LichLamViec,
    PhanTichAI,
    TrangThaiLichEnum,
)
from app.models.medical import ChiDinh, DanhGiaDichVu, DichVu, DonThuoc, LuotKham
from app.models.user import ChuyenKhoa, HoSoNguoiThan, NguoiDung, VaiTroEnum


async def _add_shift_and_specialty(db_session, doctor, work_date: date):
    ck = None
    if doctor.chuyen_khoa_id:
        ck = await db_session.get(ChuyenKhoa, doctor.chuyen_khoa_id)
    if ck is None:
        ck = ChuyenKhoa(
            ma_chuyen_khoa=f"CK-{doctor.id}-{work_date.toordinal()}",
            ten_chuyen_khoa=f"Nội tổng quát {doctor.id}-{work_date.toordinal()}",
            is_active=True,
        )
        db_session.add(ck)
        await db_session.flush()
        doctor.chuyen_khoa_id = ck.id
    shift = LichLamViec(
        bac_si_id=doctor.id,
        ngay_lam_viec=work_date,
        ca_lam_viec=CaLamViecEnum.SANG.value,
        gio_bat_dau=time(8, 0),
        gio_ket_thuc=time(12, 0),
        is_active=True,
    )
    db_session.add(shift)
    await db_session.flush()
    return ck, shift


@pytest.mark.asyncio
async def test_p0_3_admin_catalog_and_doctor_shift_rbac(api_client, booking):
    for ep in (
        "/api/v1/admin/catalog/departments",
        "/api/v1/admin/catalog/rooms",
        "/api/v1/admin/catalog/services",
        "/api/v1/admin/catalog/prices",
        "/api/v1/admin/catalog/prices/history",
    ):
        res_patient = await api_client.get(ep, headers=booking.tokens["bn_a"])
        assert res_patient.status_code == 403, ep
        res_doctor = await api_client.get(ep, headers=booking.tokens["bs_x"])
        assert res_doctor.status_code == 403, ep
        res_admin = await api_client.get(ep, headers=booking.tokens["admin"])
        assert res_admin.status_code == 200, ep

    shift_patient = await api_client.get(
        "/api/v1/appointments/doctor-shift",
        headers=booking.tokens["bn_a"],
    )
    assert shift_patient.status_code == 403

    await booking.tao_tai_khoan("le_tan_shift", VaiTroEnum.LE_TAN.value)
    shift_reception = await api_client.get(
        "/api/v1/appointments/doctor-shift",
        headers=booking.tokens["le_tan_shift"],
    )
    assert shift_reception.status_code == 403

    shift_doctor = await api_client.get(
        "/api/v1/appointments/doctor-shift",
        headers=booking.tokens["bs_x"],
    )
    assert shift_doctor.status_code == 200


@pytest.mark.asyncio
async def test_p0_1_guest_booking_blocks_registered_phone_and_reused_ai_triage(
    api_client, booking, db_session
):
    tomorrow = date.today() + timedelta(days=1)
    await _add_shift_and_specialty(db_session, booking.bs_x, tomorrow)

    nd_a = await db_session.get(NguoiDung, booking.bn_a.nguoi_dung_id)
    nd_a.ho_ten = "Lê Thị Chính Chủ"
    nd_a.so_dien_thoai = "0911223344"

    owned_ai = PhanTichAI(
        benh_nhan_id=booking.bn_a.id,
        trieu_chung_nhap="Ho khan kéo dài",
        co_dau_hieu_cap_cuu=False,
    )
    unowned_ai = PhanTichAI(
        benh_nhan_id=None,
        trieu_chung_nhap="Đau đầu nhẹ",
        co_dau_hieu_cap_cuu=False,
    )
    db_session.add_all([owned_ai, unowned_ai])
    await db_session.commit()

    res_registered_phone = await api_client.post(
        "/api/v1/appointments/guest",
        json={
            "ho_ten": "Kẻ dò thông tin",
            "so_dien_thoai": "0911223344",
            "bac_si_id": booking.bs_x.id,
            "ngay_kham": tomorrow.isoformat(),
            "gio_kham": "08:00:00",
        },
    )
    assert res_registered_phone.status_code == 409
    body_text = res_registered_phone.text
    assert "Lê Thị Chính Chủ" not in body_text
    assert str(booking.bn_a.id) not in res_registered_phone.json().get("message", "")
    assert "đăng nhập hoặc liên hệ lễ tân" in res_registered_phone.json().get("message", "").lower()

    existing_count = (
        await db_session.execute(
            select(LichKham).where(LichKham.benh_nhan_id == booking.bn_a.id)
        )
    ).scalars().all()
    assert existing_count == []

    res_owned_ai = await api_client.post(
        "/api/v1/appointments/guest",
        json={
            "ho_ten": "Khách Mới A",
            "so_dien_thoai": "0988776655",
            "bac_si_id": booking.bs_x.id,
            "ngay_kham": tomorrow.isoformat(),
            "gio_kham": "08:00:00",
            "phan_tich_ai_id": owned_ai.id,
        },
    )
    assert res_owned_ai.status_code == 422

    res_ok = await api_client.post(
        "/api/v1/appointments/guest",
        json={
            "ho_ten": "Khách Mới Hợp Lệ",
            "so_dien_thoai": "0988776654",
            "bac_si_id": booking.bs_x.id,
            "ngay_kham": tomorrow.isoformat(),
            "gio_kham": "08:30:00",
            "phan_tich_ai_id": unowned_ai.id,
        },
    )
    assert res_ok.status_code == 201
    created_id = res_ok.json()["data"]["id"]
    await db_session.refresh(unowned_ai)
    assert unowned_ai.lich_kham_id == created_id

    res_reuse_ai = await api_client.post(
        "/api/v1/appointments/guest",
        json={
            "ho_ten": "Khách Thứ Hai",
            "so_dien_thoai": "0988776653",
            "bac_si_id": booking.bs_x.id,
            "ngay_kham": tomorrow.isoformat(),
            "gio_kham": "09:00:00",
            "phan_tich_ai_id": unowned_ai.id,
        },
    )
    assert res_reuse_ai.status_code == 422


@pytest.mark.asyncio
async def test_p0_2_patient_cannot_proxy_book_while_receptionist_can(api_client, booking, db_session):
    tomorrow = date.today() + timedelta(days=1)
    await _add_shift_and_specialty(db_session, booking.bs_x, tomorrow)
    await booking.tao_tai_khoan("le_tan_proxy", VaiTroEnum.LE_TAN.value)
    await db_session.commit()

    proxy_attempt = await api_client.post(
        "/api/v1/appointments",
        json={
            "benh_nhan_id": booking.bn_b.id,
            "bac_si_id": booking.bs_x.id,
            "ngay_kham": tomorrow.isoformat(),
            "gio_kham": "08:00:00",
            "ly_do_kham": "Đặt hộ người khác",
        },
        headers=booking.tokens["bn_a"],
    )
    assert proxy_attempt.status_code == 403

    own_booking = await api_client.post(
        "/api/v1/appointments",
        json={
            "bac_si_id": booking.bs_x.id,
            "ngay_kham": tomorrow.isoformat(),
            "gio_kham": "08:30:00",
            "ly_do_kham": "Khám cho chính mình",
        },
        headers=booking.tokens["bn_a"],
    )
    assert own_booking.status_code == 201
    assert own_booking.json()["data"]["benh_nhan"]["id"] == booking.bn_a.id

    reception_proxy = await api_client.post(
        "/api/v1/appointments",
        json={
            "benh_nhan_id": booking.bn_b.id,
            "bac_si_id": booking.bs_x.id,
            "ngay_kham": tomorrow.isoformat(),
            "gio_kham": "09:00:00",
            "ly_do_kham": "Lễ tân đặt tại quầy",
        },
        headers=booking.tokens["le_tan_proxy"],
    )
    assert reception_proxy.status_code == 201
    assert reception_proxy.json()["data"]["benh_nhan"]["id"] == booking.bn_b.id


@pytest.mark.asyncio
async def test_p0_4_family_endpoints_410_without_deleting_legacy_data(api_client, booking, db_session):
    legacy = HoSoNguoiThan(
        benh_nhan_chinh_id=booking.bn_a.id,
        ho_ten="Dữ liệu lịch sử",
        quan_he="CON",
        ngay_sinh=date(2019, 1, 1),
        gioi_tinh="Nam",
    )
    db_session.add(legacy)
    await db_session.commit()

    for method, ep, kw in (
        ("get", "/api/v1/patient/family-members", {}),
        (
            "post",
            "/api/v1/patient/family-members",
            {"json": {"ho_ten": "A", "quan_he": "CON", "ngay_sinh": "2020-01-01", "gioi_tinh": "Nam"}},
        ),
        ("put", f"/api/v1/patient/family-members/{legacy.id}", {"json": {"ho_ten": "B"}}),
        ("delete", f"/api/v1/patient/family-members/{legacy.id}", {}),
    ):
        res = await getattr(api_client, method)(ep, headers=booking.tokens["bn_a"], **kw)
        assert res.status_code == 410

    await db_session.refresh(legacy)
    assert legacy.ho_ten == "Dữ liệu lịch sử"


@pytest.mark.asyncio
async def test_p0_5_cls_file_access_allows_own_da_duyet_and_blocks_other_patient(
    api_client, booking, db_session, tmp_path, monkeypatch
):
    monkeypatch.setattr(settings, "CLS_UPLOAD_DIR", str(tmp_path))

    now = datetime.now(timezone.utc)
    appt_a = await booking.tao_lich(booking.bn_a, booking.bs_x, now)
    enc_a = LuotKham(
        lich_kham_id=appt_a.id,
        benh_nhan_id=booking.bn_a.id,
        bac_si_id=booking.bs_x.id,
        thoi_gian_bat_dau=now,
    )
    dv = DichVu(ma_dich_vu=f"CLS-{booking.suffix}", ten_dich_vu="Siêu âm", ma_nhom_byt="CDHA", don_gia=150000)
    db_session.add_all([enc_a, dv])
    await db_session.flush()

    order = ChiDinh(
        luot_kham_id=enc_a.id,
        dich_vu_id=dv.id,
        don_gia_tai_thoi_diem=150000,
        trang_thai="DA_DUYET",
    )
    db_session.add(order)
    await db_session.flush()

    order_dir = Path(tmp_path) / str(order.id)
    order_dir.mkdir(parents=True, exist_ok=True)
    file_name = "0123456789abcdef0123456789abcdef.jpg"
    (order_dir / file_name).write_bytes(b"\xff\xd8\xff\xe0\x00\x10JFIF\x00\x01\x01\x00\x00\x01\x00\x01\x00\x00\xff\xd9")
    order.file_dinh_kem_urls = [f"/api/v1/subclinical/orders/{order.id}/files/{file_name}"]
    await db_session.commit()

    url = f"/api/v1/subclinical/orders/{order.id}/files/{file_name}"
    own_res = await api_client.get(url, headers=booking.tokens["bn_a"])
    assert own_res.status_code == 200

    other_res = await api_client.get(url, headers=booking.tokens["bn_b"])
    assert other_res.status_code == 403


@pytest.mark.asyncio
async def test_p1_1_reschedule_blocks_da_tiep_nhan_and_truncates_reason(api_client, booking, db_session):
    day1 = date.today() + timedelta(days=2)
    day2 = date.today() + timedelta(days=3)
    await _add_shift_and_specialty(db_session, booking.bs_x, day1)
    await _add_shift_and_specialty(db_session, booking.bs_x, day2)
    await booking.tao_tai_khoan("le_tan_res", VaiTroEnum.LE_TAN.value)

    lich = LichKham(
        ma_lich_kham=f"LK-RES-{booking.suffix}",
        benh_nhan_id=booking.bn_a.id,
        bac_si_id=booking.bs_x.id,
        ngay_kham=day1,
        gio_kham=time(8, 0),
        ly_do_kham="A" * 180,
        trang_thai=TrangThaiLichEnum.DA_TIEP_NHAN.value,
    )
    db_session.add(lich)
    await db_session.commit()

    blocked = await api_client.post(
        f"/api/v1/appointments/{lich.id}/reschedule",
        json={"ngay_kham_moi": day2.isoformat(), "gio_kham_moi": "09:00:00", "ly_do_doi": "Xin dời"},
        headers=booking.tokens["bn_a"],
    )
    assert blocked.status_code == 409

    lich.trang_thai = TrangThaiLichEnum.DA_XAC_NHAN.value
    await db_session.commit()

    too_long_reason = await api_client.post(
        f"/api/v1/appointments/{lich.id}/reschedule",
        json={"ngay_kham_moi": day2.isoformat(), "gio_kham_moi": "09:00:00", "ly_do_doi": "X" * 260},
        headers=booking.tokens["bn_a"],
    )
    assert too_long_reason.status_code == 422

    ok_res = await api_client.post(
        f"/api/v1/appointments/{lich.id}/reschedule",
        json={"ngay_kham_moi": day2.isoformat(), "gio_kham_moi": "09:00:00", "ly_do_doi": "B" * 200},
        headers=booking.tokens["bn_a"],
    )
    assert ok_res.status_code == 200
    assert len(ok_res.json()["data"]["ly_do_kham"]) <= 255


@pytest.mark.asyncio
async def test_p1_3_p1_4_profile_null_cccd_conflict_emr_feedback_and_draft_rx(api_client, booking, db_session):
    clear_res = await api_client.put(
        "/api/v1/patient/profile",
        json={"ho_ten": "Nguyễn Văn Mới", "dia_chi": "Hà Nội", "cccd_so": "001099001122"},
        headers=booking.tokens["bn_a"],
    )
    assert clear_res.status_code == 200
    assert clear_res.json()["data"]["cccd_so"] == "001099001122"

    dup_cccd = await api_client.put(
        "/api/v1/patient/profile",
        json={"cccd_so": "001099001122"},
        headers=booking.tokens["bn_b"],
    )
    assert dup_cccd.status_code == 409

    null_clear = await api_client.put(
        "/api/v1/patient/profile",
        json={"dia_chi": None, "cccd_so": None},
        headers=booking.tokens["bn_a"],
    )
    assert null_clear.status_code == 200
    assert null_clear.json()["data"]["dia_chi"] is None
    assert null_clear.json()["data"]["cccd_so"] is None

    day = date.today() + timedelta(days=1)
    ck, _ = await _add_shift_and_specialty(db_session, booking.bs_x, day)
    appt = await booking.tao_lich(booking.bn_a, booking.bs_x, datetime.combine(day, time(10, 0)))
    enc = LuotKham(
        lich_kham_id=appt.id,
        benh_nhan_id=booking.bn_a.id,
        bac_si_id=booking.bs_x.id,
        thoi_gian_bat_dau=datetime.now(timezone.utc),
        ngay_hen_tai_kham=date.today() + timedelta(days=14),
        is_locked=True,
    )
    db_session.add(enc)
    await db_session.flush()

    fb = DanhGiaDichVu(
        luot_kham_id=enc.id,
        benh_nhan_id=booking.bn_a.id,
        bac_si_id=booking.bs_x.id,
        so_sao_bac_si=5,
        so_sao_phong_kham=5,
        nhan_xet="Tốt",
    )
    draft_rx = DonThuoc(
        luot_kham_id=enc.id,
        bac_si_ke_don_id=booking.bs_x.id,
        ngay_ke_don=datetime.now(timezone.utc),
        trang_thai="DRAFT",
    )
    validated_rx = DonThuoc(
        luot_kham_id=enc.id,
        bac_si_ke_don_id=booking.bs_x.id,
        ngay_ke_don=datetime.now(timezone.utc),
        trang_thai="VALIDATED",
    )
    signed_rx = DonThuoc(
        luot_kham_id=enc.id,
        bac_si_ke_don_id=booking.bs_x.id,
        ngay_ke_don=datetime.now(timezone.utc),
        trang_thai="SIGNED",
        chu_ky_so="SIG-1",
        ngay_ky=datetime.now(timezone.utc),
    )
    db_session.add_all([fb, draft_rx, validated_rx, signed_rx])
    await db_session.commit()

    emr_res = await api_client.get("/api/v1/patient/medical-records", headers=booking.tokens["bn_a"])
    assert emr_res.status_code == 200
    rec = emr_res.json()["data"][0]
    assert rec["chuyen_khoa_id"] == ck.id
    assert rec["danh_gia"]["so_sao_bac_si"] == 5
    assert rec["danh_gia"]["nhan_xet"] == "Tốt"
    assert len(rec["don_thuoc_chi_tiet"]) == 1

    rx_res = await api_client.get("/api/v1/patient/prescriptions", headers=booking.tokens["bn_a"])
    assert rx_res.status_code == 200
    assert len(rx_res.json()["data"]) == 1
    assert rx_res.json()["data"][0]["trang_thai"] == "SIGNED"
