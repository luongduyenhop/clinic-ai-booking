# Clinic-AI Booking

Hệ thống quản lý phòng khám đa khoa và đặt lịch khám trực tuyến tích hợp gợi ý chuyên khoa bằng AI, phân tách 2 phần rõ ràng:

- `backend/`: API **FastAPI** + **SQLAlchemy Async** + **PostgreSQL**.
- `fe/`: Giao diện **React** + **Vite** + **Ant Design** + **Tailwind CSS**.

## 6 vai trò trong hệ thống

- `BENH_NHAN`: Đặt lịch khám, khai báo triệu chứng (AI Triage), xem đơn thuốc, kết quả cận lâm sàng và hóa đơn.
- `LE_TAN`: Tiếp đón tại quầy, check-in, điều phối hàng đợi khám và lịch làm việc bác sĩ.
- `BAC_SI`: Khám lâm sàng, chỉ định cận lâm sàng (CLS), chẩn đoán ICD-10 và kê đơn ngoại trú.
- `KY_THUAT_VIEN`: Thực hiện xét nghiệm/CĐHA, tải kết quả và tệp đính kèm CLS.
- `THU_NGAN`: Thu tiền mặt/chuyển khoản VietQR-SePay, hoàn tiền, xuất biên lai và chốt ca thu ngân.
- `ADMIN`: Quản trị nhân sự, phân quyền RBAC, danh mục, cấu hình hệ thống và nhật ký kiểm toán.

## Sơ đồ luồng nghiệp vụ chính

```mermaid
flowchart LR
    S1["1. Bệnh nhân đặt lịch hoặc AI Triage"] --> S2["2. Lễ tân Check-in và cấp STT theo phòng"]
    S2 --> S3["3. Bác sĩ khám và KTV thực hiện CLS"]
    S3 --> S4["4. Thu ngân lập hóa đơn và SePay Webhook"]
```

## Luồng đi của 1 Request từ Frontend xuống Database

```mermaid
flowchart TD
    UI["Giao diện React (fe/src/pages, fe/src/components)"] --> FE_SVC["Dịch vụ gọi API (fe/src/services)"]
    FE_SVC -->|"HTTP JSON / JWT Bearer"| RT["FastAPI Routers (backend/app/routers)"]
    RT -->|"DTO đầu vào (backend/app/schemas)"| BE_SVC["Tầng nghiệp vụ (backend/app/services)"]
    BE_SVC --> MOD["ORM Models (backend/app/models)"]
    MOD --> DB["PostgreSQL / Lưu trữ tệp Cloudinary / SePay"]
    BE_SVC -->|"ResponseEnvelope"| RT
```

## Bản đồ thư mục (đọc nhanh trong 2 phút)

Sinh viên mới tham gia nên đọc thêm [Hướng dẫn đọc và mở rộng mã nguồn](docs/HUONG_DAN_DOC_CODE.md): thứ tự đọc code, quy ước đặt tên, từ điển nghiệp vụ và ví dụ lần theo luồng module Thu ngân.

- `backend/app/routers/`: Tiếp nhận HTTP request, kiểm tra quyền RBAC và DTO đầu vào, trả `ResponseEnvelope`.
- `backend/app/services/`: Chứa toàn bộ logic nghiệp vụ và transaction DB, chia theo domain (`auth`, `appointment`, `ai_triage`, `reception`, `clinical`, `subclinical`, `billing`, `patient`, `compliance`, `admin`).
- `backend/app/schemas/`: Các DTO vào/ra bằng Pydantic v2.
- `backend/app/models/`: Khai báo bảng cơ sở dữ liệu SQLAlchemy.
- `backend/app/core/`: Cấu hình (`config.py`), kết nối DB (`database.py`), bảo mật JWT/OTP (`security.py`), chuẩn hóa lỗi (`exceptions.py`) và kiểm tra quyền (`dependencies.py`).
- `backend/app/ml/`: Mô hình NLP gợi ý chuyên khoa.
- `fe/src/`: Chứa `pages/` (màn hình theo vai trò), `components/` (thành phần UI), `hooks/` (state dùng lại), `services/` (gọi API), `redux/` (trạng thái toàn cục), `utils/` (hằng số và hàm chuyển đổi dữ liệu).

## Lệnh kiểm tra chất lượng trước khi commit

### Backend

```powershell
Set-Location backend
.\.venv\Scripts\python.exe -m ruff check .
.\.venv\Scripts\python.exe -m ruff check --select F401 app/routers app/core app/services/admin/bff/admin_sync_service.py app/services/admin/bff/admin_projection_service.py app/services/admin/bff/admin_catalog_sync_service.py app/services/billing/cashier_helpers.py app/services/billing/cashier_query_service.py app/services/billing/cashier_service.py app/services/billing/cashier_shift_service.py app/services/billing/cashier_webhook_service.py tests/test_architecture_guardrails.py tests/test_admin_sync_service.py
$env:DEBUG = "True"
.\.venv\Scripts\python.exe -m pytest tests -q
```

### Frontend

```powershell
Set-Location fe
npm run lint
npm test
npm run build
npm run test:e2e:video
```
