import logging
from datetime import date, datetime, timezone, timedelta
from typing import List, Optional
from sqlalchemy import and_, func, select, or_
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.clinic_time import clinic_today, clinic_tz
from app.models.appointment import (
    LichLamViec,
    LichKham,
    HangDoiKham,
    TrangThaiLichEnum,
    TrangThaiHangDoiEnum,
)
from app.models.medical import DichVu, LuotKham, BienBanDinhChinh, ChiDinh, ChanDoan, DonThuoc, ChiTietDonThuoc, HoaDon, PhieuThuChi
from app.models.user import BacSi, ChuyenKhoa, PhongKham
from app.schemas.clinical import AmendmentResponse
from app.schemas.admin import (
    AdminDashboardStatsResponse,
    AdminAnalyticsReportResponse,
    CancellationReasonBreakdown,
    SpecialtyBookingStat,
    TopDiseaseStatItem,
    TopDiseasesResponse,
    TopServiceRevenueItem,
    TopServicesResponse,
    DoctorPerformanceStatItem,
    DoctorPerformanceResponse,
    RoomWorkloadStatItem,
    RoomWorkloadResponse,
    TopMedicineStatItem,
    TopMedicinesResponse,
)

logger = logging.getLogger(__name__)


def _vn_today() -> date:
    return clinic_today()


def _vn_date_bounds(d_start: date, d_end: date) -> tuple[datetime, datetime]:
    start_vn = datetime(d_start.year, d_start.month, d_start.day, tzinfo=clinic_tz())
    end_vn = datetime(d_end.year, d_end.month, d_end.day, tzinfo=clinic_tz()) + timedelta(days=1)
    return start_vn.astimezone(timezone.utc), end_vn.astimezone(timezone.utc)


class AdminAnalyticsService:

    async def _refunded_between(self, db: AsyncSession, start_utc: datetime, end_utc: datetime) -> float:
        stmt = select(func.sum(PhieuThuChi.so_tien)).where(
            PhieuThuChi.loai_phieu == "CHI",
            PhieuThuChi.hoa_don_id.is_not(None),
            PhieuThuChi.thoi_gian >= start_utc,
            PhieuThuChi.thoi_gian < end_utc,
        )
        return float((await db.execute(stmt)).scalar() or 0.0)

    async def get_dashboard_stats(
        self,
        query_date: Optional[date],
        db: AsyncSession,
        tu_ngay: Optional[date] = None,
        den_ngay: Optional[date] = None,
    ) -> AdminDashboardStatsResponse:
        d_end = den_ngay or query_date or _vn_today()
        d_start = tu_ngay or d_end
        if d_start > d_end:
            d_start, d_end = d_end, d_start
        start_utc, end_utc = _vn_date_bounds(d_start, d_end)

        stmt_apts = select(LichKham).where(
            LichKham.ngay_kham >= d_start,
            LichKham.ngay_kham <= d_end,
        )
        apts = (await db.execute(stmt_apts)).scalars().all()

        tong_apts = len(apts)
        so_check_in = sum(1 for a in apts if a.trang_thai in ("da_tiep_nhan", "dang_kham", "da_kham"))
        so_dang_kham = sum(1 for a in apts if a.trang_thai == "dang_kham")
        so_hoan_tat = sum(1 for a in apts if a.trang_thai == "da_kham")
        so_huy = sum(1 for a in apts if a.trang_thai in ("da_huy", "tu_dong_huy"))
        so_noshow = sum(1 for a in apts if a.trang_thai == "no_show")

        stmt_queue = select(HangDoiKham).where(
            HangDoiKham.ngay_kham >= d_start,
            HangDoiKham.ngay_kham <= d_end,
        )
        tickets = (await db.execute(stmt_queue)).scalars().all()

        so_cho_kham = sum(1 for t in tickets if t.trang_thai == TrangThaiHangDoiEnum.CHO_KHAM.value)
        so_dang_kham_queue = sum(1 for t in tickets if t.trang_thai == TrangThaiHangDoiEnum.DANG_KHAM.value)
        so_da_kham_queue = sum(1 for t in tickets if t.trang_thai == TrangThaiHangDoiEnum.DA_KHAM.value)
        so_tam_hoan = sum(1 for t in tickets if t.trang_thai == TrangThaiHangDoiEnum.TAM_HOAN.value)
        so_bo_kham = sum(1 for t in tickets if t.trang_thai == TrangThaiHangDoiEnum.BO_KHAM.value)

        wait_times = []
        for t in tickets:
            start_cin = t.thoi_gian_xep_hang_lai or t.thoi_gian_check_in
            if t.thoi_gian_bat_dau and start_cin:
                diff = (t.thoi_gian_bat_dau - start_cin).total_seconds() / 60.0
                if diff >= 0:
                    wait_times.append(diff)
            elif start_cin and t.trang_thai == TrangThaiHangDoiEnum.CHO_KHAM.value:
                now = datetime.now(timezone.utc)
                cin = start_cin.replace(tzinfo=timezone.utc) if start_cin.tzinfo is None else start_cin
                diff = (now - cin).total_seconds() / 60.0
                if diff >= 0:
                    wait_times.append(diff)

        avg_wait = round(sum(wait_times) / len(wait_times), 1) if wait_times else 0.0

        stmt_bs = select(func.count(BacSi.id)).where(BacSi.is_active.is_(True))
        active_doctors = (await db.execute(stmt_bs)).scalar() or 0

        stmt_ck = select(func.count(ChuyenKhoa.id)).where(ChuyenKhoa.is_active.is_(True))
        active_depts = (await db.execute(stmt_ck)).scalar() or 0

        stmt_total_rooms = select(func.count(PhongKham.id)).where(PhongKham.is_active.is_(True))
        total_rooms = (await db.execute(stmt_total_rooms)).scalar() or 0

        stmt_used_rooms = select(func.count(func.distinct(LichLamViec.phong_kham_id))).where(
            LichLamViec.ngay_lam_viec >= d_start,
            LichLamViec.ngay_lam_viec <= d_end,
            LichLamViec.is_active.is_(True),
            LichLamViec.phong_kham_id.is_not(None)
        )
        used_rooms = (await db.execute(stmt_used_rooms)).scalar() or 0
        cong_suat_buong = round((used_rooms / total_rooms * 100.0), 1) if total_rooms > 0 else 0.0

        stmt_locked = select(func.count(LuotKham.id)).where(LuotKham.is_locked.is_(True))
        locked_emr = (await db.execute(stmt_locked)).scalar() or 0

        stmt_amendments = select(func.count(BienBanDinhChinh.id))
        total_amendments = (await db.execute(stmt_amendments)).scalar() or 0

        stmt_high_amend = select(func.count(BienBanDinhChinh.id)).where(BienBanDinhChinh.muc_do_nghiem_trong == 'CAO')
        high_amendments = (await db.execute(stmt_high_amend)).scalar() or 0

        stmt_redflags = select(func.count(LichKham.id)).where(
            LichKham.ngay_kham >= d_start,
            LichKham.ngay_kham <= d_end,
            or_(
                LichKham.ly_do_kham.ilike("%cấp cứu%"),
                LichKham.trieu_chung_ban_dau.ilike("%cấp cứu%")
            )
        )
        so_redflags = (await db.execute(stmt_redflags)).scalar() or 0

        stmt_revenue = (
            select(func.sum(BacSi.gia_kham_mac_dinh))
            .select_from(LichKham)
            .join(BacSi, LichKham.bac_si_id == BacSi.id)
            .where(
                LichKham.ngay_kham >= d_start,
                LichKham.ngay_kham <= d_end,
                LichKham.trang_thai.notin_([TrangThaiLichEnum.DA_HUY.value, TrangThaiLichEnum.TU_DONG_HUY.value])
            )
        )
        est_rev = float((await db.execute(stmt_revenue)).scalar() or 0.0)

        stmt_walkin_rev = (
            select(func.sum(BacSi.gia_kham_mac_dinh))
            .select_from(LuotKham)
            .join(BacSi, LuotKham.bac_si_id == BacSi.id)
            .where(
                LuotKham.lich_kham_id.is_(None),
                LuotKham.thoi_gian_bat_dau >= start_utc,
                LuotKham.thoi_gian_bat_dau < end_utc,
            )
        )
        walkin_rev = float((await db.execute(stmt_walkin_rev)).scalar() or 0.0)
        est_rev = est_rev + walkin_rev

        stmt_paraclinical = (
            select(func.sum(ChiDinh.don_gia_tai_thoi_diem * ChiDinh.so_luong))
            .select_from(ChiDinh)
            .join(LuotKham, ChiDinh.luot_kham_id == LuotKham.id)
            .outerjoin(LichKham, LuotKham.lich_kham_id == LichKham.id)
            .where(
                or_(
                    and_(LichKham.ngay_kham >= d_start, LichKham.ngay_kham <= d_end),
                    and_(
                        LichKham.id.is_(None),
                        or_(
                            and_(LuotKham.thoi_gian_bat_dau >= start_utc, LuotKham.thoi_gian_bat_dau < end_utc),
                            and_(ChiDinh.created_at >= start_utc, ChiDinh.created_at < end_utc),
                        ),
                    ),
                ),
                or_(
                    LichKham.id.is_(None),
                    LichKham.trang_thai.notin_([TrangThaiLichEnum.DA_HUY.value, TrangThaiLichEnum.TU_DONG_HUY.value]),
                ),
                ChiDinh.trang_thai != "da_huy"
            )
        )
        paraclinical_rev = float((await db.execute(stmt_paraclinical)).scalar() or 0.0)

        stmt_paid_hd = (
            select(func.sum(HoaDon.thuc_thu))
            .where(
                HoaDon.trang_thai.in_(("da_thu", "hoan_tien_mot_phan", "da_hoan_tien")),
                or_(
                    and_(HoaDon.ngay_thanh_toan >= start_utc, HoaDon.ngay_thanh_toan < end_utc),
                    and_(
                        HoaDon.ngay_thanh_toan.is_(None),
                        HoaDon.created_at >= start_utc,
                        HoaDon.created_at < end_utc,
                    ),
                ),
            )
        )
        paid_hd_rev = float((await db.execute(stmt_paid_hd)).scalar() or 0.0)
        tong_doanh_thu = paid_hd_rev - await self._refunded_between(db, start_utc, end_utc)
        doanh_thu_du_kien = est_rev + paraclinical_rev
        ty_le_noshow = round((so_noshow / tong_apts * 100.0), 1) if tong_apts > 0 else 0.0

        return AdminDashboardStatsResponse(
            ngay_bao_cao=d_end,
            tong_lich_hen_hom_nay=tong_apts,
            so_ca_da_check_in=so_check_in,
            so_ca_cho_kham=so_cho_kham,
            so_ca_dang_kham=so_dang_kham if so_dang_kham > 0 else so_dang_kham_queue,
            so_ca_hoan_tat_kham=so_hoan_tat if so_hoan_tat > 0 else so_da_kham_queue,
            so_ca_tam_hoan=so_tam_hoan,
            so_ca_bo_kham=so_bo_kham,
            so_ca_da_huy=so_huy,
            so_ca_no_show=so_noshow,
            thoi_gian_cho_trung_binh_phut=avg_wait,
            cong_suat_buong_kham_pct=cong_suat_buong,
            tong_bac_si_hoat_dong=active_doctors,
            tong_chuyen_khoa=active_depts,
            so_ca_canh_bao_cap_cuu=so_redflags,
            so_bien_ban_dinh_chinh=total_amendments,
            so_dinh_chinh_muc_cao=high_amendments,
            so_benh_an_da_khoa=locked_emr,
            doanh_thu_kham_lam_sang=est_rev,
            doanh_thu_can_lam_sang=paraclinical_rev,
            tong_doanh_thu_trong_ngay=tong_doanh_thu,
            ty_le_that_thoat_noshow_pct=ty_le_noshow,
            doanh_thu_du_kien_hom_nay=doanh_thu_du_kien,
        )



    async def get_amendments_admin(
        self,
        db: AsyncSession,
        trang_thai: Optional[str] = None
    ) -> List[AmendmentResponse]:
        from app.models.medical import LuotKham
        from app.models.user import BenhNhan
        from sqlalchemy.orm import selectinload

        stmt = (
            select(BienBanDinhChinh)
            .options(
                selectinload(BienBanDinhChinh.luot_kham).selectinload(LuotKham.benh_nhan).selectinload(BenhNhan.nguoi_dung),
                selectinload(BienBanDinhChinh.requested_by),
                selectinload(BienBanDinhChinh.approved_by),
            )
            .order_by(BienBanDinhChinh.created_at.desc())
        )
        if trang_thai:
            stmt = stmt.where(BienBanDinhChinh.trang_thai == trang_thai)
        rows = (await db.execute(stmt)).scalars().all()
        from app.services.clinical.clinical_service import clinical_service
        results = []
        for r in rows:
            resp = clinical_service._to_amendment_response(r)
            if r.luot_kham:
                resp.ma_kcb = r.luot_kham.ma_kcb
                if r.luot_kham.benh_nhan:
                    resp.ma_benh_nhan = r.luot_kham.benh_nhan.ma_dinh_danh_y_te
                    if r.luot_kham.benh_nhan.nguoi_dung:
                        resp.ten_benh_nhan = r.luot_kham.benh_nhan.nguoi_dung.ho_ten
            if r.requested_by:
                resp.ten_bac_si_yeu_cau = r.requested_by.ho_ten
            if r.approved_by:
                resp.ten_nguoi_duyet = r.approved_by.ho_ten
            results.append(resp)
        return results



    async def get_analytics_report_admin(
        self,
        db: AsyncSession,
        tu_ngay: Optional[date] = None,
        den_ngay: Optional[date] = None
    ) -> AdminAnalyticsReportResponse:
        from datetime import timedelta
        d_end = den_ngay or date.today()
        d_start = tu_ngay or (d_end - timedelta(days=30))

        stmt = select(LichKham).where(
            LichKham.ngay_kham >= d_start,
            LichKham.ngay_kham <= d_end
        )
        apts = (await db.execute(stmt)).scalars().all()
        tong_dat = len(apts)

        completed = sum(1 for a in apts if a.trang_thai == TrangThaiLichEnum.DA_KHAM.value)
        noshow = sum(1 for a in apts if a.trang_thai == TrangThaiLichEnum.NO_SHOW.value)

        pt_cancel = sum(1 for a in apts if a.trang_thai == TrangThaiLichEnum.DA_HUY.value and a.nguoi_huy_vai_tro == "benh_nhan")
        auto_cancel = sum(1 for a in apts if a.trang_thai == TrangThaiLichEnum.TU_DONG_HUY.value)
        clinic_cancel = sum(1 for a in apts if a.trang_thai == TrangThaiLichEnum.DA_HUY.value and a.nguoi_huy_vai_tro != "benh_nhan")
        total_cancel = pt_cancel + auto_cancel + clinic_cancel

        ty_le_noshow = round((noshow / tong_dat * 100.0), 1) if tong_dat > 0 else 0.0
        ty_le_huy = round((total_cancel / tong_dat * 100.0), 1) if tong_dat > 0 else 0.0

        depts = (await db.execute(select(ChuyenKhoa))).scalars().all()
        dept_stats = []
        for d in depts:
            doc_ids = (await db.execute(select(BacSi.id).where(BacSi.chuyen_khoa_id == d.id))).scalars().all()
            if doc_ids:
                d_apts = [a for a in apts if a.bac_si_id in doc_ids]
                d_total = len(d_apts)
                d_done = sum(1 for a in d_apts if a.trang_thai == TrangThaiLichEnum.DA_KHAM.value)
                d_canc = sum(1 for a in d_apts if a.trang_thai in [TrangThaiLichEnum.DA_HUY.value, TrangThaiLichEnum.TU_DONG_HUY.value])
                dept_stats.append(SpecialtyBookingStat(
                    chuyen_khoa_id=d.id,
                    ten_chuyen_khoa=d.ten_chuyen_khoa,
                    so_luot_dat=d_total,
                    so_hoan_tat=d_done,
                    so_da_huy=d_canc
                ))

        ai_rep = await self.get_ai_accuracy_report(db)

        return AdminAnalyticsReportResponse(
            tu_ngay=d_start,
            den_ngay=d_end,
            tong_luot_dat_kham=tong_dat,
            so_luot_kham_hoan_tat=completed,
            so_luot_no_show=noshow,
            ty_le_no_show_pct=ty_le_noshow,
            phan_tich_huy=CancellationReasonBreakdown(
                benh_nhan_tu_huy=pt_cancel,
                tu_dong_huy_qua_han_24h=auto_cancel,
                phong_kham_huy_do_bac_si_nghi=clinic_cancel,
                tong_so_huy=total_cancel
            ),
            ty_le_huy_tong_hop_pct=ty_le_huy,
            do_chinh_xac_ai_pct=ai_rep.ty_le_chinh_xac_toan_vien_pct,
            thong_ke_chuyen_khoa=dept_stats
        )

    async def get_top_icd10_diseases(
        self,
        db: AsyncSession,
        tu_ngay: Optional[date] = None,
        den_ngay: Optional[date] = None,
        limit: int = 10,
    ) -> TopDiseasesResponse:
        d_end = den_ngay or _vn_today()
        d_start = tu_ngay or (d_end - timedelta(days=30))
        start_utc, end_utc = _vn_date_bounds(d_start, d_end)

        stmt = (
            select(
                ChanDoan.ma_icd10,
                ChanDoan.ten_benh_chan_doan,
                func.count(ChanDoan.id).label("so_ca")
            )
            .join(LuotKham, ChanDoan.luot_kham_id == LuotKham.id)
            .where(
                LuotKham.thoi_gian_bat_dau >= start_utc,
                LuotKham.thoi_gian_bat_dau < end_utc,
            )
            .group_by(ChanDoan.ma_icd10, ChanDoan.ten_benh_chan_doan)
            .order_by(func.count(ChanDoan.id).desc())
            .limit(limit)
        )
        rows = (await db.execute(stmt)).all()

        stmt_total = (
            select(func.count(ChanDoan.id))
            .join(LuotKham, ChanDoan.luot_kham_id == LuotKham.id)
            .where(
                LuotKham.thoi_gian_bat_dau >= start_utc,
                LuotKham.thoi_gian_bat_dau < end_utc,
            )
        )
        total_diagnoses = (await db.execute(stmt_total)).scalar() or 0

        items: List[TopDiseaseStatItem] = []
        for r in rows:
            cnt = r.so_ca
            pct = round((cnt / total_diagnoses * 100.0), 1) if total_diagnoses > 0 else 0.0
            items.append(TopDiseaseStatItem(
                ma_icd10=r.ma_icd10,
                ten_benh=r.ten_benh_chan_doan,
                so_ca_mac=cnt,
                ty_le_pct=pct
            ))

        return TopDiseasesResponse(
            tu_ngay=d_start,
            den_ngay=d_end,
            tong_so_ca_chan_doan=total_diagnoses,
            items=items
        )

    async def get_top_services_analytics(
        self,
        db: AsyncSession,
        tu_ngay: Optional[date] = None,
        den_ngay: Optional[date] = None,
        limit: int = 10,
    ) -> TopServicesResponse:
        d_end = den_ngay or _vn_today()
        d_start = tu_ngay or (d_end - timedelta(days=30))
        start_utc, end_utc = _vn_date_bounds(d_start, d_end)

        stmt = (
            select(
                DichVu.id,
                DichVu.ma_dich_vu,
                DichVu.ten_dich_vu,
                DichVu.ma_nhom_byt,
                DichVu.don_gia,
                func.sum(ChiDinh.so_luong).label("tong_so_luong"),
                func.sum(ChiDinh.don_gia_tai_thoi_diem * ChiDinh.so_luong).label("tong_doanh_thu")
            )
            .join(ChiDinh, ChiDinh.dich_vu_id == DichVu.id)
            .join(LuotKham, ChiDinh.luot_kham_id == LuotKham.id)
            .where(
                LuotKham.thoi_gian_bat_dau >= start_utc,
                LuotKham.thoi_gian_bat_dau < end_utc,
                ChiDinh.trang_thai != "da_huy"
            )
            .group_by(DichVu.id, DichVu.ma_dich_vu, DichVu.ten_dich_vu, DichVu.ma_nhom_byt, DichVu.don_gia)
            .order_by(func.sum(ChiDinh.don_gia_tai_thoi_diem * ChiDinh.so_luong).desc())
            .limit(limit)
        )
        rows = (await db.execute(stmt)).all()

        stmt_total_rev = (
            select(func.sum(ChiDinh.don_gia_tai_thoi_diem * ChiDinh.so_luong))
            .join(LuotKham, ChiDinh.luot_kham_id == LuotKham.id)
            .where(
                LuotKham.thoi_gian_bat_dau >= start_utc,
                LuotKham.thoi_gian_bat_dau < end_utc,
                ChiDinh.trang_thai != "da_huy"
            )
        )
        total_cls_rev = float((await db.execute(stmt_total_rev)).scalar() or 0.0)

        items: List[TopServiceRevenueItem] = []
        for r in rows:
            rev = float(r.tong_doanh_thu or 0.0)
            pct = round((rev / total_cls_rev * 100.0), 1) if total_cls_rev > 0 else 0.0
            items.append(TopServiceRevenueItem(
                dich_vu_id=r.id,
                ma_dich_vu=r.ma_dich_vu,
                ten_dich_vu=r.ten_dich_vu,
                ma_nhom_byt=r.ma_nhom_byt,
                so_luong_chi_dinh=int(r.tong_so_luong or 0),
                don_gia=float(r.don_gia or 0.0),
                tong_doanh_thu=rev,
                ty_le_doanh_thu_pct=pct
            ))

        return TopServicesResponse(
            tu_ngay=d_start,
            den_ngay=d_end,
            tong_doanh_thu_cls=total_cls_rev,
            items=items
        )

    async def get_doctor_performance_analytics(
        self,
        db: AsyncSession,
        tu_ngay: Optional[date] = None,
        den_ngay: Optional[date] = None,
        chuyen_khoa_id: Optional[int] = None,
    ) -> DoctorPerformanceResponse:
        d_end = den_ngay or _vn_today()
        d_start = tu_ngay or (d_end - timedelta(days=30))
        start_utc, end_utc = _vn_date_bounds(d_start, d_end)

        stmt_docs = (
            select(BacSi)
            .options(selectinload(BacSi.nguoi_dung), selectinload(BacSi.chuyen_khoa))
            .where(BacSi.is_active.is_(True))
        )
        if chuyen_khoa_id:
            stmt_docs = stmt_docs.where(BacSi.chuyen_khoa_id == chuyen_khoa_id)

        docs = (await db.execute(stmt_docs)).scalars().all()
        doc_ids = [d.id for d in docs]
        if not doc_ids:
            return DoctorPerformanceResponse(tu_ngay=d_start, den_ngay=d_end, items=[])

        stmt_encounters = (
            select(LuotKham)
            .where(
                LuotKham.bac_si_id.in_(doc_ids),
                LuotKham.thoi_gian_bat_dau >= start_utc,
                LuotKham.thoi_gian_bat_dau < end_utc,
            )
        )
        encounters = (await db.execute(stmt_encounters)).scalars().all()

        stmt_apts = (
            select(LichKham)
            .where(
                LichKham.bac_si_id.in_(doc_ids),
                LichKham.ngay_kham >= d_start,
                LichKham.ngay_kham <= d_end,
            )
        )
        apts = (await db.execute(stmt_apts)).scalars().all()

        items: List[DoctorPerformanceStatItem] = []
        for doc in docs:
            d_encs = [e for e in encounters if e.bac_si_id == doc.id and (e.is_locked or e.thoi_gian_ket_thuc is not None)]
            d_apts = [a for a in apts if a.bac_si_id == doc.id]

            so_tiep_nhan = len(d_apts)
            so_xong = len(d_encs)
            so_noshow = sum(1 for a in d_apts if a.trang_thai == TrangThaiLichEnum.NO_SHOW.value)

            durations = []
            for e in d_encs:
                if e.thoi_gian_bat_dau and e.thoi_gian_ket_thuc:
                    dur_min = (e.thoi_gian_ket_thuc - e.thoi_gian_bat_dau).total_seconds() / 60.0
                    if 1.0 <= dur_min <= 180.0:
                        durations.append(dur_min)
            avg_duration = round(sum(durations) / len(durations), 1) if durations else 15.0

            rev = float(so_xong * (doc.gia_kham_mac_dinh or 200000.0))

            items.append(DoctorPerformanceStatItem(
                bac_si_id=doc.id,
                ho_ten=doc.nguoi_dung.ho_ten if doc.nguoi_dung else f"BS {doc.id}",
                chuyen_khoa=doc.chuyen_khoa.ten_chuyen_khoa if doc.chuyen_khoa else "Đa khoa",
                hoc_vi=doc.hoc_vi or "BS",
                so_ca_tiep_nhan=so_tiep_nhan,
                so_ca_kham_xong=so_xong,
                so_ca_no_show=so_noshow,
                thoi_gian_kham_tb_phut=avg_duration,
                doanh_thu_mang_lai=rev
            ))

        items.sort(key=lambda x: x.so_ca_kham_xong, reverse=True)

        return DoctorPerformanceResponse(
            tu_ngay=d_start,
            den_ngay=d_end,
            items=items
        )

    async def get_room_workload_analytics(
        self,
        db: AsyncSession,
        tu_ngay: Optional[date] = None,
        den_ngay: Optional[date] = None,
    ) -> RoomWorkloadResponse:
        d_end = den_ngay or _vn_today()
        d_start = tu_ngay or (d_end - timedelta(days=7))
        start_utc, end_utc = _vn_date_bounds(d_start, d_end)

        rooms = (await db.execute(select(PhongKham).where(PhongKham.is_active.is_(True)).order_by(PhongKham.ma_phong.asc()))).scalars().all()
        if not rooms:
            return RoomWorkloadResponse(tu_ngay=d_start, den_ngay=d_end, items=[])

        shifts = (await db.execute(
            select(LichLamViec).where(
                LichLamViec.ngay_lam_viec >= d_start,
                LichLamViec.ngay_lam_viec <= d_end,
                LichLamViec.is_active.is_(True),
                LichLamViec.phong_kham_id.isnot(None),
            )
        )).scalars().all()

        queues = (await db.execute(
            select(HangDoiKham).where(
                HangDoiKham.ngay_kham >= d_start,
                HangDoiKham.ngay_kham <= d_end,
                HangDoiKham.phong_kham_id.isnot(None),
            )
        )).scalars().all()

        enc_by_room_rows = (await db.execute(
            select(BacSi.phong_kham_id, func.count(LuotKham.id))
            .join(BacSi, LuotKham.bac_si_id == BacSi.id)
            .where(
                BacSi.phong_kham_id.isnot(None),
                LuotKham.thoi_gian_bat_dau >= start_utc,
                LuotKham.thoi_gian_bat_dau < end_utc,
            )
            .group_by(BacSi.phong_kham_id)
        )).all()
        enc_count_map = {row[0]: int(row[1] or 0) for row in enc_by_room_rows}

        items: List[RoomWorkloadStatItem] = []
        for rm in rooms:
            rm_shifts = [s for s in shifts if s.phong_kham_id == rm.id]
            rm_queues = [q for q in queues if q.phong_kham_id == rm.id]

            so_ca = len(rm_shifts)
            so_pt = max(len(rm_queues), enc_count_map.get(rm.id, 0))

            dinh_muc = so_ca * 12
            util_pct = round((so_pt / dinh_muc * 100.0), 1) if dinh_muc > 0 else (0.0 if so_pt == 0 else 100.0)

            if util_pct == 0.0:
                tai_status = "TRONG"
            elif util_pct > 100.0:
                tai_status = "QUA_TAI"
            elif util_pct >= 80.0:
                tai_status = "CAO"
            else:
                tai_status = "BINH_THUONG"

            items.append(RoomWorkloadStatItem(
                phong_kham_id=rm.id,
                ma_phong=rm.ma_phong,
                ten_phong=rm.ten_phong,
                loai_phong=rm.loai_phong,
                tang=rm.tang,
                so_ca_truc_phan_cong=so_ca,
                so_benh_nhan_da_phuc_vu=so_pt,
                cong_suat_su_dung_pct=util_pct,
                trang_thai_tai=tai_status
            ))

        return RoomWorkloadResponse(
            tu_ngay=d_start,
            den_ngay=d_end,
            items=items
        )




    async def get_top_medicines_analytics(
        self,
        db: AsyncSession,
        tu_ngay: Optional[date] = None,
        den_ngay: Optional[date] = None,
        limit: int = 10,
    ) -> TopMedicinesResponse:
        d_end = den_ngay or _vn_today()
        d_start = tu_ngay or (d_end - timedelta(days=30))
        start_utc, end_utc = _vn_date_bounds(d_start, d_end)

        stmt = (
            select(
                ChiTietDonThuoc.ten_thuoc,
                ChiTietDonThuoc.hoat_chat,
                ChiTietDonThuoc.don_vi_tinh,
                func.count(ChiTietDonThuoc.id).label("so_luot_ke"),
                func.sum(ChiTietDonThuoc.so_luong).label("tong_so_luong"),
            )
            .join(DonThuoc, ChiTietDonThuoc.don_thuoc_id == DonThuoc.id)
            .where(
                DonThuoc.created_at >= start_utc,
                DonThuoc.created_at < end_utc,
            )
            .group_by(
                ChiTietDonThuoc.ten_thuoc,
                ChiTietDonThuoc.hoat_chat,
                ChiTietDonThuoc.don_vi_tinh,
            )
            .order_by(func.count(ChiTietDonThuoc.id).desc())
            .limit(limit)
        )
        rows = (await db.execute(stmt)).all()

        stmt_total = (
            select(func.count(ChiTietDonThuoc.id))
            .join(DonThuoc, ChiTietDonThuoc.don_thuoc_id == DonThuoc.id)
            .where(
                DonThuoc.created_at >= start_utc,
                DonThuoc.created_at < end_utc,
            )
        )
        total_prescriptions = int((await db.execute(stmt_total)).scalar() or 0)

        items: List[TopMedicineStatItem] = []
        for r in rows:
            items.append(
                TopMedicineStatItem(
                    ten_thuoc=r.ten_thuoc,
                    hoat_chat=r.hoat_chat,
                    don_vi_tinh=r.don_vi_tinh,
                    so_luot_ke=int(r.so_luot_ke or 0),
                    tong_so_luong=int(r.tong_so_luong or 0),
                    nhom="Thuốc tân dược",
                )
            )

        return TopMedicinesResponse(
            tu_ngay=d_start,
            den_ngay=d_end,
            tong_so_luot_ke=total_prescriptions,
            items=items,
        )


admin_analytics_service = AdminAnalyticsService()
