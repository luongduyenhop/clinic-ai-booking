# Hướng dẫn đọc và mở rộng mã nguồn Clinic-AI (dành cho sinh viên)

> **Tài liệu lịch sử.** Nội dung dưới đây có thể mô tả tính năng đã gỡ, đã đổi hoặc chưa làm. Trạng thái hiện tại của hệ thống: `docs/demo/TRANG_THAI_TINH_NANG.md`; kịch bản demo: `docs/demo/KICH_BAN_DEMO.md`.

Tài liệu này giúp bạn đọc hiểu code nhanh và sửa đổi an toàn. Phần đầu áp dụng cho toàn bộ dự án; phần sau lấy **module Thu ngân** làm ví dụ đầy đủ. Các module khác sẽ được bổ sung theo cùng khuôn mẫu khi được làm sạch.

## 1. Đọc code theo thứ tự nào?

Mỗi tính năng đi qua cùng một đường, nên hãy đọc theo đúng thứ tự request chạy:

```mermaid
flowchart LR
    P["Trang React<br/>fe/src/pages"] --> H["Hook xử lý logic<br/>fe/src/hooks"]
    H --> FS["Gọi API<br/>fe/src/services"]
    FS -->|HTTP + JWT| R["Router FastAPI<br/>backend/app/routers"]
    R --> S["Service nghiệp vụ<br/>backend/app/services"]
    S --> M["Model SQLAlchemy<br/>backend/app/models"]
```

1. **Router** chỉ làm 3 việc: kiểm tra quyền (`require_roles`), nhận DTO đầu vào (`schemas`), gọi service rồi bọc kết quả bằng `ResponseEnvelope`. Router **không** truy vấn DB (có test chặn).
2. **Service** chứa toàn bộ logic nghiệp vụ và transaction. Hàm công khai (không có dấu `_` ở đầu) là "cửa vào"; hàm `_ten_ham` là bước con chỉ dùng trong file.
3. **Schema** (Pydantic) mô tả dữ liệu vào/ra API, đọc nó để biết API trả về trường nào.
4. **Hook FE** (`useXxxPageLogic`) giữ state của màn hình và gọi API; **component** chỉ hiển thị.
5. **Helper FE** (`fe/src/utils/helpers`) là hàm thuần: nhận dữ liệu, trả dữ liệu, không gọi API, không dùng state. Đây là chỗ dễ đọc và dễ viết test nhất.

## 2. Quy ước đặt tên

| Loại | Quy ước | Ví dụ |
|---|---|---|
| Bảng, cột, trường nghiệp vụ | Tiếng Việt không dấu, `snake_case` | `hoa_don`, `thuc_thu`, `trang_thai` |
| Hàm, biến kỹ thuật | Tiếng Anh, mô tả hành động | `find_invoice_by_ref`, `sumItemAmounts` |
| Hằng số | `CHU_HOA` | `ACTIVE_INVOICE_STATUSES` |
| Hàm kiểm tra điều kiện | `_ensure_...` (ném lỗi) hoặc `is_.../matches...` (trả bool) | `_ensure_invoice_is_payable` |
| Hàm dựng dữ liệu | `build...`, `to...`, `map...` | `buildPreviewVoucher`, `_to_invoice_line` |

### Từ điển nghiệp vụ hay gặp

| Tên trong code | Ý nghĩa |
|---|---|
| `LuotKham` / `luot_kham` | Lượt khám (encounter) – một lần bệnh nhân đến khám |
| `ma_kcb` | Mã khám chữa bệnh của lượt khám, ví dụ `KCB-000123` |
| `ChiDinh` | Chỉ định cận lâm sàng (xét nghiệm, chẩn đoán hình ảnh) |
| `HoaDon`, `ChiTietHoaDon` | Hóa đơn viện phí và từng dòng khoản thu |
| `cong_kham`, `can_lam_sang` | Hai loại dòng hóa đơn: tiền công khám và tiền CLS |
| `PhieuThuChi` (`THU`/`CHI`) | Phiếu thu tiền / phiếu chi hoàn tiền |
| `GiaoDichThanhToan` | Bản ghi giao dịch thanh toán (tại quầy hoặc qua SePay) |
| `KhoaSoCaTruc` | Biên bản chốt ca của thu ngân |
| `tong_tien`, `mien_giam`, `thuc_thu` | Tổng tiền, số tiền miễn giảm, số tiền thực phải thu |

## 3. Vì sao code gần như không có comment?

Nhóm thống nhất: **code phải tự giải thích bằng tên**, lịch sử thay đổi đã có trong git. Hai bài test "ratchet" sẽ báo lỗi nếu số comment tăng:

- `backend/tests/test_architecture_guardrails.py`: backend tối đa 2 comment, router không truy vấn DB, số hàm dài (≥100 dòng) hoặc lồng sâu (≥5 tầng) không được tăng.
- `fe/tests/architectureGuardrails.test.mjs`: frontend không thêm comment ngoài danh sách cho phép.

Khi bạn thấy muốn viết comment để giải thích một đoạn code, hãy thử:

1. Tách đoạn đó thành hàm có tên nói rõ việc nó làm (`_mark_cls_orders_paid`).
2. Đặt điều kiện phức tạp vào một biến có tên (`is_fully_refunded = ...`).
3. Thay "số ma thuật" bằng hằng số (`AFTERNOON_SHIFT_START_HOUR = 13`).

Kiến thức không thể hiện được bằng code (luồng nghiệp vụ, lý do thiết kế) thì ghi vào tài liệu này.

## 4. Ví dụ đầy đủ: module Thu ngân

### 4.1. Bản đồ file

| Tầng | File | Vai trò |
|---|---|---|
| Router | `backend/app/routers/cashier.py` | Các API `/api/v1/cashier/...` |
| Service chính | `backend/app/services/billing/cashier_service.py` | Lập, thu, hủy hóa đơn; danh sách lượt khám chờ lập hóa đơn |
| Tính tiền | `backend/app/services/billing/billing_calculator.py` | Dựng các dòng công khám + CLS và tính tổng |
| Danh sách | `backend/app/services/billing/cashier_query_service.py` | Lọc hóa đơn theo trạng thái, từ khóa, ngày, ca |
| Chốt ca, hoàn tiền | `backend/app/services/billing/cashier_shift_service.py` | Tổng kết ca, khóa sổ, phiếu chi hoàn tiền |
| Webhook SePay | `backend/app/services/billing/cashier_webhook_service.py` | Nhận báo có chuyển khoản và tự thu hóa đơn |
| Hàm dùng chung | `backend/app/services/billing/cashier_helpers.py` | Sinh mã chứng từ, tìm hóa đơn theo mã, chuẩn hóa phương thức thanh toán |
| Trang FE | `fe/src/pages/admin/CashierManagementPage.jsx` | Màn hình thu ngân |
| Hook FE | `fe/src/hooks/useCashierPageLogic.js` | State màn hình và các thao tác gọi API |
| Hook con FE | `fe/src/hooks/useCashierFilters.js`, `usePatientGroupExpansion.js` | Bộ lọc danh sách; mở/đóng nhóm theo bệnh nhân |
| Helper FE | `fe/src/utils/helpers/cashierVoucherMappers.js` | Chuyển dữ liệu API thành "phiếu" hiển thị trên form |
| Helper FE | `fe/src/utils/helpers/cashierInvoiceHelpers.js` | Tính số tiền phải thu, gom nhóm, lọc theo ngày/ca |

> Lưu ý: `production_cashier_service.py` và các model `*Production` trong `backend/app/models/production_models.py` (tên bảng DB: `invoices`, `invoice_items`, `payment_transactions`, `encounters`) là một luồng thanh toán thử nghiệm riêng (các API `/api/v1/cashier/encounters/{id}/fee-sheet`, `/api/v1/cashier/encounters/{id}/create-invoice`, `/api/v1/cashier/invoices/{id}/generate-vietqr`, `/api/v1/cashier/payments/webhook` và router `billing.py`). `sepay_service.py` hiện chỉ còn được test gọi; luồng SePay đang chạy thật nằm trong `cashier_webhook_service.py`.

### 4.2. Vòng đời của một hóa đơn

```mermaid
stateDiagram-v2
    [*] --> chua_thu: lập hóa đơn (thu ngân) hoặc tự lập khi bác sĩ kết thúc khám
    chua_thu --> da_thu: thu tiền tại quầy / SePay báo có
    chua_thu --> da_huy: thu ngân hủy
    da_thu --> hoan_tien_mot_phan: hoàn một phần
    hoan_tien_mot_phan --> hoan_tien_mot_phan: hoàn thêm
    da_thu --> da_hoan_tien: hoàn đủ
    hoan_tien_mot_phan --> da_hoan_tien: hoàn đủ
```

### 4.3. Lần theo luồng "thu tiền tại quầy"

1. Thu ngân bấm **Xác nhận thu** → `handleSaveVoucher` trong `useCashierPageLogic.js`.
2. Nếu đang xem trước một lượt khám chưa có hóa đơn, hook gọi `createInvoiceFromForm` → `POST /api/v1/cashier/invoices`.
3. Backend: `CashierService.create_invoice_for_encounter`
   - `_load_encounter_for_billing(..., lock=True)` khóa lượt khám (`SELECT ... FOR UPDATE NOWAIT`) để hai thu ngân không lập trùng.
   - `_estimate_new_invoice` → `estimate_encounter` (file `billing_calculator.py`) dựng dòng công khám và các dòng CLS chưa thu.
   - `_validate_discount` kiểm tra miễn giảm, rồi lưu `HoaDon` + các `ChiTietHoaDon`.
4. Hook gọi `POST /api/v1/cashier/invoices/{id}/pay` → `CashierService.pay_invoice`
   - `_ensure_invoice_is_payable` chặn hóa đơn đã hủy / sai trạng thái.
   - `_record_counter_payment` tạo `PhieuThuChi` loại `THU` và `GiaoDichThanhToan`.
   - `_mark_cls_orders_paid` đổi trạng thái các chỉ định CLS có trong hóa đơn sang `da_thanh_toan`.
5. Hook gọi `reloadInvoiceIntoForm` để tải lại danh sách và hiển thị hóa đơn vừa thu.

### 4.4. Muốn thêm một API mới cho thu ngân?

1. Thêm schema vào `backend/app/schemas/cashier.py`.
2. Viết hàm trong service phù hợp (xem bảng 4.1). Hàm dài hơn khoảng 40 dòng thì tách các bước con thành hàm `_ten_buoc`.
3. Thêm route trong `backend/app/routers/cashier.py`; dùng `cashier_role_guard` để giới hạn vai trò.
4. Viết test trong `backend/tests/` (tham khảo `test_cashier_and_invoicing.py`).
5. FE: thêm hàm gọi API vào `fe/src/services/cashierService.js`, dùng trong hook; logic chuyển đổi dữ liệu đặt vào helper thuần để dễ test bằng `node --test`.

## 5. Kiểm tra trước khi tạo Pull Request

Chạy đủ các lệnh trong mục *Lệnh kiểm tra chất lượng trước khi commit* của `README.md` (ruff + pytest cho backend; lint, test, build cho frontend). Bài test guardrail phải xanh. Nếu bạn tách được một hàm dài, hãy hạ con số `MAX_DEEP_OR_OVERSIZED_FUNCTIONS` trong test cho khớp để người sau không làm nó dài lại.
