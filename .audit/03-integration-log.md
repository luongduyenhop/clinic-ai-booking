# 03 — Khớp nối FE ↔ BE: nhật ký sửa lỗi & kịch bản kiểm thử trình duyệt

> **Bước 3**, nhánh `audit/verify-and-fix`. Đối chiếu theo [`02-be-contract.md`](02-be-contract.md).
>
> Có 4 commit ở bước này:
> - `15f83fa`, `5c827c4`, `a13c984`: `fix(fe-integration)`.
> - `a3f4da9`: `fix(be)`, một lỗi BE nhỏ phát hiện trong lúc kiểm thử trình duyệt.

## 0. Kết quả kiểm tra

| Hạng mục | Trước bước 3 | Sau bước 3 |
|---|---|---|
| `npm run build` (Vite) | OK | **OK** |
| `npm test` (node --test) | 107/107 pass | **114/114 pass**: thêm 6 test trong `tests/audit-fe-integration.test.mjs` và 1 test vai trò thu ngân trong `tests/portal-access.test.mjs` |
| `npm run lint` (oxlint) | exit 0, 169 cảnh báo, 0 lỗi | **exit 0, 169 cảnh báo, 0 lỗi**: không phát sinh cảnh báo mới |
| Type-check | Không áp dụng: FE dùng JavaScript (`.js`/`.jsx`), không có TypeScript | — |
| BE: test liên quan (`test_audit_security_fixes.py`, `test_cashier_and_invoicing.py`, `test_patient_invoices_pj2026_301.py`) | — | **39 passed** (có thêm test cho `tat_ca`) |

**Kiểm thử trên trình duyệt thật**
- Môi trường:
  - FE Vite dev ở `localhost:3000`.
  - BE uvicorn ở `localhost:8000` (`ENVIRONMENT=development`, `DEBUG=True`).
  - PostgreSQL 16 local, đã migrate và seed bằng `scripts.seed_one_week_realistic`.
- Đăng nhập bằng tài khoản thu ngân demo trong seed.
- Kết quả từng kịch bản ghi ở mục 4, cột "Đã chạy".

**Quy ước của codebase cần biết:** nhiều file FE có test bắt buộc **không chứa comment** (`designLockFoundation.test.mjs`, `prRegressionGuard.test.mjs`). Vì vậy mọi phần sửa ở FE đều không thêm comment; giải thích được ghi trong tài liệu này.

---

## 1. Danh sách lỗi FE đã sửa

| # | Lỗi (mã ở bước 1/2) | File | Sửa | Commit | Kiểm chứng |
|---|---|---|---|---|---|
| I-01 | **F2**: khóa ca trực gọi `adminService.lockDoctorShiftAdmin`, hàm không tồn tại → TypeError | `components/admin/DoctorScheduleManagementTab.jsx` | Gọi `toggleLockShiftAdmin` → `PUT /admin/shifts/{id}/lock {is_active, ghi_chu_nghi}` (payload khớp `ShiftToggleLockRequest`) | `15f83fa` | Script quét toàn bộ `xxxService.method(`: không còn lời gọi nào tới method không tồn tại |
| I-02 | **F3/F4**: đồng bộ đơn thuốc lên cổng quốc gia gọi `syncPrescriptionToNational` / `syncAllPendingPrescriptions`, hai hàm không tồn tại | `pages/admin/ComplianceAndAuditPage.jsx` | Gọi `syncSinglePrescriptionGateway` → `POST /compliance/prescriptions/{id}/sync`; `syncAllPrescriptionsGateway` → `POST /compliance/prescriptions/sync-all` | `15f83fa` | như trên |
| I-03 | **F1**: gọi `GET /reception/patients/{id}/packages`, BE không có route này → 404 | `services/reception/receptionService.js`, `receptionAction.fetchPatientPackagesAsync` | Dùng `GET /reception/patients/{id}/history-summary` và lấy `goi_kham_hien_co` | `15f83fa` + `5c827c4` | Đối chiếu schema `PatientHistorySummaryResponse` |
| I-04 | **F8**: `fetchAuditLogsAsync` dùng biến `caKham` chưa khai báo → ReferenceError, trang Báo cáo không bao giờ gọi được API nhật ký | `redux/actions/reception/receptionAction.js` | Bỏ tham số; BE `/reception/reports/audit-logs` cũng không nhận `ca_kham` | `5c827c4` | Build và test |
| I-05 | Lỗi 422 chỉ hiện câu chung "Dữ liệu đầu vào không hợp lệ" | `utils/helpers/clientErrorHelper.js` | Với 422, ghép thêm `field` và `detail` từ `errors[]` của envelope | `15f83fa` | Test `422 validation errors surface the offending field` |
| I-06 | **F6**: `updateInvoiceStatusAsync` gọi `/pay` thiếu `so_tien_khach_tra` → 422; phương thức `CASH`/`VIETQR` không thuộc whitelist BE | `receptionAction.js`, `utils/helpers/receptionInvoiceMapping.js` | Gửi `so_tien_khach_tra` (bắt buộc, > 0); ánh xạ phương thức qua `toBackendPaymentMethod` sang `tien_mat`/`chuyen_khoan`/`the_pos`/`vi_dien_tu`; trả về hóa đơn đã ánh xạ | `5c827c4` | Test mapping; trình duyệt (S-03) |
| I-07 | **F7**: nút "Hoàn phí" gọi `/pay` với `status: 'REFUNDED'` | `receptionAction.refundInvoiceAsync`, `cashierService.refundInvoice`, `AdministrationPage.jsx` | Gọi `POST /cashier/refund {invoice_id, ly_do, phuong_thuc}`. Modal có điều khiển bằng state, nút khóa khi lý do < 5 ký tự (khớp `min_length=5` của BE) | `5c827c4` | Trình duyệt S-06, S-07 |
| I-08 | `AdministrationPage` **luôn trống**: `state.reception.invoices` không bao giờ được nạp; trạng thái `REFUND_PENDING` không tồn tại ở BE | `AdministrationPage.jsx`, `receptionSlice.js`, `receptionConstants.js` | Nạp từ `GET /cashier/invoices?trang_thai=tat_ca`. Ánh xạ trạng thái `chua_thu/da_thu/hoan_tien_mot_phan/da_hoan_tien/da_huy` → `UNPAID/PAID/PARTIALLY_REFUNDED/REFUNDED/CANCELLED`. Thêm loading, thông báo lỗi kèm nút "Thử lại"; nút hoàn phí hiện cho `PAID`/`PARTIALLY_REFUNDED` | `5c827c4` | Trình duyệt S-05, S-08 |
| I-09 | `PrintReceiptModal` luôn báo "thành công" kể cả khi API lỗi (không `unwrap`, không bắt lỗi) | `components/reception/PrintReceiptModal.jsx` | `unwrap()` + try/catch, gửi số tiền, hiển thị bệnh nhân từ dữ liệu API | `5c827c4` | Build |
| I-10 | **F9**: `VietQrModal` poll thấy hóa đơn `da_thu` rồi **gọi `/pay` lần nữa** → 409 và toast lỗi dù đã thu xong. Hóa đơn gộp `GOP-…` bị poll bằng id giả → 404 mỗi 3 giây | `components/common/VietQrModal.jsx`, `useCashierPageLogic.js`, `CashierManagementPage.jsx`, `CashierBillingAuditDashboard.jsx` | Thêm prop `onPaymentDetected`: khi poll thấy đã thu chỉ làm mới dữ liệu, **không gọi `/pay`**. Chỉ poll id số thật; với hóa đơn gộp thì poll từng `combinedInvoiceIds`. Lỗi khi poll không bật toast | `5c827c4` | Đọc code; kịch bản thủ công S-10 (cần SePay thật hoặc webhook giả lập) |
| I-11 | `CashierBillingAuditDashboard.handleConfirmPayment` nuốt lỗi, nên `VietQrModal` vẫn báo "Đã xác nhận" và đóng modal khi thanh toán thất bại | `pages/admin/CashierBillingAuditDashboard.jsx` | Ném lại lỗi; 409 thì tải lại danh sách | `5c827c4` | Đọc code |
| I-12 | QR VietQR/SePay dựng với **số tài khoản giả `0901234567`** khi chưa cấu hình, người bệnh có thể chuyển tiền vào tài khoản của người khác | `VietQrModal.jsx`, `ReceiptModal.jsx`, `cashierInvoiceHelpers.isPlaceholderBankAccount` | Ẩn QR, hiện cảnh báo "Chưa cấu hình tài khoản nhận tiền"; vẫn cho xác nhận thủ công | `5c827c4` | Test `placeholder bank account never renders a payable QR` |
| I-13 | **F10**: chốt ca không gửi `tien_mat_thuc_te`, không hiện tổng kết, không bắt buộc ghi chú khi lệch quỹ | `components/cashier/CloseShiftModal.jsx` (mới), `useCashierPageLogic.handleDailyClosing`, `CashierManagementPage.jsx` | Modal tải `GET /cashier/shift-summary` (tiền mặt ròng, CK, POS, ví, đã hoàn, doanh thu ròng, số phiếu). Nhập tiền mặt thực tế (≥ 0), hiện chênh lệch, **bắt buộc ghi chú khi lệch**, khóa nút khi không có phiếu. Lỗi 409/422 hiện trong modal, modal vẫn mở | `5c827c4` | Trình duyệt S-04 |
| I-14 | Bảng khóa sổ ghi nhãn "Tổng doanh thu ca" nhưng hiển thị tiền mặt thực tế | `components/cashier/CashierClosingTab.jsx` | Đổi nhãn thành "Doanh thu ròng ca" và "Tiền mặt thực tế trong két"; `tongChi` lấy `tong_tien_hoan` | `5c827c4` | Trình duyệt S-04 |
| I-15 | Thu tiền cộng cả **khoản thêm tay** (không gửi lên BE) vào `so_tien_khach_tra`, nên thu ngân thu nhiều hơn số BE ghi nhận | `useCashierPageLogic.handleSaveVoucher` | Còn khoản thêm tay (`VI-…`) thì chặn và yêu cầu xóa trước khi lưu/thu | `5c827c4` | Đọc code |
| I-16 | Lỗi API ở luồng thu ngân bị **báo 2 lần** (toast của interceptor + toast của handler) | `useCashierPageLogic.js`, `CashierBillingAuditDashboard.jsx`, thunk hóa đơn (`toHandledRejection`), `AdministrationPage`, `PrintReceiptModal` | Handler chỉ tự báo khi lỗi không có HTTP response; thunk đánh dấu `handled` | `5c827c4` | Trình duyệt S-06: còn 1 toast |
| I-17 | **F11**: login lỗi (kể cả lỗi mạng) mà khớp tài khoản demo thì FE cấp token giả `demo-patient-access-token`. Không suy ra được role thì đoán `ADMIN`/`PATIENT` theo username | `redux/actions/user/authAction.js`; xóa `data/user/demoPatientAccount.js` | Bỏ bypass; thiếu `accessToken` hoặc không xác định được vai trò thì báo lỗi, không đăng nhập | `a13c984` (file demo bị xóa trong `15f83fa`) | Build và test |
| I-18 | THU_NGAN bị chuẩn hóa thành LE_TAN, nên thu ngân thấy và vào được Check-in/Hàng đợi/Bệnh nhân/Lịch trực rồi bị BE trả 403 | `utils/constants/staffRoles.js`, `utils/route/portalAccess.js`, `ReceptionSidebar.jsx`, `StaffSidebar.jsx` | `THU_NGAN` là vai trò riêng. Trong `/reception`, thu ngân chỉ vào `dashboard`, `cashier`, `billing-audit`, `administration`, `reports`. Menu ẩn mục không được vào (dùng chung `canAccessPortalPath`) | `a13c984` | Test vai trò; trình duyệt S-01, S-02 |
| I-19 | Dashboard tiếp đón gọi `/reception/incidents/doctor-absences` với cả vai trò không có quyền → 403 và toast lỗi | `pages/reception/ReceptionDashboardPage.jsx` | Chỉ gọi khi vai trò là ADMIN/LE_TAN | `a13c984` | Trình duyệt S-01: không còn request 403 |
| B-01 | (BE) `GET /cashier/invoices?trang_thai=tat_ca` vẫn chỉ trả `chua_thu`/`da_thu`, làm ẩn hóa đơn đã hoàn hoặc đã hủy | `backend/app/services/billing/cashier_query_service.py` | `tat_ca` = không lọc theo trạng thái. Bỏ trống tham số thì giữ hành vi cũ | `a3f4da9` | `test_invoice_list_tat_ca_includes_refunded_and_cancelled`; trình duyệt S-08 |

### 1.1 Đã kiểm tra, không cần sửa

| Mục | Kết luận |
|---|---|
| Gắn token | `BaseService.js`: interceptor gắn `Authorization: Bearer` cho mọi URL trừ `auth/login`, `auth/register*`, `auth/refresh`. Đúng contract §2 |
| 401 → refresh | Refresh một lần cho tất cả request đang chờ (hàng đợi `failedQueue`), gửi `{accessToken, refreshToken, refresh_token}`. BE nhận `refresh_token` / `refreshToken`. Refresh lỗi hoặc request đã retry vẫn 401 thì `auth/logout`. Có chống đua phiên bằng `authSessionRevision` |
| 403 | Interceptor không refresh khi 403, chỉ hiện `message` của BE. Đúng §2 |
| Route guard | `ProtectedRoute` gồm 2 lớp: nhóm vai trò và `canAccessPortalPath`. Chưa đăng nhập thì về `/login` hoặc `/staff/login`; sai vai trò thì về trang mặc định của vai trò |
| **F5** `GET /admin/shifts/schedule-matrix` cho bác sĩ | BE trả 200 (đã có test BE ở bước 2) → không sửa |
| Lập hóa đơn `mien_giam` | FE luôn gửi `mien_giam: 0` nên luật "miễn giảm > 0 bắt buộc `ghi_chu`" không ảnh hưởng |
| Blob `vouchers` | FE không còn ghi `vouchers` qua `/staff\|admin/collections`; mọi luồng tiền đi qua `/cashier/*` |

### 1.2 Phát hiện nhưng chưa sửa (đề xuất)

| Mục | Lý do |
|---|---|
| Nút "Xác nhận thu X đ" trong `VoucherEditorForm` chỉ **lưu hóa đơn chờ thu** nếu chưa tích ô "Đã thu"; nhãn nút dễ khiến thu ngân tưởng đã thu tiền | Thay đổi UX, cần PO/UX quyết định (đổi nhãn theo trạng thái ô tích, hoặc tách 2 nút) |
| Hóa đơn gộp `GOP-…` dựng QR với nội dung `CLINIC HD GOP-…`: webhook SePay không thể khớp về nhiều hóa đơn | Phải xác nhận thủ công. Muốn tự động cần BE hỗ trợ "phiếu thu gộp" |
| antd cảnh báo `Static function can not consume context` (`message.*`, `Modal.confirm`) ở nhiều trang | Lỗi kiến trúc chung (nên dùng `App.useApp()`); không ảnh hưởng chức năng |
| Nhiều trang khác vẫn tự toast lỗi cộng thêm toast của interceptor (báo 2 lần) | Mới chuẩn hóa ở luồng thanh toán; các module khác nên chuẩn hóa sau |

---

## 2. Bảng đối chiếu lại các mục F1–F11 của bước 1

| Mã | Trạng thái |
|---|---|
| F1 | ✅ Đã sửa (I-03) |
| F2 | ✅ Đã sửa (I-01) |
| F3, F4 | ✅ Đã sửa (I-02) |
| F5 | ✅ Không phải lỗi (BE 200) |
| F6 | ✅ Đã sửa (I-06) |
| F7 | ✅ Đã sửa (I-07, I-08) |
| F8 | ✅ Đã sửa (I-04) |
| F9 | ✅ Đã sửa (I-10, I-11) |
| F10 | ✅ Đã sửa (I-13, I-14) |
| F11 | ✅ Đã sửa (I-17) |

---

## 3. Môi trường kiểm thử trình duyệt (tái lập)

```powershell
# 1) PostgreSQL local, ví dụ docker:
docker compose up -d --no-build db
# 2) Migrate và seed dữ liệu demo 1 tuần (trong backend/, chạy ở chế độ demo):
$env:ENVIRONMENT='demo'; $env:DEBUG='False'; $env:ENABLE_OUTBOUND_NOTIFICATIONS='False'
$env:SECRET_KEY='<>=32 ký tự>'; $env:PAYMENT_WEBHOOK_SECRET='<secret riêng>'; $env:DATABASE_URL='postgresql+asyncpg://...'
python -m scripts.run_migrations; python -m scripts.seed_one_week_realistic
# 3) Chạy BE ở chế độ dev và FE
$env:ENVIRONMENT='development'; $env:DEBUG='True'; uvicorn app.main:app --port 8000
npm --prefix fe run dev
```
Tài khoản demo nằm trong `TAI_KHOAN_DANG_NHAP.md`; mật khẩu chung lấy từ biến `DEMO_PASSWORD` của seed.

---

## 4. Kịch bản cần test trên trình duyệt

Cột "Đã chạy": ✔ = đã chạy ở bước này và đạt (bằng chứng là request/response quan sát trong DevTools của pane); ☐ = chưa chạy, QA cần chạy.

### 4.1 Xác thực & phân quyền

| ID | Vai trò | Bước | Kỳ vọng | Đã chạy |
|---|---|---|---|---|
| S-01 | Thu ngân | Đăng nhập `/staff/login` | Vào `/reception/dashboard`. Menu chỉ có Tổng quan, Thu viện phí & VietQR, Lịch sử & Báo cáo. Không có request 403 (không gọi `doctor-absences`) | ✔ |
| S-02 | Thu ngân | Gõ thẳng URL `/reception/check-in` (cũng thử `/queue`, `/patients`, `/schedule`) | Bị chuyển về `/reception/dashboard` | ✔ (check-in) |
| S-11 | Lễ tân | Đăng nhập | Thấy đủ menu tiếp đón; vào Check-in, Hàng đợi, Thu ngân được | ☐ |
| S-12 | Bệnh nhân | Nhập tài khoản demo cũ khi BE tắt | Báo lỗi đăng nhập, **không** vào được `/benh-nhan` (không còn token giả) | ☐ |
| S-13 | Bất kỳ | Xóa `accessToken` trong localStorage, giữ `refreshToken`, rồi thao tác | Gọi `/auth/refresh` một lần rồi chạy lại request; refresh token sai thì logout về trang đăng nhập | ☐ |
| S-14 | Bác sĩ | Mở `/doctor?tab=schedule` | Lưới lịch trực tải được (BE 200) | ☐ |
| S-15 | Bệnh nhân | Gõ URL `/admin/...`, `/staff/...` | Bị chuyển về `/benh-nhan` | ☐ |

### 4.2 Thanh toán

| ID | Vai trò | Bước | Kỳ vọng | Đã chạy |
|---|---|---|---|---|
| S-03 | Thu ngân | Thu viện phí: chọn hóa đơn chờ thu → tích "Đã thu" → "Xác nhận thu" | `POST /cashier/invoices/{id}/pay` → 200; trạng thái chuyển "Đã thu tiền"; 1 toast thành công | ✔ |
| S-03b | Thu ngân | Bấm thu lại đúng hóa đơn đó (qua API hoặc mở lại phiếu) | 409 "đã được thanh toán trước đó", hiện 1 toast | ✔ (qua API) |
| S-04 | Thu ngân | Tab Khóa sổ → "Khóa sổ ca hôm nay" → nhập tiền mặt lệch → bấm xác nhận mà không ghi chú | Modal hiện tổng kết từ `shift-summary`; báo "bắt buộc ghi chú", **không** gửi request. Ghi chú rồi xác nhận → `POST /close-shift` 200, modal đóng, kỳ khóa sổ hiện trong bảng với nhãn đúng | ✔ |
| S-04b | Thu ngân | Khóa sổ lần nữa ngay sau đó | Nút xác nhận bị khóa, kèm thông báo "Không có phiếu thu/chi nào chưa khóa sổ" (BE sẽ trả 409) | ☐ |
| S-05 | Thu ngân | Mở `/reception/administration` | Danh sách hóa đơn thật (trước đây luôn trống); có loading; khi BE tắt thì hiện lỗi kèm nút "Thử lại" | ✔ (cả nhánh lỗi lúc BE khởi động lại) |
| S-06 | Thu ngân | Hoàn phí hóa đơn có phiếu thu thuộc ca đã khóa sổ | `POST /cashier/refund` → 409 "thuộc ca trực đã khóa sổ"; chỉ **1** thông báo | ✔ |
| S-07 | Thu ngân | Hoàn phí hóa đơn hợp lệ: nút bị khóa khi chưa có lý do; nhập lý do ≥ 5 ký tự → xác nhận | `POST /cashier/refund` → 200; toast nêu số tiền và mã phiếu chi; modal đóng; hàng chuyển "Đã hoàn tiền", mất nút Hoàn phí; không có lỗi console | ✔ |
| S-08 | Thu ngân | Sau khi hoàn, tải lại trang | Hóa đơn đã hoàn vẫn hiển thị (`trang_thai=tat_ca`); ô "Hóa đơn đã hoàn phí" tăng lên | ✔ |
| S-09 | Thu ngân | Thêm "khoản thu thêm tay" vào phiếu rồi lưu/thu | Bị chặn, cảnh báo phải xóa khoản thêm tay; không gửi `/pay` | ☐ |
| S-10 | Thu ngân | Mở VietQR cho hóa đơn chờ thu, giả lập webhook SePay (`POST /api/v1/webhook/sepay` với `Authorization: Apikey <SEPAY_WEBHOOK_TOKEN>`, `content: "CLINIC HD <id> BN"`, đủ tiền) | Trong ≤ 3 giây modal tự đóng, toast "Đã nhận thanh toán…", phiếu chuyển "Đã thu". **Chỉ có** `GET /cashier/invoices/{id}`, **không** có `POST /pay` | ☐ |
| S-10b | Thu ngân | Như S-10 nhưng chưa cấu hình `VITE_SEPAY_ACCOUNT_NUMBER` / tài khoản ngân hàng trong Cài đặt | Không hiện QR; hiện cảnh báo cấu hình; vẫn xác nhận thủ công được | ☐ |
| S-10c | Thu ngân | Thu gộp nhiều hóa đơn qua VietQR | Poll từng hóa đơn thành phần; không còn 404 lặp lại | ☐ |
| S-16 | Thu ngân | `/reception/billing-audit`: xác nhận QR cho hóa đơn đã thu ở nơi khác | 409 → danh sách tự làm mới; modal **không** báo thành công giả | ☐ |
| S-17 | Lễ tân | Lập hóa đơn qua API với `mien_giam > 0` mà không có `ghi_chu` | 422 "Miễn giảm phải ghi rõ lý do" | ✔ (qua API) |

### 4.3 Quản trị & lâm sàng

| ID | Vai trò | Bước | Kỳ vọng | Đã chạy |
|---|---|---|---|---|
| S-18 | Admin | Phân lịch bác sĩ → chọn ca → Khóa/Mở ca | `PUT /admin/shifts/{id}/lock` 200; không còn TypeError | ☐ |
| S-19 | Admin | Tuân thủ & Audit → "Liên thông" một đơn / "Đồng bộ tất cả" | `POST /compliance/prescriptions/{id}/sync` / `sync-all` được gọi; hiện kết quả | ☐ |
| S-20 | Lễ tân | Báo cáo → Nhật ký kiểm toán | `GET /reception/reports/audit-logs` được gọi (trước đây lỗi ReferenceError) | ☐ |
| S-21 | Bất kỳ | Gửi form sai (ví dụ hoàn tiền thiếu field qua API) | Toast nêu rõ tên field và lỗi (422) | ☐ (đã có test đơn vị) |

---

## 5. Lưu ý

- `.claude/launch.json` (local, không commit) có thêm cấu hình `be-local` trỏ tới script trong scratchpad, chỉ phục vụ kiểm thử ở bước này.
- Dữ liệu tạo ra khi kiểm thử chỉ nằm trong DB PostgreSQL local tạm (`browser_db`), không đụng tới môi trường dùng chung. Gồm: hóa đơn test, 2 lần hoàn tiền, 1 kỳ khóa sổ.
- Commit `15f83fa` vô tình mang theo việc xóa `fe/src/data/user/demoPatientAccount.js`, đáng lẽ thuộc commit auth `a13c984`, do file đã được stage từ trước. Nội dung không bị ảnh hưởng.
