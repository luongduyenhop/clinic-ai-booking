from datetime import date, datetime
from typing import Annotated, Optional
from pydantic import AfterValidator, BaseModel, Field

from app.core.clinic_time import clinic_today


def _birth_year_not_in_future(value: int) -> int:
    if value > clinic_today().year:
        raise ValueError("Năm sinh không được lớn hơn năm hiện tại")
    return value


BirthYear = Annotated[int, Field(ge=1900), AfterValidator(_birth_year_not_in_future)]


class ReceptionPatientCreateRequest(BaseModel):
    ho_ten: str = Field(..., min_length=2, max_length=150)
    so_dien_thoai: str = Field(..., pattern=r"^[0-9]{10}$")
    ngay_sinh: Optional[date] = None
    nam_sinh: Optional[BirthYear] = None
    gioi_tinh: Optional[str] = "Khác"
    dia_chi: Optional[str] = Field(None, max_length=255)
    tien_su_benh: Optional[str] = None
    di_ung_thuoc: Optional[str] = None
    cccd_so: Optional[str] = Field(None, max_length=20)
    nhom_mau: Optional[str] = Field("O+", max_length=10)


class ReceptionPatientUpdateRequest(BaseModel):
    ho_ten: Optional[str] = Field(None, min_length=2, max_length=150)
    so_dien_thoai: Optional[str] = Field(None, pattern=r"^[0-9]{10}$")
    ngay_sinh: Optional[date] = None
    nam_sinh: Optional[BirthYear] = None
    gioi_tinh: Optional[str] = None
    dia_chi: Optional[str] = Field(None, max_length=255)
    tien_su_benh: Optional[str] = None
    di_ung_thuoc: Optional[str] = None
    cccd_so: Optional[str] = Field(None, max_length=20)
    nhom_mau: Optional[str] = Field(None, max_length=10)


class ReceptionPatientSearchItem(BaseModel):
    id: int
    nguoi_dung_id: int
    ma_dinh_danh_y_te: str
    ho_ten: str
    so_dien_thoai: Optional[str] = None
    ngay_sinh: Optional[date] = None
    gioi_tinh: Optional[str] = None
    dia_chi: Optional[str] = None
    di_ung_thuoc: Optional[str] = None
    tien_su_benh: Optional[str] = None
    cccd_so: Optional[str] = None


class ReceptionPatientResponse(BaseModel):
    id: int
    nguoi_dung_id: int
    ma_dinh_danh_y_te: str
    ho_ten: str
    so_dien_thoai: Optional[str] = None
    email: Optional[str] = None
    cccd_so: Optional[str] = None
    ngay_sinh: Optional[date] = None
    gioi_tinh: Optional[str] = None
    dia_chi: Optional[str] = None
    nhom_mau: Optional[str] = None
    tien_su_benh: Optional[str] = None
    di_ung_thuoc: Optional[str] = None
    diem_tin_nhiem: int = 100
    so_lan_no_show: int = 0
    is_blocked_booking: bool = False


class CccdQrParseRequest(BaseModel):
    qr_string: str = Field(..., min_length=5)


class CccdQrParsedResponse(BaseModel):
    cccd_number: str
    cmnd_number: Optional[str] = None
    full_name: str
    date_of_birth: Optional[date] = None
    gender: str
    address: str
    issue_date: Optional[date] = None


class EncounterCreateRequest(BaseModel):
    patient_id: int
    doctor_id: int
    clinic_room_number: str = Field(..., min_length=1, max_length=20)
    chief_complaint: str = Field(..., min_length=2)
    appointment_id: Optional[int] = None


class EncounterResponse(BaseModel):
    id: int
    encounter_code: str
    patient_id: int
    doctor_id: int
    appointment_id: Optional[int] = None
    queue_number: int
    clinic_room_number: str
    status: str
    chief_complaint: str
    created_at: datetime
