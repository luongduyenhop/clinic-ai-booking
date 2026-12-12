from datetime import date, datetime, timezone
import pytest

from app.models.appointment import LichKham, TrangThaiLichEnum
from app.models.medical import (
    ChanDoan,
    ChiDinh,
    ChiTietDonThuoc,
    DichVu,
    DonThuoc,
    LuotKham,
)


async def _seed_locked_encounter_with_records(
    db_session,
    *,
    ma_lich: str,
    bn_id: int,
    bs_id: int,
    drug_name: str,
    diag_code: str,
    diag_name: str,
    svc_code: str,
    conclusion: str,
):
    now = datetime.now(timezone.utc)
    lich = LichKham(
        ma_lich_kham=ma_lich,
        benh_nhan_id=bn_id,
        bac_si_id=bs_id,
        ngay_kham=date.today(),
        trang_thai=TrangThaiLichEnum.DA_KHAM.value,
        ly_do_kham="Khám tổng quát",
    )
    db_session.add(lich)
    await db_session.flush()

    lk = LuotKham(
        lich_kham_id=lich.id,
        benh_nhan_id=bn_id,
        bac_si_id=bs_id,
        thoi_gian_bat_dau=now,
        ly_do_vao_kham="Khám tổng quát",
        ket_luan_dieu_tri=conclusion,
        loi_dan_bac_si="Theo dõi tại nhà",
        is_locked=True,
        thoi_gian_khoa=now,
    )
    db_session.add(lk)
    await db_session.flush()

    cd = ChanDoan(
        luot_kham_id=lk.id,
        ma_icd10=diag_code,
        ten_benh_chan_doan=diag_name,
        loai_chan_doan="chinh",
    )
    dv = DichVu(
        ma_dich_vu=svc_code,
        ten_dich_vu=f"Dịch vụ {svc_code}",
        don_gia=100000,
    )
    db_session.add_all([cd, dv])
    await db_session.flush()

    ord_item = ChiDinh(
        luot_kham_id=lk.id,
        dich_vu_id=dv.id,
        so_luong=1,
        trang_thai="da_duyet",
    )
    dt = DonThuoc(
        luot_kham_id=lk.id,
        bac_si_ke_don_id=bs_id,
        ngay_ke_don=now,
        loi_dan_uong_thuoc="Uống sau ăn",
        trang_thai="SIGNED",
    )
    db_session.add_all([ord_item, dt])
    await db_session.flush()

    ct = ChiTietDonThuoc(
        don_thuoc_id=dt.id,
        ten_thuoc=drug_name,
        hoat_chat=drug_name,
        ham_luong="500mg",
        don_vi_tinh="Viên",
        so_luong=10,
        cach_dung="Uống sáng 1 viên",
        so_ngay_dung=5,
    )
    db_session.add(ct)
    await db_session.flush()
    return {"lk": lk, "cd": cd, "ord": ord_item, "dt": dt, "ct": ct}


@pytest.mark.asyncio
async def test_request_amendment_uses_danh_sach_chi_tiet_and_blocks_cross_encounter_idor(
    api_client, booking, db_session
):
    enc_a = await _seed_locked_encounter_with_records(
        db_session,
        ma_lich=f"LK-AM-A-{booking.suffix}",
        bn_id=booking.bn_a.id,
        bs_id=booking.bs_x.id,
        drug_name="Paracetamol A",
        diag_code="J00",
        diag_name="Viêm mũi họng A",
        svc_code=f"DV-A-{booking.suffix}",
        conclusion="Kết luận A",
    )
    enc_b = await _seed_locked_encounter_with_records(
        db_session,
        ma_lich=f"LK-AM-B-{booking.suffix}",
        bn_id=booking.bn_b.id,
        bs_id=booking.bs_x.id,
        drug_name="Amoxicillin B",
        diag_code="K29",
        diag_name="Viêm dạ dày B",
        svc_code=f"DV-B-{booking.suffix}",
        conclusion="Kết luận B",
    )
    await db_session.commit()

    hdr = booking.tokens["bs_x"]
    lk_a_id = enc_a["lk"].id

    res_rx = await api_client.post(
        f"/api/v1/clinical/encounters/{lk_a_id}/amendments",
        json={
            "thuc_the_loai": "DON_THUOC",
            "thuc_the_id": enc_b["dt"].id,
            "ly_do_text": "Cập nhật hướng dẫn dùng thuốc cho bệnh nhân A",
            "noi_dung_moi_json": {"noi_dung": "Uống 2 lần/ngày"},
        },
        headers=hdr,
    )
    assert res_rx.status_code == 201, res_rx.text
    rx_data = res_rx.json()["data"]
    assert rx_data["thuc_the_id"] == enc_a["dt"].id
    assert rx_data["noi_dung_cu_json"]["danh_sach_thuoc"][0]["ten_thuoc"] == "Paracetamol A"

    res_ct_idor = await api_client.post(
        f"/api/v1/clinical/encounters/{lk_a_id}/amendments",
        json={
            "thuc_the_loai": "CHI_TIET_DON_THUOC",
            "thuc_the_id": enc_b["ct"].id,
            "ly_do_text": "Kiểm tra không rò rỉ chi tiết đơn thuốc lượt khác",
            "noi_dung_moi_json": {"noi_dung": "Sửa liều"},
        },
        headers=hdr,
    )
    assert res_ct_idor.status_code == 201, res_ct_idor.text
    assert res_ct_idor.json()["data"]["noi_dung_cu_json"] is None

    res_kl = await api_client.post(
        f"/api/v1/clinical/encounters/{lk_a_id}/amendments",
        json={
            "thuc_the_loai": "KET_LUAN",
            "thuc_the_id": 1,
            "ly_do_text": "Bổ sung lời dặn tái khám cho kết luận điều trị",
            "noi_dung_moi_json": {"noi_dung": "Tái khám sau 7 ngày"},
        },
        headers=hdr,
    )
    assert res_kl.status_code == 201, res_kl.text
    kl_data = res_kl.json()["data"]
    assert kl_data["thuc_the_id"] == lk_a_id
    assert kl_data["noi_dung_cu_json"]["ket_luan_dieu_tri"] == "Kết luận A"
