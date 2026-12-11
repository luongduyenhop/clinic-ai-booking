from app.services.billing.cashier_service import _append_note


def test_append_note_deduplicates_repeated_segments():
    initial = "Tự động khởi tạo khi hoàn tất lượt khám"
    assert _append_note(initial, initial) == initial
    combined = _append_note(initial, "Khách thanh toán tiền mặt")
    assert combined == f"{initial} | Khách thanh toán tiền mặt"
    assert _append_note(combined, "Khách thanh toán tiền mặt") == combined
    assert _append_note(initial, "   ") == initial
