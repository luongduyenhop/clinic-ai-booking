from datetime import date, datetime, timedelta, timezone
from types import SimpleNamespace

from app.services.admin.admin_analytics_service import VN_TZ, _vn_date_bounds
from app.services.admin.admin_audit_service import _format_vn_audit_time, parse_date_param
from app.services.admin.bff.admin_projection_service import _resolve_effective_license_status
from app.services.billing.cashier_service import _append_note


def test_append_note_deduplicates_repeated_segments():
    initial = "Tự động khởi tạo khi hoàn tất lượt khám"
    assert _append_note(initial, initial) == initial
    combined = _append_note(initial, "Khách thanh toán tiền mặt")
    assert combined == f"{initial} | Khách thanh toán tiền mặt"
    assert _append_note(combined, "Khách thanh toán tiền mặt") == combined
    assert _append_note(initial, "   ") == initial


def test_audit_time_formats_in_vietnam_gmt7():
    utc_ts = datetime(2026, 12, 10, 8, 58, 21, tzinfo=timezone.utc)
    formatted, iso_str = _format_vn_audit_time(utc_ts)
    assert formatted == "2026-12-10 15:58:21"
    assert "+07:00" in iso_str

    parsed_start = parse_date_param("2026-12-10", is_end_of_day=False)
    assert parsed_start == datetime(2026, 12, 9, 17, 0, 0, tzinfo=timezone.utc)


def test_vn_date_bounds_cover_full_vietnam_day():
    start_utc, end_utc = _vn_date_bounds(date(2026, 12, 10), date(2026, 12, 10))
    assert start_utc == datetime(2026, 12, 9, 17, 0, 0, tzinfo=timezone.utc)
    assert end_utc == datetime(2026, 12, 10, 17, 0, 0, tzinfo=timezone.utc)


def test_resolve_effective_license_status_detects_expired_and_expiring():
    today_vn = datetime.now(VN_TZ).date()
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
