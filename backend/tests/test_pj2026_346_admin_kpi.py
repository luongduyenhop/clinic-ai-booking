from datetime import date, datetime, timedelta, timezone
from types import SimpleNamespace

from app.core.clinic_time import clinic_today
from app.services.admin.admin_analytics_service import _vn_date_bounds
from app.services.admin.bff.admin_projection_service import _resolve_effective_license_status


def test_vn_date_bounds_cover_full_vietnam_day():
    start_utc, end_utc = _vn_date_bounds(date(2026, 12, 10), date(2026, 12, 10))
    assert start_utc == datetime(2026, 12, 9, 17, 0, 0, tzinfo=timezone.utc)
    assert end_utc == datetime(2026, 12, 10, 17, 0, 0, tzinfo=timezone.utc)


def test_resolve_effective_license_status_detects_expired_and_expiring():
    today_vn = clinic_today()
    expired_doc = SimpleNamespace(
        trang_thai_giay_phep="ACTIVE",
        ngay_het_han=today_vn - timedelta(days=5),
    )
    soon_doc = SimpleNamespace(
        trang_thai_giay_phep="ACTIVE",
        ngay_het_han=today_vn + timedelta(days=30),
    )
    revoked_doc = SimpleNamespace(
        trang_thai_giay_phep="REVOKED",
        ngay_het_han=today_vn + timedelta(days=365),
    )
    valid_doc = SimpleNamespace(
        trang_thai_giay_phep="ACTIVE",
        ngay_het_han=today_vn + timedelta(days=365),
    )
    assert _resolve_effective_license_status(expired_doc) == "EXPIRED"
    assert _resolve_effective_license_status(soon_doc) == "EXPIRING_SOON"
    assert _resolve_effective_license_status(revoked_doc) == "REVOKED"
    assert _resolve_effective_license_status(valid_doc) == "ACTIVE"
