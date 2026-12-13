from datetime import datetime, timezone

import pytest

from app.models.appointment import CaLamViecEnum, HangDoiKham, LichKham, TrangThaiHangDoiEnum, TrangThaiLichEnum
from app.models.medical import ChiDinh, DichVu, LuotKham
from app.models.user import VaiTroEnum
from app.services.appointment.appointment_service import clinic_now
from app.services.integrations.cloudinary_service import cloudinary_service

PNG = b"\x89PNG\r\n\x1a\n" + b"\x22" * 200


async def _tao_dich_vu(db_session, suffix):
    xn = DichVu(ma_dich_vu=f"XN-B4-{suffix}", ten_dich_vu="Công thức máu B4", don_gia=120000, ma_nhom_byt="XN")
    sa = DichVu(ma_dich_vu=f"SA-B4-{suffix}", ten_dich_vu="Siêu âm bụng B4", don_gia=200000, ma_nhom_byt="CDHA")
    ecg = DichVu(ma_dich_vu=f"TDCN-ECG-B4-{suffix}", ten_dich_vu="Điện tim B4", don_gia=80000, ma_nhom_byt="TDCN")
    db_session.add_all([xn, sa, ecg])
    await db_session.flush()
    return xn, sa, ecg


async def _tao_ve(db_session, booking, bac_si, trang_thai=TrangThaiHangDoiEnum.CHO_KHAM.value):
    today = clinic_now().date()
    lich = LichKham(
        ma_lich_kham=f"LK-B4-{booking.suffix}-{bac_si.id}-{trang_thai}",
        benh_nhan_id=booking.bn_a.id,
        bac_si_id=bac_si.id,
        ngay_kham=today,
        trang_thai=TrangThaiLichEnum.DA_TIEP_NHAN.value,
        ly_do_kham="Đau ngực",
    )
    db_session.add(lich)
    await db_session.flush()
    ticket = HangDoiKham(
        lich_kham_id=lich.id,
        benh_nhan_id=booking.bn_a.id,
        bac_si_id=bac_si.id,
        ngay_kham=today,
        ca_kham=CaLamViecEnum.SANG.value,
        so_thu_tu_kham=1,
        trang_thai=trang_thai,
        thoi_gian_check_in=datetime.now(timezone.utc),
    )
    db_session.add(ticket)
    await db_session.commit()
    return ticket


async def _bat_dau_kham(api_client, ticket, headers):
    res = await api_client.put(
        "/api/v1/clinical/workspace-state",
        json={"queue": [{"ticket_id": ticket.id, "trang_thai": "dang_kham", "so_lan_goi": 1}]},
        headers=headers,
    )
    assert res.status_code == 200, res.text


def _body(ticket, dich_vu_ids):
    return {
        "workspace_encounter_id": f"ticket-{ticket.id}",
        "benh_nhan": {"ho_ten": "Bệnh nhân A"},
        "chan_doan_so_bo": "R07 - Đau ngực",
        "dich_vu_ids": dich_vu_ids,
    }


async def _chi_dinh_tu_ban_kham(api_client, booking, db_session, dich_vu):
    ticket = await _tao_ve(db_session, booking, booking.bs_x)
    await _bat_dau_kham(api_client, ticket, booking.tokens["bs_x"])
    res = await api_client.post(
        "/api/v1/subclinical/workspace-orders", json=_body(ticket, [dich_vu.id]), headers=booking.tokens["bs_x"]
    )
    assert res.status_code == 201, res.text
    data = res.json()["data"]
    return ticket, data["luot_kham_id"], data["orders"][0]["id"]


@pytest.mark.asyncio
async def test_bac_si_khong_chi_dinh_cls_tren_ve_hoac_luot_kham_cua_bac_si_khac(api_client, booking, db_session):
    xn, _, _ = await _tao_dich_vu(db_session, booking.suffix)
    ticket, luot_kham_id, _ = await _chi_dinh_tu_ban_kham(api_client, booking, db_session, xn)
    chan_doan_goc = (await db_session.get(LuotKham, luot_kham_id)).chan_doan_so_bo

    res_ve = await api_client.post(
        "/api/v1/subclinical/workspace-orders", json=_body(ticket, [xn.id]), headers=booking.tokens["bs_y"]
    )
    assert res_ve.status_code == 403

    body_so = {**_body(ticket, [xn.id]), "workspace_encounter_id": str(luot_kham_id), "chan_doan_so_bo": "Ghi đè"}
    res_so = await api_client.post("/api/v1/subclinical/workspace-orders", json=body_so, headers=booking.tokens["bs_y"])
    assert res_so.status_code == 403

    luot_kham = await db_session.get(LuotKham, luot_kham_id)
    await db_session.refresh(luot_kham)
    assert luot_kham.chan_doan_so_bo == chan_doan_goc


@pytest.mark.asyncio
async def test_chi_dinh_cls_can_bat_dau_kham_va_khong_mo_lai_ve_da_dong(api_client, booking, db_session):
    xn, _, _ = await _tao_dich_vu(db_session, booking.suffix)
    headers = booking.tokens["bs_x"]

    ve_chua_kham = await _tao_ve(db_session, booking, booking.bs_x)
    res_chua_kham = await api_client.post(
        "/api/v1/subclinical/workspace-orders", json=_body(ve_chua_kham, [xn.id]), headers=headers
    )
    assert res_chua_kham.status_code == 409
    assert (await db_session.get(HangDoiKham, ve_chua_kham.id)).trang_thai == TrangThaiHangDoiEnum.CHO_KHAM.value

    ve_da_huy = await _tao_ve(db_session, booking, booking.bs_x, TrangThaiHangDoiEnum.BO_KHAM.value)
    res_da_huy = await api_client.post(
        "/api/v1/subclinical/workspace-orders", json=_body(ve_da_huy, [xn.id]), headers=headers
    )
    assert res_da_huy.status_code == 409
    ve = await db_session.get(HangDoiKham, ve_da_huy.id)
    await db_session.refresh(ve)
    assert ve.trang_thai == TrangThaiHangDoiEnum.BO_KHAM.value


@pytest.mark.asyncio
async def test_huy_chi_dinh_chi_bac_si_phu_trach_va_khi_ktv_chua_lam(api_client, booking, db_session):
    await booking.tao_tai_khoan("ktv", VaiTroEnum.KY_THUAT_VIEN.value)
    xn, sa, _ = await _tao_dich_vu(db_session, booking.suffix)
    ticket, _, order_xn = await _chi_dinh_tu_ban_kham(api_client, booking, db_session, xn)

    cancel = "/api/v1/subclinical/orders/{}/cancel"
    assert (await api_client.post(cancel.format(order_xn), headers=booking.tokens["bs_y"])).status_code == 403

    assert (await api_client.post(f"/api/v1/subclinical/orders/{order_xn}/start", headers=booking.tokens["ktv"])).status_code == 200
    assert (await api_client.post(cancel.format(order_xn), headers=booking.tokens["bs_x"])).status_code == 409

    res_sa = await api_client.post(
        "/api/v1/subclinical/workspace-orders", json=_body(ticket, [sa.id]), headers=booking.tokens["bs_x"]
    )
    order_sa = next(o["id"] for o in res_sa.json()["data"]["orders"] if o["dich_vu_id"] == sa.id)
    res_huy = await api_client.post(cancel.format(order_sa), headers=booking.tokens["bs_x"])
    assert res_huy.status_code == 200
    assert res_huy.json()["data"]["trang_thai"] == "da_huy"


@pytest.mark.asyncio
async def test_ktv_khong_tiep_nhan_trung_va_chi_nguoi_tiep_nhan_duoc_nhap_ket_qua(api_client, booking, db_session):
    await booking.tao_tai_khoan("ktv1", VaiTroEnum.KY_THUAT_VIEN.value)
    await booking.tao_tai_khoan("ktv2", VaiTroEnum.KY_THUAT_VIEN.value)
    xn, _, _ = await _tao_dich_vu(db_session, booking.suffix)
    _, _, order_id = await _chi_dinh_tu_ban_kham(api_client, booking, db_session, xn)
    start = f"/api/v1/subclinical/orders/{order_id}/start"

    res_1 = await api_client.post(start, headers=booking.tokens["ktv1"])
    assert res_1.status_code == 200
    chi_dinh = await db_session.get(ChiDinh, order_id)
    await db_session.refresh(chi_dinh)
    nguoi_nhan, gio_nhan = chi_dinh.ky_thuat_vien_id, chi_dinh.thoi_gian_thuc_hien

    assert (await api_client.post(start, headers=booking.tokens["ktv2"])).status_code == 409
    assert (await api_client.post(start, headers=booking.tokens["ktv1"])).status_code == 200
    await db_session.refresh(chi_dinh)
    assert (chi_dinh.ky_thuat_vien_id, chi_dinh.thoi_gian_thuc_hien) == (nguoi_nhan, gio_nhan)

    body = {"chi_so": {"WBC": 5}, "ket_luan": "Trong giới hạn bình thường"}
    res_ktv2 = await api_client.post(f"/api/v1/subclinical/orders/{order_id}/lab-results", json=body, headers=booking.tokens["ktv2"])
    assert res_ktv2.status_code == 403
    res_ktv1 = await api_client.post(f"/api/v1/subclinical/orders/{order_id}/lab-results", json=body, headers=booking.tokens["ktv1"])
    assert res_ktv1.status_code == 200


@pytest.mark.asyncio
async def test_bac_si_khong_thao_tac_tren_ban_ktv(api_client, booking, db_session):
    xn, sa, _ = await _tao_dich_vu(db_session, booking.suffix)
    _, _, order_xn = await _chi_dinh_tu_ban_kham(api_client, booking, db_session, xn)
    headers = booking.tokens["bs_x"]
    base = f"/api/v1/subclinical/orders/{order_xn}"

    assert (await api_client.get("/api/v1/subclinical/queue", headers=headers)).status_code == 403
    assert (await api_client.post(f"{base}/start", headers=headers)).status_code == 403
    assert (await api_client.get(f"{base}/lab-template", headers=headers)).status_code == 403
    assert (await api_client.post(f"{base}/lab-results", json={"chi_so": {"WBC": 5}}, headers=headers)).status_code == 403
    assert (await api_client.post(f"{base}/results", json={"ket_qua_chi_tiet": "x"}, headers=headers)).status_code == 403
    assert (await api_client.post(f"{base}/imaging-result", json={"hoan_tat": False}, headers=headers)).status_code == 403
    files = {"file": ("anh.png", PNG, "image/png")}
    assert (await api_client.post(f"{base}/files", files=files, headers=headers)).status_code == 403
    assert (await api_client.post(f"{base}/generate-barcode", headers=headers)).status_code == 403
    assert (await api_client.post(f"{base}/approve", headers=headers)).status_code == 403
    assert (await api_client.get(f"{base}/files", headers=headers)).status_code == 200
    assert (await api_client.get(f"{base}/files", headers=booking.tokens["bs_y"])).status_code == 403


@pytest.mark.asyncio
async def test_ket_qua_tdcn_phai_qua_duyet_moi_den_bac_si_va_benh_nhan(api_client, booking, db_session):
    await booking.tao_tai_khoan("ktv", VaiTroEnum.KY_THUAT_VIEN.value)
    _, _, ecg = await _tao_dich_vu(db_session, booking.suffix)
    _, luot_kham_id, order_id = await _chi_dinh_tu_ban_kham(api_client, booking, db_session, ecg)
    ktv = booking.tokens["ktv"]
    benh_nhan = booking.tokens["bn_a"]

    assert (await api_client.post(f"/api/v1/subclinical/orders/{order_id}/start", headers=ktv)).status_code == 200
    res_kq = await api_client.post(
        f"/api/v1/subclinical/orders/{order_id}/results",
        json={
            "ket_qua_chi_tiet": "Nhịp xoang đều",
            "ket_qua_phan_loai": "BINH_THUONG",
            "tri_so_chi_tiet": {"loai": "TDCN", "thong_so": {"nhip_tim": 78}, "ket_luan": "Nhịp xoang đều"},
        },
        headers=ktv,
    )
    assert res_kq.status_code == 200, res_kq.text
    assert res_kq.json()["data"]["trang_thai"] == "dang_thuc_hien"

    async def _ket_qua_benh_nhan():
        res = await api_client.get(f"/api/v1/clinical/encounters/{luot_kham_id}", headers=benh_nhan)
        assert res.status_code == 200, res.text
        order = next(o for o in res.json()["data"]["danh_sach_chi_dinh"] if o["id"] == order_id)
        res_history = await api_client.get("/api/v1/clinical/my-history", headers=benh_nhan)
        assert res_history.status_code == 200, res_history.text
        lich_su = next(e for e in res_history.json()["data"] if e["id"] == luot_kham_id)
        order_history = next(o for o in lich_su["danh_sach_chi_dinh"] if o["id"] == order_id)
        res_orders = await api_client.get(f"/api/v1/clinical/encounters/{luot_kham_id}/orders", headers=benh_nhan)
        order_list = next(o for o in res_orders.json()["data"] if o["id"] == order_id)
        return order, order_history, order_list

    async def _ket_qua_ban_kham():
        res = await api_client.get("/api/v1/clinical/workspace-state", headers=booking.tokens["bs_x"])
        assert res.status_code == 200, res.text
        for enc in res.json()["data"]["encounters"].values():
            for order in enc.get("danh_sach_chi_dinh") or []:
                if order.get("server_order_id") == order_id:
                    return order
        raise AssertionError("Không thấy chỉ định trên bàn khám")

    for order in await _ket_qua_benh_nhan():
        assert order["ket_qua_chi_tiet"] is None
        assert order["tep_dinh_kem_urls"] == []
    ban_kham = await _ket_qua_ban_kham()
    assert ban_kham["trang_thai"] == "dang_thuc_hien"
    assert ban_kham["trang_thai_ket_qua"] == "DA_CO_KET_QUA"
    assert not ban_kham["ket_qua_chi_tiet"]

    assert (await api_client.post(f"/api/v1/subclinical/orders/{order_id}/verify", headers=booking.tokens["bs_x"])).status_code == 409
    res_put = await api_client.put(
        f"/api/v1/clinical/orders/{order_id}/result",
        json={"ket_qua_chi_tiet": "Ghi đè", "trang_thai": "da_co_ket_qua"},
        headers=ktv,
    )
    assert res_put.status_code == 409

    res_duyet = await api_client.post(f"/api/v1/subclinical/orders/{order_id}/approve", headers=ktv)
    assert res_duyet.status_code == 200, res_duyet.text
    assert res_duyet.json()["data"]["nguoi_duyet"]["vai_tro"] == VaiTroEnum.KY_THUAT_VIEN.value

    for order in await _ket_qua_benh_nhan():
        assert order["ket_qua_chi_tiet"]
    ban_kham = await _ket_qua_ban_kham()
    assert ban_kham["trang_thai"] == "da_co_ket_qua"
    assert ban_kham["tri_so_chi_tiet"]["thong_so"] == {"nhip_tim": 78}


@pytest.mark.asyncio
async def test_anh_cloudinary_duoc_nhan_dien_de_liet_ke_va_xoa(api_client, booking, db_session, monkeypatch):
    await booking.tao_tai_khoan("ktv", VaiTroEnum.KY_THUAT_VIEN.value)
    _, sa, _ = await _tao_dich_vu(db_session, booking.suffix)
    _, _, order_id = await _chi_dinh_tu_ban_kham(api_client, booking, db_session, sa)
    ktv = booking.tokens["ktv"]
    da_goi = {}

    async def fake_upload(data, filename=None, folder=None, public_id=None, content_type="image/png"):
        da_goi.update(public_id=public_id, content_type=content_type)
        return f"https://res.cloudinary.com/demo/image/upload/v1/{folder}/{public_id}.png"

    monkeypatch.setattr(cloudinary_service, "is_configured", lambda: True)
    monkeypatch.setattr(cloudinary_service, "upload_bytes", fake_upload)

    assert (await api_client.post(f"/api/v1/subclinical/orders/{order_id}/start", headers=ktv)).status_code == 200
    res_up = await api_client.post(
        f"/api/v1/subclinical/orders/{order_id}/files", files={"file": ("sa.png", PNG, "image/png")}, headers=ktv
    )
    assert res_up.status_code == 201, res_up.text
    file_id = res_up.json()["data"]["file_id"]
    assert da_goi == {"public_id": file_id.rsplit(".", 1)[0], "content_type": "image/png"}

    res_list = await api_client.get(f"/api/v1/subclinical/orders/{order_id}/files", headers=ktv)
    items = res_list.json()["data"]["items"]
    assert [it["file_id"] for it in items] == [file_id]
    assert items[0]["url"].startswith("https://res.cloudinary.com/")

    res_del = await api_client.delete(f"/api/v1/subclinical/orders/{order_id}/files/{file_id}", headers=ktv)
    assert res_del.status_code == 200, res_del.text
    res_list = await api_client.get(f"/api/v1/subclinical/orders/{order_id}/files", headers=ktv)
    assert res_list.json()["data"]["items"] == []
