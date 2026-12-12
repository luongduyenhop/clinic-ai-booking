from datetime import datetime, timezone
import pytest
from sqlalchemy import select

from app.models.appointment import CaLamViecEnum, HangDoiKham, LichKham, TrangThaiHangDoiEnum, TrangThaiLichEnum
from app.models.medical import ChiDinh, DichVu, LuotKham
from app.services.appointment.appointment_service import clinic_now


@pytest.mark.asyncio
async def test_workspace_state_start_exam_creates_encounter_and_persists_dang_kham(api_client, booking, db_session):
    today = clinic_now().date()
    now = datetime.now(timezone.utc)
    lich = LichKham(
        ma_lich_kham=f"LK-WS-{booking.suffix}",
        benh_nhan_id=booking.bn_a.id,
        bac_si_id=booking.bs_x.id,
        ngay_kham=today,
        trang_thai=TrangThaiLichEnum.DA_TIEP_NHAN.value,
        ly_do_kham="Khám mắt định kỳ",
    )
    db_session.add(lich)
    await db_session.flush()

    ticket = HangDoiKham(
        lich_kham_id=lich.id,
        benh_nhan_id=booking.bn_a.id,
        bac_si_id=booking.bs_x.id,
        ngay_kham=today,
        ca_kham=CaLamViecEnum.SANG.value,
        so_thu_tu_kham=1,
        trang_thai=TrangThaiHangDoiEnum.CHO_KHAM.value,
        thoi_gian_check_in=now,
    )
    db_session.add(ticket)
    await db_session.commit()

    headers = booking.tokens["bs_x"]

    res_initial = await api_client.get("/api/v1/clinical/workspace-state", headers=headers)
    assert res_initial.status_code == 200
    initial_data = res_initial.json()["data"]
    assert initial_data["queue"][0]["trang_thai"] == "cho_kham"
    assert initial_data["encounters"][f"ticket-{ticket.id}"]["luot_kham_server_id"] is None

    res_start = await api_client.put(
        "/api/v1/clinical/workspace-state",
        json={
            "queue": [
                {
                    "ticket_id": ticket.id,
                    "trang_thai": "dang_kham",
                    "so_lan_goi": 1,
                    "ghi_chu": "Đang khám",
                }
            ]
        },
        headers=headers,
    )
    assert res_start.status_code == 200, res_start.text

    res_after = await api_client.get("/api/v1/clinical/workspace-state", headers=headers)
    assert res_after.status_code == 200
    after_data = res_after.json()["data"]
    assert after_data["queue"][0]["trang_thai"] == "dang_kham"
    enc_after = after_data["encounters"][f"ticket-{ticket.id}"]
    assert enc_after["luot_kham_server_id"] is not None
    assert enc_after["thoi_gian_bat_dau"] is not None

    res_draft = await api_client.put(
        "/api/v1/clinical/workspace-state",
        json={
            "encounters": {
                f"ticket-{ticket.id}": {
                    "ly_do_vao_kham": "Mờ mắt phải",
                    "nhiet_do_c": "36.8",
                }
            }
        },
        headers=headers,
    )
    assert res_draft.status_code == 200, res_draft.text

    lk = (await db_session.execute(select(LuotKham).where(LuotKham.hang_doi_kham_id == ticket.id))).scalar_one()
    assert lk.ly_do_vao_kham == "Mờ mắt phải"


@pytest.mark.asyncio
async def test_workspace_state_preserves_dang_kham_for_returned_cls_ticket(api_client, booking, db_session):
    today = clinic_now().date()
    now = datetime.now(timezone.utc)
    lich = await booking.tao_lich(booking.bn_a, booking.bs_x, now, trang_thai=TrangThaiLichEnum.DANG_KHAM.value)
    ticket = HangDoiKham(
        lich_kham_id=lich.id,
        benh_nhan_id=booking.bn_a.id,
        bac_si_id=booking.bs_x.id,
        ngay_kham=today,
        ca_kham=CaLamViecEnum.SANG.value,
        so_thu_tu_kham=2,
        trang_thai=TrangThaiHangDoiEnum.TAM_HOAN.value,
        thoi_gian_check_in=now,
    )
    db_session.add(ticket)
    await db_session.flush()

    luot_kham = LuotKham(
        lich_kham_id=lich.id,
        hang_doi_kham_id=ticket.id,
        bac_si_id=booking.bs_x.id,
        benh_nhan_id=booking.bn_a.id,
        thoi_gian_bat_dau=now,
    )
    db_session.add(luot_kham)
    dv = DichVu(
        ma_dich_vu=f"DV-WS-{booking.suffix}",
        ten_dich_vu="Xét nghiệm máu",
        don_gia=100000,
        don_vi_tinh="Lần",
        ma_nhom_byt="xet_nghiem",
        is_active=True,
    )
    db_session.add(dv)
    await db_session.flush()

    db_session.add(
        ChiDinh(
            luot_kham_id=luot_kham.id,
            dich_vu_id=dv.id,
            so_luong=1,
            don_gia_tai_thoi_diem=100000,
            trang_thai="da_co_ket_qua",
            bac_si_chi_dinh_id=booking.bs_x.id,
        )
    )
    await db_session.commit()

    headers = booking.tokens["bs_x"]
    res_ready = await api_client.get("/api/v1/clinical/workspace-state", headers=headers)
    assert res_ready.status_code == 200
    assert res_ready.json()["data"]["queue"][0]["trang_thai"] == "co_ket_qua_cls"

    res_recall = await api_client.put(
        "/api/v1/clinical/workspace-state",
        json={"queue": [{"ticket_id": ticket.id, "trang_thai": "dang_kham", "so_lan_goi": 2, "ghi_chu": "Đang khám"}]},
        headers=headers,
    )
    assert res_recall.status_code == 200, res_recall.text

    res_after = await api_client.get("/api/v1/clinical/workspace-state", headers=headers)
    assert res_after.status_code == 200
    assert res_after.json()["data"]["queue"][0]["trang_thai"] == "dang_kham"
