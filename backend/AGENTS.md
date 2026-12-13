# Backend: quy tắc và thứ ép chúng

Mỗi quy tắc dưới đây đã có kiểm tra tự động. Vi phạm sẽ làm CI đỏ, thông báo lỗi chỉ ra cách làm đúng.
Khi bị sửa cùng một lỗi lần thứ hai, thêm kiểm tra vào `tests/test_architecture_guardrails.py` rồi ghi một dòng ở đây.
Bỏ dòng khi lỗi đó không còn xảy ra được.

| Quy tắc | Thứ ép |
|---|---|
| Giờ phòng khám (UTC+7) chỉ định nghĩa ở `app/core/clinic_time.py`; dùng `clinic_now()`, `clinic_today()`, `clinic_tz()`, `clinic_day_range()`, `utc_now()` | `test_clinic_timezone_has_one_owner` |
| Không thêm `datetime.now()`, `date.today()`, `datetime.utcnow()` không múi giờ | `test_backend_should_not_increase_naive_now_calls` (trần 25) |
| Endpoint mới phải kiểm tra vai trò, không chỉ `Depends(get_current_user)` | `test_routes_should_not_add_login_only_auth` (trần theo từng file router) |
| Router không truy vấn DB trực tiếp, đi qua Service | `test_routers_should_not_introduce_new_direct_db_queries` |
| Không tăng số hàm dài ≥100 dòng hoặc lồng ≥5 tầng | `test_backend_should_not_increase_deep_or_oversized_functions` |
| Không thêm comment, không ghi chú lịch sử trong code | `test_backend_should_not_increase_comments_or_historical_notes` |
| Không hardcode STK mẫu `0901234567` ở file mới | `test_backend_should_not_spread_placeholder_bank_account` |
| Chuỗi migration Alembic liền mạch, một head | `tests/test_alembic_migrations.py::test_alembic_migration_chain_integrity` |

Ngoại lệ cho một trần: nâng con số trong `tests/test_architecture_guardrails.py` ngay trong PR đó, ghi lý do trong mô tả PR và cần người review duyệt.
