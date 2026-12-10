from datetime import datetime, timezone

from app.services.admin.admin_audit_service import _format_vn_audit_time, parse_date_param


def test_audit_time_formats_in_vietnam_gmt7():
    utc_ts = datetime(2026, 12, 10, 8, 58, 21, tzinfo=timezone.utc)
    formatted, iso_str = _format_vn_audit_time(utc_ts)
    assert formatted == "2026-12-10 15:58:21"
    assert "+07:00" in iso_str

    parsed_start = parse_date_param("2026-12-10", is_end_of_day=False)
    assert parsed_start == datetime(2026, 12, 9, 17, 0, 0, tzinfo=timezone.utc)
