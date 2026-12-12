from copy import deepcopy
import re
import unicodedata

from app.core.config import settings
from app.core.exceptions import ForbiddenException
from app.services.admin.bff.bff_admin_service import bff_admin_service


READ_COLLECTIONS = {
    "le_tan": {"patients", "appointments", "registrations", "vouchers", "servicePackageRegistrations"},
    "thu_ngan": {"patients", "appointments", "registrations", "vouchers", "cashierClosings"},
    "bac_si": {"patients", "appointments", "registrations", "paraclinicalTasks", "treatmentCourses"},
    "ky_thuat_vien": {"patients", "registrations", "paraclinicalTasks"},
}
WRITE_COLLECTIONS = {
    "le_tan": {"patients", "appointments", "registrations", "vouchers", "servicePackageRegistrations"},
    "thu_ngan": {"vouchers", "cashierClosings"},
    "bac_si": {"registrations", "paraclinicalTasks", "treatmentCourses"},
    "ky_thuat_vien": {"paraclinicalTasks"},
}
COMMON_KEYS = {"schemaVersion", "formDefaults", "addressShortcuts", "referrers"}
CATALOG_KEYS = {"goTat", "donViTinh", "khoanThu", "phuongPhapTruDau", "diaChi", "khoaPhong", "chuyenKhoa", "danhMucBenh", "thuocVatTu", "dichVu"}
OPTION_KEYS = {"genders", "maritalStatuses", "countries", "bloodTypes", "specialties", "registrationStatuses", "appointmentStatuses", "appointmentConfirmationActions", "paraclinicalStatuses", "paraclinicalModalities", "paymentMethods", "voucherTypes", "serviceOrderCategoryTabs", "prescriptionFsmSteps"}
CLINIC_KEYS = {"tenPhongKham", "maCoSoKCB", "giayPhepHoatDong", "dienThoai", "email", "diaChi"}
PUBLIC_BANK_INFO_KEYS = {"bankBin", "bankName", "accountNumber", "accountName"}
PLACEHOLDER_BANK_ACCOUNTS = {"0901234567"}

SUPPORTED_BANK_BINS = (
    ("546034", ("cake",)),
    ("963388", ("timo",)),
    ("970436", ("vietcombank", "ngoai thuong", "vcb")),
    ("970415", ("vietinbank", "cong thuong", "ctg")),
    ("970418", ("bidv", "dau tu va phat trien")),
    ("970405", ("agribank", "vbard", "nong nghiep")),
    ("970422", ("mbbank", "mb bank", "quan doi", "mb")),
    ("970407", ("techcombank", "ky thuong", "tcb")),
    ("970416", ("acb", "a chau")),
    ("970432", ("vpbank", "viet nam thinh vuong")),
    ("970423", ("tpbank", "tien phong")),
    ("970403", ("sacombank", "sai gon thuong tin", "stb")),
    ("970437", ("hdbank",)),
    ("970441", ("vib", "quoc te")),
    ("970448", ("ocb", "phuong dong")),
    ("970426", ("msb", "hang hai", "maritime")),
    ("970443", ("shb", "sai gon ha noi")),
    ("970431", ("eximbank", "xuat nhap khau", "eib")),
    ("970440", ("seabank", "dong nam a")),
    ("970428", ("namabank", "nam a")),
    ("970449", ("lpbank", "lienvietpostbank", "loc phat")),
    ("970454", ("bvbank", "ban viet", "vietcapital")),
)


def _normalize_bank_text(value):
    text = unicodedata.normalize("NFD", str(value or ""))
    text = "".join(ch for ch in text if unicodedata.category(ch) != "Mn")
    text = text.replace("đ", "d").replace("Đ", "d").lower()
    return re.sub(r"[^a-z0-9]+", " ", text).strip()


def _resolve_bank_bin(bank_name):
    normalized = _normalize_bank_text(bank_name)
    if not normalized:
        return None
    for bank_bin, aliases in SUPPORTED_BANK_BINS:
        for alias in aliases:
            if re.search(rf"(?:^| ){re.escape(alias)}(?: |$)", normalized):
                return bank_bin
    return None


def _sanitize_bank_info(raw_bank_info):
    if not isinstance(raw_bank_info, dict):
        return None
    sanitized = {
        key: value.strip()
        for key, value in raw_bank_info.items()
        if key in PUBLIC_BANK_INFO_KEYS and isinstance(value, str) and value.strip()
    }
    account_number = sanitized.get("accountNumber")
    if not account_number or account_number in PLACEHOLDER_BANK_ACCOUNTS:
        return None
    if not sanitized.get("bankBin") and sanitized.get("bankName"):
        resolved_bin = _resolve_bank_bin(sanitized["bankName"])
        if resolved_bin:
            sanitized["bankBin"] = resolved_bin
    return sanitized


def _env_public_bank_info():
    env_account = (settings.SEPAY_ACCOUNT_NUMBER or "").strip()
    if not env_account or env_account in PLACEHOLDER_BANK_ACCOUNTS:
        return None

    env_bank_info = {"accountNumber": env_account}
    for key, value in (
        ("bankBin", settings.SEPAY_BANK_BIN),
        ("bankName", settings.SEPAY_BANK_NAME),
        ("accountName", settings.SEPAY_ACCOUNT_NAME),
    ):
        cleaned = (value or "").strip()
        if cleaned:
            env_bank_info[key] = cleaned
    if not env_bank_info.get("bankBin") and env_bank_info.get("bankName"):
        resolved_bin = _resolve_bank_bin(env_bank_info["bankName"])
        if resolved_bin:
            env_bank_info["bankBin"] = resolved_bin
    return env_bank_info


class StaffPortalService:
    def _collections(self, role, policy):
        if role == "admin":
            return set().union(*policy.values())
        if role not in policy:
            raise ForbiddenException("Chỉ nhân viên được truy cập dữ liệu nghiệp vụ")
        return policy[role]

    def project(self, data, role):
        allowed = self._collections(role, READ_COLLECTIONS) | COMMON_KEYS
        result = {key: deepcopy(data[key]) for key in allowed if key in data}
        result["catalogs"] = {key: deepcopy(value) for key, value in data.get("catalogs", {}).items() if key in CATALOG_KEYS}
        result["masterOptions"] = {key: deepcopy(value) for key, value in data.get("masterOptions", {}).items() if key in OPTION_KEYS}
        raw_clinic = data.get("clinicSettings") if isinstance(data.get("clinicSettings"), dict) else {}
        clinic_settings = {key: deepcopy(value) for key, value in raw_clinic.items() if key in CLINIC_KEYS}
        public_bank_info = _sanitize_bank_info(raw_clinic.get("bankInfo"))
        if public_bank_info:
            clinic_settings["bankInfo"] = public_bank_info
        result["clinicSettings"] = clinic_settings
        return result

    async def get_bootstrap(self, user, db):
        self._collections(user.vai_tro, READ_COLLECTIONS)
        data = await bff_admin_service.get_bootstrap_data(db)
        result = self.project(data, user.vai_tro)
        if "bankInfo" not in result["clinicSettings"]:
            env_bank_info = _env_public_bank_info()
            if env_bank_info:
                result["clinicSettings"]["bankInfo"] = env_bank_info
        return result

    async def update_collection(self, user, db, collection_key, items, audit_entry=None):
        if collection_key not in self._collections(user.vai_tro, WRITE_COLLECTIONS):
            raise ForbiddenException("Vai trò hiện tại không được sửa phân hệ này")
        audit = {key: (audit_entry or {}).get(key) for key in ("hanhDong", "mucDich")}
        audit.update(nguoiDung=user.email, vaiTro=user.vai_tro, ketQua="THÀNH CÔNG", doiTuong=collection_key)
        data = await bff_admin_service.update_collection(
            db, collection_key, items, audit_entry=audit, user_id=user.id,
        )
        return self.project(data, user.vai_tro)


staff_portal_service = StaffPortalService()
