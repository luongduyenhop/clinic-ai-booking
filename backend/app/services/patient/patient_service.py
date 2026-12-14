import json
from typing import List, Optional
from sqlalchemy import desc, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.exceptions import BadRequestException, ConflictException, ForbiddenException, NotFoundException
from app.models.medical import ChiDinh, DanhGiaDichVu, DonThuoc, HoaDon, LuotKham, PhieuThuChi
from app.models.user import BacSi, BenhNhan, HoSoNguoiThan, NguoiDung, TaiKhoan, VaiTroEnum
from app.schemas.patient import (
    FamilyMemberCreateRequest,
    FamilyMemberResponse,
    FamilyMemberUpdateRequest,
    PatientDiagnosisResponse,
    PatientMedicalRecordSummaryResponse,
    PatientLabAttachmentResponse,
    PatientLabResultDetailResponse,
    PatientLabResultResponse,
    PatientPrescriptionItemResponse,
    PatientPrescriptionResponse,
    PatientProfileResponse,
    PatientProfileUpdateRequest,
    PatientVitalSignsResponse,
    ServiceFeedbackCreateRequest,
    ServiceFeedbackResponse,
)


class PatientService:

    @staticmethod
    def _clean_conclusion(raw_text: Optional[str], default_msg: str = "Đã có kết quả") -> str:
        if not raw_text:
            return default_msg
        trimmed = str(raw_text).strip()
        if trimmed.startswith("{") and trimmed.endswith("}"):
            try:
                parsed = json.loads(trimmed)
                if isinstance(parsed, dict):
                    return str(parsed.get("ket_luan") or parsed.get("ghi_chu") or default_msg)
            except Exception:
                pass
        return trimmed

    @staticmethod
    def _lab_result_type(order: ChiDinh) -> str:
        report_type = order.phieu_ket_qua.loai_ket_qua if order.phieu_ket_qua else None
        if report_type and report_type.strip():
            return report_type.strip().upper()
        group = (order.dich_vu.ma_nhom_byt or "").strip().upper() if order.dich_vu else ""
        return {
            "XN": "XET_NGHIEM",
            "XET_NGHIEM": "XET_NGHIEM",
            "CDHA": "CHAN_DOAN_HINH_ANH",
            "CHAN_DOAN_HINH_ANH": "CHAN_DOAN_HINH_ANH",
            "TDCN": "THAM_DO_CHUC_NANG",
            "NOI_SOI": "NOI_SOI",
            "TT": "THU_THUAT",
        }.get(group, "CHUA_PHAN_LOAI")

    async def _get_current_benh_nhan(self, user: TaiKhoan, db: AsyncSession) -> BenhNhan:
        if user.vai_tro != VaiTroEnum.BENH_NHAN.value:
            raise ForbiddenException("Chỉ bệnh nhân được truy cập hồ sơ cá nhân")

        stmt = select(BenhNhan).where(BenhNhan.nguoi_dung_id == user.nguoi_dung_id)
        bn = (await db.execute(stmt)).scalar_one_or_none()
        if bn:
            return bn

        nd = (await db.execute(select(NguoiDung).where(NguoiDung.id == user.nguoi_dung_id))).scalar_one_or_none()
        if not nd:
            raise NotFoundException("Không tìm thấy hồ sơ bệnh nhân liên kết với tài khoản này!")

        bn = BenhNhan(
            nguoi_dung_id=nd.id,
            ma_dinh_danh_y_te=f"BN-{nd.id:06d}",
            diem_tin_nhiem=100,
            so_lan_no_show=0,
            is_blocked_booking=False,
        )
        try:
            async with db.begin_nested():
                db.add(bn)
                await db.flush()
            await db.commit()
            await db.refresh(bn)
            return bn
        except IntegrityError:
            bn = (await db.execute(stmt)).scalar_one_or_none()
            if bn:
                return bn
            raise NotFoundException("Không tìm thấy hồ sơ bệnh nhân liên kết với tài khoản này!")

    async def get_patient_profile(self, user: TaiKhoan, db: AsyncSession) -> PatientProfileResponse:
        bn = await self._get_current_benh_nhan(user, db)
        nd = (await db.execute(select(NguoiDung).where(NguoiDung.id == user.nguoi_dung_id))).scalar_one_or_none()

        return PatientProfileResponse(
            id=bn.id,
            ma_dinh_danh_y_te=bn.ma_dinh_danh_y_te,
            ho_ten=nd.ho_ten if nd else "Bệnh nhân",
            so_dien_thoai=nd.so_dien_thoai if nd else None,
            email=user.email,
            ngay_sinh=nd.ngay_sinh if nd else None,
            gioi_tinh=nd.gioi_tinh if nd else None,
            dia_chi=nd.dia_chi if nd else None,
            cccd_so=nd.cccd_so if nd else None,
            nhom_mau=bn.nhom_mau,
            tien_su_benh=bn.tien_su_benh,
            di_ung_thuoc=bn.di_ung_thuoc,
            diem_tin_nhiem=bn.diem_tin_nhiem,
            so_lan_no_show=bn.so_lan_no_show,
            is_blocked_booking=bn.is_blocked_booking,
        )

    @staticmethod
    def _clean_optional(value):
        if value is None:
            return None
        if isinstance(value, str):
            stripped = value.strip()
            return stripped if stripped else None
        return value

    async def update_patient_profile(
        self,
        payload: PatientProfileUpdateRequest,
        user: TaiKhoan,
        db: AsyncSession,
    ) -> PatientProfileResponse:
        bn = await self._get_current_benh_nhan(user, db)
        nd = (await db.execute(select(NguoiDung).where(NguoiDung.id == user.nguoi_dung_id))).scalar_one_or_none()
        fields_set = payload.model_fields_set

        if nd:
            if "ho_ten" in fields_set and payload.ho_ten and payload.ho_ten.strip():
                nd.ho_ten = payload.ho_ten.strip()
            if "ngay_sinh" in fields_set:
                nd.ngay_sinh = self._clean_optional(payload.ngay_sinh)
            if "gioi_tinh" in fields_set:
                nd.gioi_tinh = self._clean_optional(payload.gioi_tinh)
            if "dia_chi" in fields_set:
                nd.dia_chi = self._clean_optional(payload.dia_chi)
            if "cccd_so" in fields_set:
                clean_cccd = self._clean_optional(payload.cccd_so)
                if clean_cccd is not None:
                    dup_stmt = select(NguoiDung.id).where(
                        NguoiDung.cccd_so == clean_cccd,
                        NguoiDung.id != nd.id,
                    )
                    if (await db.execute(dup_stmt)).first():
                        raise ConflictException("Số CCCD đã được đăng ký cho một hồ sơ bệnh nhân khác!")
                nd.cccd_so = clean_cccd

        if "nhom_mau" in fields_set:
            bn.nhom_mau = self._clean_optional(payload.nhom_mau)
        if "tien_su_benh" in fields_set:
            bn.tien_su_benh = self._clean_optional(payload.tien_su_benh)
        if "di_ung_thuoc" in fields_set:
            bn.di_ung_thuoc = self._clean_optional(payload.di_ung_thuoc)

        try:
            await db.commit()
        except IntegrityError:
            await db.rollback()
            raise ConflictException("Thông tin CCCD hoặc hồ sơ bị trùng với bản ghi khác!")
        await db.refresh(bn)
        return await self.get_patient_profile(user, db)

    async def get_family_members(self, user: TaiKhoan, db: AsyncSession) -> List[FamilyMemberResponse]:
        bn = await self._get_current_benh_nhan(user, db)
        stmt = (
            select(HoSoNguoiThan)
            .where(HoSoNguoiThan.benh_nhan_chinh_id == bn.id)
            .order_by(desc(HoSoNguoiThan.created_at))
        )
        members = (await db.execute(stmt)).scalars().all()
        return [FamilyMemberResponse.model_validate(m) for m in members]

    async def create_family_member(
        self,
        payload: FamilyMemberCreateRequest,
        user: TaiKhoan,
        db: AsyncSession,
    ) -> FamilyMemberResponse:
        bn = await self._get_current_benh_nhan(user, db)
        member = HoSoNguoiThan(
            benh_nhan_chinh_id=bn.id,
            ho_ten=payload.ho_ten,
            quan_he=payload.quan_he,
            ngay_sinh=payload.ngay_sinh,
            gioi_tinh=payload.gioi_tinh,
            so_dien_thoai=payload.so_dien_thoai,
            cccd_so=payload.cccd_so,
            tien_su_benh=payload.tien_su_benh,
            di_ung_thuoc=payload.di_ung_thuoc,
            nhom_mau=payload.nhom_mau,
            ghi_chu=payload.ghi_chu,
        )
        db.add(member)
        await db.commit()
        await db.refresh(member)
        return FamilyMemberResponse.model_validate(member)

    async def update_family_member(
        self,
        member_id: int,
        payload: FamilyMemberUpdateRequest,
        user: TaiKhoan,
        db: AsyncSession,
    ) -> FamilyMemberResponse:
        bn = await self._get_current_benh_nhan(user, db)
        stmt = select(HoSoNguoiThan).where(
            HoSoNguoiThan.id == member_id,
            HoSoNguoiThan.benh_nhan_chinh_id == bn.id,
        )
        member = (await db.execute(stmt)).scalar_one_or_none()
        if not member:
            raise NotFoundException("Không tìm thấy hồ sơ người thân hoặc bạn không có quyền sửa!")

        for field, value in payload.model_dump(exclude_unset=True).items():
            setattr(member, field, value)

        await db.commit()
        await db.refresh(member)
        return FamilyMemberResponse.model_validate(member)

    async def delete_family_member(
        self,
        member_id: int,
        user: TaiKhoan,
        db: AsyncSession,
    ) -> dict:
        bn = await self._get_current_benh_nhan(user, db)
        stmt = select(HoSoNguoiThan).where(
            HoSoNguoiThan.id == member_id,
            HoSoNguoiThan.benh_nhan_chinh_id == bn.id,
        )
        member = (await db.execute(stmt)).scalar_one_or_none()
        if not member:
            raise NotFoundException("Không tìm thấy hồ sơ người thân cần xóa!")

        await db.delete(member)
        await db.commit()
        return {"deleted": True, "member_id": member_id}

    async def get_patient_medical_records(
        self,
        user: TaiKhoan,
        db: AsyncSession,
    ) -> List[PatientMedicalRecordSummaryResponse]:
        bn = await self._get_current_benh_nhan(user, db)
        stmt = (
            select(LuotKham)
            .where(LuotKham.benh_nhan_id == bn.id)
            .options(
                selectinload(LuotKham.bac_si).selectinload(BacSi.nguoi_dung),
                selectinload(LuotKham.bac_si).selectinload(BacSi.chuyen_khoa),
                selectinload(LuotKham.danh_sach_chan_doan),
                selectinload(LuotKham.danh_sach_chi_dinh).selectinload(ChiDinh.dich_vu),
                selectinload(LuotKham.danh_sach_chi_dinh).selectinload(ChiDinh.ket_qua),
                selectinload(LuotKham.danh_sach_chi_dinh).selectinload(ChiDinh.phieu_ket_qua),
                selectinload(LuotKham.danh_sach_don_thuoc).selectinload(DonThuoc.danh_sach_chi_tiet),
            )
            .order_by(desc(LuotKham.thoi_gian_bat_dau))
        )
        encounters = (await db.execute(stmt)).scalars().all()
        feedback_map = {}
        if encounters:
            stmt_fb = select(DanhGiaDichVu).where(
                DanhGiaDichVu.luot_kham_id.in_([enc.id for enc in encounters])
            )
            feedbacks = (await db.execute(stmt_fb)).scalars().all()
            feedback_map = {
                fb.luot_kham_id: ServiceFeedbackResponse.model_validate(fb)
                for fb in feedbacks
                if getattr(fb, "luot_kham_id", None) is not None
            }

        results = []
        for enc in encounters:
            bs = enc.bac_si
            bs_name = bs.nguoi_dung.ho_ten if bs and bs.nguoi_dung else "Bác sĩ phụ trách"
            dept_name = bs.chuyen_khoa.ten_chuyen_khoa if bs and bs.chuyen_khoa else "Đa khoa"
            
            main_diag = "Chưa có chẩn đoán"
            icd_code = "N/A"
            for d in enc.danh_sach_chan_doan or []:
                if d.loai_chan_doan == "chinh":
                    main_diag = d.ten_benh_chan_doan
                    icd_code = d.ma_icd10
                    break
            if main_diag == "Chưa có chẩn đoán" and enc.danh_sach_chan_doan:
                main_diag = enc.danh_sach_chan_doan[0].ten_benh_chan_doan
                icd_code = enc.danh_sach_chan_doan[0].ma_icd10

            published = bool(enc.is_locked)
            if not published:
                main_diag = "Bác sĩ đang khám, kết quả sẽ hiển thị khi hoàn tất hồ sơ"
                icd_code = "N/A"
            prescriptions = (enc.danh_sach_don_thuoc or []) if published else []
            active_rx = [rx for rx in prescriptions if rx.trang_thai not in ("DRAFT", "VALIDATED", "SUPERSEDED")]
            has_rx = len(active_rx) > 0
            rx_items_count = len(active_rx[0].danh_sach_chi_tiet) if has_rx else 0

            results.append(PatientMedicalRecordSummaryResponse(
                luot_kham_id=enc.id,
                ngay_kham=enc.thoi_gian_bat_dau.date() if enc.thoi_gian_bat_dau else (enc.created_at.date() if enc.created_at else None),
                thoi_gian_bat_dau=enc.thoi_gian_bat_dau,
                thoi_gian_ket_thuc=enc.thoi_gian_ket_thuc,
                ly_do_vao_kham=enc.ly_do_vao_kham if published else None,
                trieu_chung=enc.trieu_chung if published else None,
                benh_su=enc.benh_su if published else None,
                ket_luan_dieu_tri=enc.ket_luan_dieu_tri if published else None,
                bac_si_id=bs.id if bs else None,
                bac_si_ho_ten=bs_name,
                bac_si_hoc_vi=bs.hoc_vi if bs else None,
                chuyen_khoa_id=bs.chuyen_khoa_id if bs else None,
                chuyen_khoa=dept_name,
                phong_kham="Phòng khám chuyên khoa",
                chan_doan_chinh=main_diag,
                ma_icd10=icd_code,
                sinh_hieu=PatientVitalSignsResponse() if not published else PatientVitalSignsResponse(
                    mach_lan_phut=enc.mach_lan_phut,
                    nhiet_do_c=float(enc.nhiet_do_c) if enc.nhiet_do_c is not None else None,
                    huyet_ap_tam_thu=enc.huyet_ap_tam_thu,
                    huyet_ap_tam_truong=enc.huyet_ap_tam_truong,
                    nhip_tho_lan_phut=enc.nhip_tho_lan_phut,
                    can_nang_kg=float(enc.can_nang_kg) if enc.can_nang_kg is not None else None,
                    chieu_cao_cm=float(enc.chieu_cao_cm) if enc.chieu_cao_cm is not None else None,
                    spo2=float(enc.spo2) if enc.spo2 is not None else None,
                    bmi=float(enc.bmi) if enc.bmi is not None else None,
                ),
                danh_sach_chan_doan=[
                    PatientDiagnosisResponse(
                        ma_icd10=diagnosis.ma_icd10,
                        ten_benh_chan_doan=diagnosis.ten_benh_chan_doan,
                        loai_chan_doan=diagnosis.loai_chan_doan,
                        ghi_chu_chuyen_mon=diagnosis.ghi_chu_chuyen_mon,
                    )
                    for diagnosis in (enc.danh_sach_chan_doan or [] if published else [])
                ],
                loi_dan_bac_si=enc.loi_dan_bac_si if published else None,
                ngay_hen_tai_kham=enc.ngay_hen_tai_kham if published else None,
                chi_dinh_cls=[{
                    "id": order.id,
                    "ten_dich_vu": order.dich_vu.ten_dich_vu if order.dich_vu else "Dịch vụ",
                    "trang_thai": order.trang_thai,
                    "ngay_tra": order.thoi_gian_tra_ket_qua.isoformat() if order.thoi_gian_tra_ket_qua else None,
                    "ket_luan": self._clean_conclusion(order.ket_qua_chi_tiet or (order.ket_qua.ket_qua_chi_tiet if order.ket_qua else None)),
                    "chi_so": order.tri_so_chi_tiet or (order.ket_qua.tri_so_chi_tiet if order.ket_qua else {}) or {},
                    "tep_dinh_kem": list(dict.fromkeys(list(order.file_dinh_kem_urls or []) + ([order.tep_dinh_kem_url] if order.tep_dinh_kem_url else []) + (order.phieu_ket_qua.tep_dinh_kem_urls if getattr(order, "phieu_ket_qua", None) and order.phieu_ket_qua.tep_dinh_kem_urls else []))),
                } for order in enc.danh_sach_chi_dinh or [] if order.trang_thai in ("da_co_ket_qua", "da_duyet", "DA_DUYET")],
                don_thuoc_chi_tiet=[{
                    "ma_don": rx.ma_don_thuoc or rx.ma_don_quoc_gia or str(rx.id),
                    "loi_dan": rx.loi_dan_uong_thuoc,
                    "thuoc": [{
                        "ten": item.ten_thuoc, "ham_luong": item.ham_luong,
                        "so_luong": item.so_luong, "don_vi": item.don_vi_tinh,
                        "sang": item.lieu_sang, "trua": item.lieu_trua,
                        "chieu": item.lieu_chieu, "toi": item.lieu_toi,
                        "cach_dung": item.cach_dung, "so_ngay": item.so_ngay_dung,
                    } for item in rx.danh_sach_chi_tiet],
                } for rx in active_rx],
                tong_so_chi_dinh_cls=len(enc.danh_sach_chi_dinh or []),
                co_don_thuoc=has_rx,
                so_loai_thuoc=rx_items_count,
                trang_thai_luot_kham="DA_KHOA_HO_SO" if enc.is_locked else "DANG_KHAM",
                danh_gia=feedback_map.get(enc.id),
            ))

        return results

    async def get_patient_prescriptions(
        self, user: TaiKhoan, db: AsyncSession, page: int = 1, page_size: int = 20
    ) -> tuple[List[PatientPrescriptionResponse], int]:
        bn = await self._get_current_benh_nhan(user, db)
        filters = (
            LuotKham.benh_nhan_id == bn.id,
            DonThuoc.trang_thai.notin_(("DRAFT", "VALIDATED", "SUPERSEDED")),
            LuotKham.is_locked.is_(True),
        )
        count_stmt = select(func.count()).select_from(DonThuoc).join(LuotKham, DonThuoc.luot_kham_id == LuotKham.id).where(*filters)
        total = (await db.execute(count_stmt)).scalar_one()
        stmt = (
            select(DonThuoc)
            .join(LuotKham, DonThuoc.luot_kham_id == LuotKham.id)
            .where(*filters)
            .options(
                selectinload(DonThuoc.danh_sach_chi_tiet),
                selectinload(DonThuoc.bac_si_ke_don).selectinload(BacSi.nguoi_dung),
                selectinload(DonThuoc.luot_kham).selectinload(LuotKham.danh_sach_chan_doan),
            )
            .order_by(desc(DonThuoc.ngay_ke_don), desc(DonThuoc.id))
            .offset((page - 1) * page_size).limit(page_size)
        )
        prescriptions = (await db.execute(stmt)).scalars().all()
        results = []
        for rx in prescriptions:
            diagnoses = rx.luot_kham.danh_sach_chan_doan or []
            primary = next((d for d in diagnoses if d.loai_chan_doan.lower() == "chinh"), None)
            primary = primary or (diagnoses[0] if diagnoses else None)
            doctor = rx.bac_si_ke_don
            results.append(PatientPrescriptionResponse(
                id=rx.id,
                luot_kham_id=rx.luot_kham_id,
                ma_don_thuoc=rx.ma_don_thuoc or rx.ma_don_quoc_gia or f"DT-{rx.id:06d}",
                ngay_ke_don=rx.ngay_ke_don,
                bac_si_ho_ten=doctor.nguoi_dung.ho_ten if doctor and doctor.nguoi_dung else "Bác sĩ kê đơn",
                chan_doan=primary.ten_benh_chan_doan if primary else "Chưa cập nhật chẩn đoán",
                trang_thai=rx.trang_thai,
                da_ky_so=bool(rx.chu_ky_so and rx.ngay_ky),
                ngay_ky=rx.ngay_ky,
                loi_dan_uong_thuoc=rx.loi_dan_uong_thuoc,
                danh_sach_thuoc=[PatientPrescriptionItemResponse(
                    id=item.id,
                    ten_thuoc=item.ten_thuoc,
                    ham_luong=item.ham_luong,
                    don_vi_tinh=item.don_vi_tinh,
                    so_luong=item.so_luong,
                    lieu_sang=item.lieu_sang or "",
                    lieu_trua=item.lieu_trua or "",
                    lieu_chieu=item.lieu_chieu or "",
                    lieu_toi=item.lieu_toi or "",
                    cach_dung=item.cach_dung,
                    so_ngay_dung=item.so_ngay_dung,
                ) for item in rx.danh_sach_chi_tiet],
            ))
        return results, total

    async def get_patient_lab_results(
        self, user: TaiKhoan, db: AsyncSession, page: int = 1, page_size: int = 20
    ) -> tuple[List[PatientLabResultResponse], int]:
        bn = await self._get_current_benh_nhan(user, db)
        filters = (LuotKham.benh_nhan_id == bn.id, ChiDinh.trang_thai.in_(["da_co_ket_qua", "da_duyet", "DA_DUYET"]))
        count_stmt = select(func.count()).select_from(ChiDinh).join(LuotKham, ChiDinh.luot_kham_id == LuotKham.id).where(*filters)
        total = (await db.execute(count_stmt)).scalar_one()
        stmt = (
            select(ChiDinh)
            .join(LuotKham, ChiDinh.luot_kham_id == LuotKham.id)
            .where(*filters)
            .options(
                selectinload(ChiDinh.dich_vu),
                selectinload(ChiDinh.ket_qua),
                selectinload(ChiDinh.phieu_ket_qua),
            )
            .order_by(desc(ChiDinh.thoi_gian_tra_ket_qua), desc(ChiDinh.id))
            .offset((page - 1) * page_size).limit(page_size)
        )
        orders = (await db.execute(stmt)).scalars().all()
        results = []
        for order in orders:
            detail_data = order.tri_so_chi_tiet or (order.ket_qua.tri_so_chi_tiet if order.ket_qua else {}) or {}
            details = []
            if isinstance(detail_data, dict):
                raw_items = detail_data.get("chi_tiet")
                raw_chi_so = detail_data.get("chi_so")
                if isinstance(raw_items, list):
                    for item in raw_items:
                        if isinstance(item, dict):
                            val_str = f"{item.get('gia_tri', '')} {item.get('don_vi', '')}".strip()
                            details.append(PatientLabResultDetailResponse(
                                ten_chi_so=str(item.get("ten") or item.get("ma") or "Chỉ số"),
                                gia_tri=val_str or str(item.get("gia_tri", "—")),
                                khoang_tham_chieu=str(item.get("khoang_tham_chieu") or "") or None,
                            ))
                elif isinstance(raw_chi_so, dict):
                    for name, value in raw_chi_so.items():
                        if isinstance(value, dict):
                            details.append(PatientLabResultDetailResponse(
                                ten_chi_so=str(name),
                                gia_tri=str(value.get("gia_tri", value.get("value", "—"))),
                                khoang_tham_chieu=value.get("khoang_tham_chieu", value.get("reference")),
                            ))
                        elif value is not None:
                            details.append(PatientLabResultDetailResponse(ten_chi_so=str(name), gia_tri=str(value)))
                else:
                    meta_keys = {"loai", "mo_ta", "ket_luan", "de_nghi", "thiet_bi", "duyet", "ma_mau", "gioi_tinh_ap_dung", "so_bat_thuong", "so_nguy_hiem", "ghi_chu"}
                    for name, value in detail_data.items():
                        if name in meta_keys:
                            continue
                        if isinstance(value, dict):
                            details.append(PatientLabResultDetailResponse(
                                ten_chi_so=str(name),
                                gia_tri=str(value.get("gia_tri", value.get("value", "—"))),
                                khoang_tham_chieu=value.get("khoang_tham_chieu", value.get("reference")),
                            ))
                        elif value is not None:
                            details.append(PatientLabResultDetailResponse(ten_chi_so=str(name), gia_tri=str(value)))

            urls = list(order.file_dinh_kem_urls or [])
            if order.tep_dinh_kem_url:
                urls.append(order.tep_dinh_kem_url)
            if order.ket_qua:
                urls.extend(order.ket_qua.file_dinh_kem_urls or [])
            if order.phieu_ket_qua:
                urls.extend(order.phieu_ket_qua.tep_dinh_kem_urls or [])
            unique_urls = list(dict.fromkeys(str(url) for url in urls if url))
            attachments = [PatientLabAttachmentResponse(
                url=url,
                ten_tep=url.split("?")[0].rstrip("/").split("/")[-1] or f"ket-qua-{order.id}",
                loai_tep="HINH_ANH" if url.lower().split("?")[0].endswith((".jpg", ".jpeg", ".png", ".webp", ".dicom", ".dcm")) else "TAI_LIEU",
            ) for url in unique_urls]
            service = order.dich_vu
            service_code = service.ma_dich_vu if service else f"CLS-{order.id:06d}"
            service_name = service.ten_dich_vu if service else "Kết quả cận lâm sàng"
            result_text = order.ket_qua_chi_tiet or (order.ket_qua.ket_qua_chi_tiet if order.ket_qua else None)
            result_time = order.thoi_gian_tra_ket_qua or (order.ket_qua.thoi_gian_duyet if order.ket_qua else None) or order.created_at
            clean_conclusion = self._clean_conclusion(
                result_text,
                "Đã có kết quả xét nghiệm" if self._lab_result_type(order) == "XET_NGHIEM" else "Đã có kết quả",
            )
            results.append(PatientLabResultResponse(
                id=order.id,
                luot_kham_id=order.luot_kham_id,
                ma_dich_vu=service_code,
                ten_dich_vu=service_name,
                ngay_tra_ket_qua=result_time,
                loai_ket_qua=self._lab_result_type(order),
                trang_thai=order.trang_thai,
                ket_luan=clean_conclusion,
                phan_loai=order.ket_qua_phan_loai or "BINH_THUONG",
                chi_tiet=details,
                tep_dinh_kem=attachments,
            ))
        return results, total

    async def create_service_feedback(
        self,
        payload: ServiceFeedbackCreateRequest,
        user: TaiKhoan,
        db: AsyncSession,
    ) -> ServiceFeedbackResponse:
        bn = await self._get_current_benh_nhan(user, db)
        stmt_enc = select(LuotKham).where(
            LuotKham.id == payload.luot_kham_id,
            LuotKham.benh_nhan_id == bn.id,
        )
        enc = (await db.execute(stmt_enc)).scalar_one_or_none()
        if not enc:
            raise NotFoundException("Không tìm thấy lượt khám tương ứng của bạn để đánh giá!")

        stmt_dup = select(DanhGiaDichVu).where(DanhGiaDichVu.luot_kham_id == payload.luot_kham_id)
        existing = (await db.execute(stmt_dup)).scalar_one_or_none()
        if existing:
            raise BadRequestException("Lượt khám này đã được bạn gửi đánh giá trước đó!")

        feedback = DanhGiaDichVu(
            luot_kham_id=payload.luot_kham_id,
            benh_nhan_id=bn.id,
            bac_si_id=enc.bac_si_id,
            so_sao_bac_si=payload.so_sao_bac_si,
            so_sao_phong_kham=payload.so_sao_phong_kham,
            tieu_chi_hai_long=payload.tieu_chi_hai_long or {},
            nhan_xet=payload.nhan_xet,
            an_danh=payload.an_danh,
        )
        db.add(feedback)
        await db.commit()
        await db.refresh(feedback)
        return ServiceFeedbackResponse.model_validate(feedback)

    async def find_lost_patient_code(
        self,
        user: TaiKhoan,
        keyword: str,
        db: AsyncSession,
    ) -> list[dict]:
        clean_keyword = keyword.strip()
        if not clean_keyword:
            return []
        stmt = (
            select(BenhNhan, NguoiDung)
            .join(NguoiDung, BenhNhan.nguoi_dung_id == NguoiDung.id)
            .where(
                BenhNhan.nguoi_dung_id == user.nguoi_dung_id,
                or_(
                    NguoiDung.so_dien_thoai == clean_keyword,
                    NguoiDung.cccd_so == clean_keyword,
                    func.lower(NguoiDung.ho_ten) == clean_keyword.lower(),
                ),
            )
        )
        row = (await db.execute(stmt)).one_or_none()
        if not row:
            return []
        return [{"ma_ho_so": row[0].ma_dinh_danh_y_te, "ho_ten": row[1].ho_ten}]

    async def get_my_invoices(
        self,
        user: TaiKhoan,
        db: AsyncSession,
    ) -> list[dict]:
        patient = await self._get_current_benh_nhan(user, db)
        stmt = (
            select(HoaDon)
            .options(selectinload(HoaDon.chi_tiet_hoa_don), selectinload(HoaDon.thu_ngan))
            .where(HoaDon.benh_nhan_id == patient.id, HoaDon.trang_thai != "da_gop")
            .order_by(HoaDon.created_at.desc())
        )
        invoices = (await db.execute(stmt)).scalars().all()
        refunded = await _refunded_amounts([item.id for item in invoices], db)
        return [_patient_invoice_view(item, refunded.get(item.id, 0.0)) for item in invoices]

PAID_INVOICE_STATUSES = ("da_thu", "hoan_tien_mot_phan", "da_hoan_tien")


async def _refunded_amounts(invoice_ids: list[int], db: AsyncSession) -> dict[int, float]:
    if not invoice_ids:
        return {}
    stmt = (
        select(PhieuThuChi.hoa_don_id, func.coalesce(func.sum(PhieuThuChi.so_tien), 0))
        .where(PhieuThuChi.hoa_don_id.in_(invoice_ids), PhieuThuChi.loai_phieu == "CHI")
        .group_by(PhieuThuChi.hoa_don_id)
    )
    return {invoice_id: float(total or 0) for invoice_id, total in (await db.execute(stmt)).all()}


def _patient_invoice_view(item: HoaDon, refunded: float) -> dict:
    is_paid = item.trang_thai in PAID_INVOICE_STATUSES
    return {
        "id": item.id,
        "ma_hoa_don": item.ma_hoa_don,
        "luot_kham_id": item.luot_kham_id,
        "tong_tien": float(item.tong_tien or 0),
        "mien_giam": float(item.mien_giam or 0),
        "so_tien_phai_thu": float(item.so_tien_phai_thu or 0),
        "thuc_thu": float(item.thuc_thu or 0) if is_paid else 0.0,
        "so_tien_da_hoan": refunded,
        "trang_thai": item.trang_thai,
        "ngay_thanh_toan": item.ngay_thanh_toan.isoformat() if item.ngay_thanh_toan else None,
        "so_hoa_don_in": item.so_hoa_don_in if is_paid else None,
        "phuong_thuc_thanh_toan": item.phuong_thuc_thanh_toan if is_paid else None,
        "nguoi_thu": item.thu_ngan.ho_ten if is_paid and item.thu_ngan else None,
        "chi_tiet": [
            {
                "id": line.id,
                "loai_muc": line.loai_muc,
                "ten_khoan_thu": line.ten_khoan_thu,
                "so_luong": int(line.so_luong or 1),
                "don_gia": float(line.don_gia or 0),
                "thanh_tien": float(line.thanh_tien or 0),
                "ghi_chu": line.ghi_chu,
            }
            for line in (item.chi_tiet_hoa_don or [])
        ],
    }


patient_service = PatientService()
