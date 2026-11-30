# 01 — Bản đồ đối chiếu Đặc tả ↔ Backend ↔ Frontend

> **Bước 1: chỉ khảo sát, chưa sửa code.** Nhánh `audit/verify-and-fix`, tạo từ `develop` @ `054dc88`, ngày 2026-11-30.

## 0. Phạm vi và cách đọc

**Mã nguồn đang dùng**
- **BE:** `backend/app` (FastAPI, prefix `/api/v1`, có thêm alias `/api/auth`).
  - Có 288 route. Danh sách được trích tự động bằng AST, gồm method, path và dependency xác thực.
- **FE:** `fe/src` (React/Vite).
  - axios đặt `baseURL = VITE_API_URL`; token lưu ở `localStorage`.
- **Bỏ qua:**
  - `app/` ở thư mục gốc: bản cũ, không nằm trong git.
  - Các thư mục `rea-*`.
  - Các file `.docx` và `.pdf` báo cáo.

**Tài liệu đặc tả đã đọc** (viết tắt dùng trong các bảng)

| Viết tắt | File |
|---|---|
| **DT** | `docs/DAC_TA_NGHIEP_VU_THUC_TE_TCLINIC_VA_CLINIC_AI.md` |
| **API** | `docs/design/API_SPECIFICATION.md` |
| **SM** | `docs/design/STATE_MACHINES.md` |
| **TP** | `docs/design/TEST_PLAN.md` |
| **GAP** | `docs/design/FUNCTIONAL_GAP_ANALYSIS.md` |
| **S1** | `specs/001-admin-portal-tclinic/spec.md` và `contracts/*.json` |
| **S2** | `specs/002-standardize-admin-ui/spec.md` |
| **PRJ** | `PROJECT.md` |
| **NVKT** | `backend/docs/NGHIEP_VU_VA_KIEN_TRUC.md` |
| **LT** | `backend/docs/nghiep_vu_le_tan_backend.md` |
| **AI** | `backend/docs/PJ2026-144_AI_TRIAGE.md` |
| **SP2** | `backend/docs/BANG_PHAN_CONG_CHI_TIET_SPRINT_2.md` |
| **CLS** | `docs/diagrams/nghiep_vu_cls_va_don_thuoc.md` |
| **ERD** | `docs/ERD_PhanB_CLS_DonThuoc_TaiChinh.md` |
| **WF** | `docs/analysis/TCLINIC_WORKFLOWS.md` |
| **G1** (nguồn phụ) | `docs/testing/G1_Requirement_Baseline_and_RTM.md` |
| **MTTV** (nguồn phụ) | `backend/docs/MA_TRAN_TRUY_VET_NGUON_VA_THAM_CHIEU.md` |

**Ký hiệu cột "Role yêu cầu" (đúng như trong code)**

| Ký hiệu | Ý nghĩa |
|---|---|
| `auth` | Chỉ cần đăng nhập. Mọi vai trò, **kể cả BENH_NHAN**, đều qua được ở tầng router. Service có thể tự kiểm tra thêm (ghi rõ nếu có). |
| `public` | Không cần token. |
| `roles[...]` | `require_roles`, so khớp chính xác vai trò. |
| `_require_admin*` | Trong `legacy_admin.py`: ADMIN được qua ngay. Vai trò khác được qua nếu có quyền `<MODULE>.<action>`, với MODULE **suy ra từ chuỗi con của URL** (`legacy_admin.py:73-113`). Xem mục 1, RBAC-03. |
| `perm(X)` | `require_permission('X')`. ADMIN qua ngay, vai trò khác tra bảng `vai_tro_quyen`. |
| `ADMIN` | `require_admin` hoặc `_require_admin` trong các router admin mới (bi/audit/integration/catalog/staff). |

**Trạng thái ban đầu**

| Trạng thái | Ý nghĩa |
|---|---|
| **Đủ** | BE có endpoint, phân quyền khớp đặc tả, FE gọi đúng. |
| **Thiếu** | Đặc tả yêu cầu nhưng thiếu endpoint, thiếu màn hình hoặc thiếu kiểm tra. |
| **Nghi ngờ lệch** | Có code nhưng hành vi hoặc phân quyền nghi khác đặc tả, hoặc FE↔BE không khớp. |

Đánh dấu ✔ là đã kiểm chứng trực tiếp bằng cách đọc code ở bước này. Các dòng khác lấy từ quét tự động hoặc agent và **cần xác nhận lại ở bước 2** trước khi sửa.

---

## 1. ⚠️ LUỒNG TRỌNG YẾU — XÁC THỰC & PHÂN QUYỀN (Auth/RBAC)

### 1a. Xác thực

| # | Tính năng (đặc tả) | Endpoint BE (Method URL, Role) | FE gọi | Trạng thái | Ghi chú / bằng chứng |
|---|---|---|---|---|---|
| AUTH-01 | Đăng nhập, trả access và refresh token (NVKT, G1 AUTH-001) | `POST /auth/login` (public, giới hạn 60 lần/phút/IP) | `authService.login` ← `redux/actions/user/authAction.js`, `pages/staff/StaffLoginPage.jsx` | **Nghi ngờ lệch** | Không khóa tài khoản và không đếm số lần sai (`routers/auth.py:69`). Rate-limit lưu trong RAM theo IP (`core/rate_limit.py:5`). **FE:** khi login lỗi, kể cả lỗi mạng, mà thông tin nhập trùng `data/user/demoPatientAccount.js` thì FE tự cấp token giả `demo-patient-access-token` ✔ (`authAction.js:75`). Nếu FE không suy ra được role: username chứa "admin" thì gán `ADMIN`, còn lại gán `PATIENT`. |
| AUTH-02 | Làm mới phiên, xoay vòng refresh token (G1) | `POST /auth/refresh`, `POST /auth/refresh-token` (public) | Interceptor trong `services/BaseService.js`, chạy một lần cho mọi request đang chờ | **Đủ** | Có xoay vòng và khóa hàng (`auth_service.py:396-417`). Refresh token lưu **dạng rõ** trong cột `*_hash` (`models/user.py:70-75`). |
| AUTH-03 | Đăng xuất, thu hồi token (G1 AUTH-003) | `POST /auth/logout` (auth) | `authService.logout` | **Nghi ngờ lệch** | Chỉ xóa refresh token. Access JWT sống 2 giờ, không có `jti` hay blacklist. S1 OQ-6 yêu cầu `token_version` để vô hiệu token ngay; tính năng này **Thiếu**. |
| AUTH-04 | Đăng ký kèm OTP email, 6 số, sống 5 phút (NVKT §2.1) | `POST /auth/register`, `POST /auth/verify-otp` (public, `_allow_public_registration`) | **Không FE nào gọi** | **Thiếu (FE)** | OTP lưu dạng rõ. Không giới hạn số lần thử OTP theo tài khoản. |
| AUTH-05 | Bệnh nhân đăng ký nhanh | `POST /auth/register-patient` (public) | `pages/user/RegisterPage.jsx` | **Nghi ngờ lệch** | Kích hoạt ngay, **không cần OTP**, đi vòng qua AUTH-04. Không kiểm tra trùng SĐT. Login dùng `scalar_one_or_none` trên email/SĐT (`auth_service.py:214-224`), nên trùng SĐT gây lỗi `MultipleResultsFound` và chủ SĐT không đăng nhập được. |
| AUTH-06 | Xem/sửa hồ sơ cá nhân (SP2) | `GET /auth/me`, `PUT /auth/me` (auth) | Không gọi (service có `getCurrentUser` nhưng không dùng) | **Thiếu (FE)** | |
| AUTH-07 | Khóa tài khoản có hiệu lực ngay (S1 US-03) | `ensure_account_active` trong `get_current_user` (`core/dependencies.py:38`) | — | **Đủ** | |
| AUTH-08 | Cấu hình bảo mật triển khai | `core/config.py` | — | **Nghi ngờ lệch** | `ENVIRONMENT` mặc định là `"development"`, nên `is_hosted=False`. Hệ quả nếu deploy mà quên đặt biến: bật webhook ngân hàng với `PAYMENT_WEBHOOK_SECRET` mặc định nằm trong code, webhook SePay chạy không cần xác thực (✔ `cashier_webhook_service.py:29-32`), `reset-demo` chạy được, và `create_all` chạy khi khởi động. JWT secret thì OK: bắt buộc ≥32 ký tự. bcrypt 12 rounds. |

### 1b. Phân quyền (RBAC)

| # | Tính năng (đặc tả) | Endpoint BE (Method URL, Role) | FE gọi | Trạng thái | Ghi chú / bằng chứng |
|---|---|---|---|---|---|
| RBAC-01 | Danh sách vai trò | `VaiTroEnum`: ADMIN, BAC_SI, LE_TAN, THU_NGAN, KY_THUAT_VIEN, BENH_NHAN | `utils/constants/staffRoles.js`: **THU_NGAN được chuẩn hóa thành LE_TAN**; có thêm KTV_CLS, LAB_TECH, KTV_XET_NGHIEM (BE không có các vai trò này) | **Nghi ngờ lệch** | S1 dùng DOCTOR/RECEPTIONIST/RECEPTION_SUPERVISOR/TECHNICIAN/CASHIER/PATIENT; G1 dùng 6 vai trò tiếng Việt (xem mục 6). Vì FE coi THU_NGAN là LE_TAN nên thu ngân mở được `/reception/check-in`, `/queue`, `/patients`, nhưng BE trả 403. Ngược lại, các mục `CASHIER` trong `STAFF_PAGE_ROLES` không bao giờ được dùng. |
| RBAC-02 | Ma trận vai trò–quyền do ADMIN cấp/thu hồi. Thứ tự ưu tiên: Explicit Deny > Allow > Role Grant > Default Deny (S1 FR-011..016) | `GET /admin/rbac/roles`, `PUT /admin/rbac/roles/{code}/permissions` (chỉ ADMIN, ✔ `legacy_admin.py:81`). Có bản song song `GET/PUT /admin/staff/roles` (ADMIN) | `RolePermissionPage` dùng `/admin/rbac/*`. `/admin/staff/roles` không ai gọi | **Nghi ngờ lệch** | Chỉ có "role grant", **không có Explicit Deny/Allow theo từng user**. Hai API ma trận quyền trùng nhau. |
| RBAC-03 | Mọi API admin phải chặn vai trò không được phép, ẩn ở UI không tính là bảo mật (S1 US-03 AC-5) | Toàn bộ `/admin/*` trong `legacy_admin.py`: `_require_admin` ánh xạ **chuỗi con URL → module** | — | **Nghi ngờ lệch** ✔ | Hệ quả của cách ánh xạ theo chuỗi con: **BENH_NHAN có `PATIENT_MGT.view`** (`admin_rbac_service.py:47-51`), nên **bệnh nhân gọi được `GET /admin/patients` và `/admin/patients/{id}`**, tức đọc được danh bạ toàn bộ bệnh nhân. **BAC_SI có `SHIFT_SCHEDULING.create`**, nên bác sĩ gọi được `POST /admin/leaves/{id}/approve`, `/admin/shifts/{id}/emergency-leave`, `/postpone-and-cancel`, `/reassign` và `/admin/rosters/generate-shifts`. |
| RBAC-04 | Bất biến: ADMIN không được đọc dữ liệu lâm sàng, `clinical:read_record` luôn trả 403 (S1 US-03 AC-2, FR-021) | ADMIN có mặt trong `roles[...]` của gần như mọi route lâm sàng: `/clinical/*`, `/subclinical/*`, `/clinical/workspace-state`. `assert_prescription_edit_access` cho ADMIN ký đơn thay bác sĩ (`prescription_fsm_service.py:226-229`) | `/admin/*` có ExamWorkstation, ParaclinicalWork | **Nghi ngờ lệch** | Đặc tả mâu thuẫn: API §3 cho `admin` ghi khám thể lực. Cần PO chốt (mục 6). |
| RBAC-05 | Admin chỉ được đọc tài chính, không thu/hoàn tiền (S1 PO-04) | `/cashier/*`: `roles[THU_NGAN, ADMIN, LE_TAN]`, kể cả `pay`, `refund`, `cancel` | `/admin/thu-chi` → `CashierManagementPage` | **Nghi ngờ lệch** | |
| RBAC-06 | Quản lý nhân sự, tạo tài khoản, reset mật khẩu (S1) | `GET/POST /admin/staff`, `PATCH /admin/staff/{id}`, `POST /admin/staff/{id}/account`, `GET/POST/PUT /admin/doctors`, `PATCH /admin/accounts/{id}/status`, `POST /admin/accounts/{id}/reset-password`: tất cả `perm(ROLE_RBAC.*)` | `AdminStaffManagementTab` | **Nghi ngờ lệch** | `reset-password` đặt lại được mật khẩu của **bất kỳ** tài khoản nào, kể cả ADMIN (`admin_staff_service.py:201-208`). Hiện chỉ ADMIN có ROLE_RBAC, nhưng sẽ thành leo thang đặc quyền ngay khi cấp quyền này cho vai trò khác. Gom nhầm phạm vi module. |
| RBAC-07 | Không được tạo hoặc thu hồi ADMIN qua API, không được mất ADMIN cuối cùng (S1 FR-018) | Tạo staff chỉ cho LE_TAN/THU_NGAN/KTV (`admin_staff_service.py:158`) | — | **Đủ (một phần)** | Chưa xác minh được cơ chế chặn "khóa ADMIN cuối cùng" qua `PATCH /admin/accounts/{id}/status`. |
| RBAC-08 | Ghi dữ liệu nghiệp vụ phải qua API nghiệp vụ có kiểm soát | `PUT /staff/collections/{key}` (mọi vai trò trừ BENH_NHAN; whitelist theo vai trò trong `staff_portal_service.py:15-20`). `PUT /admin/collections/{key}`, `PUT /admin/catalogs/{sub}` (`_require_admin` → `SYS_ADMIN.update` / `PATIENT_MGT.update`) | `adminAction` + `AdminService.js` (cache vào `localStorage` `CLINIC_AI_MANAGEMENT_DB_V3_CLINICAL`) | **Nghi ngờ lệch — rất nghiêm trọng** ✔ | LE_TAN và THU_NGAN ghi được collection `vouchers`. Bộ đồng bộ BFF (`admin_sync_service.py:426-607`) **chuyển HoaDon từ `chua_thu` sang `da_thu` với `thuc_thu` tùy ý** (✔ dòng 496-499), sửa `so_tien` của phiếu thu/chi kể cả phiếu đã khóa sổ, và tạo khóa sổ giả (`cashierClosings`). Cả hai cách đều đi vòng qua `pay_invoice`. `auditEntry` do client tự khai nên làm bẩn nhật ký truy cập y tế (`admin_sync_service.py:75-96`). |
| RBAC-09 | Thao tác lâm sàng chỉ dành cho BAC_SI phụ trách (MTTV §6, CLS) | Nhiều route `/clinical/*` chỉ có `auth`. Xem bảng 1c | `services/doctor/ClinicalService.js` | **Thiếu** | Xem 1c. |
| RBAC-10 | Lễ tân: check-in, walk-in, hàng đợi (LT, MTTV) | `/reception/*`: `roles[LE_TAN, ADMIN]` cho thao tác ghi; `roles[LE_TAN, ADMIN, BAC_SI, THU_NGAN]` cho thao tác đọc | `receptionService.*` | **Đủ** (lệch FE, xem RBAC-01) | KY_THUAT_VIEN vào được `/staff/queue` ở FE nhưng BE không cho đọc `flow-board` và `dashboard/*`. |
| RBAC-11 | Token trong query string | `get_current_user_flexible` (`?token=`) | — | **Đủ** | Hàm được định nghĩa nhưng không route nào dùng. Route file CLS chủ động từ chối `?token=`. |
| RBAC-12 | Route trùng lặp phá phân quyền | `POST /subclinical/orders/{order_id}/results` khai báo **2 lần**: `subclinical.py:114` với `auth`, và `:385` với `roles[KTV, BS, ADMIN]` | `ClinicalService` | **Nghi ngờ lệch — nghiêm trọng** ✔ | Starlette dùng route khai báo trước (dòng 114), nên **mọi user, kể cả bệnh nhân, đều trả được kết quả CLS**. Handler ở dòng 385 là code chết. |

### 1c. Các route lâm sàng/lịch chỉ có `auth`: service có tự kiểm tra hay không?

| Endpoint | Kết luận | Bằng chứng |
|---|---|---|
| `POST /clinical/encounters/{id}/seal-and-sign` | **THIẾU + IDOR** ✔: bất kỳ ai cũng khóa và "ký số" được bệnh án của người khác | `clinical_encounter_service.py:639-697` |
| `PUT /clinical/prescriptions/{id}` | **THIẾU + IDOR**: sửa được toàn bộ thuốc của đơn DRAFT/VALIDATED | `prescription_fsm_service.py:320-361` |
| `POST /clinical/prescriptions/{id}/supersede` | **THIẾU + IDOR**: tạo được đơn thay thế đứng tên bác sĩ gốc | `prescription_fsm_service.py:252-318` (dòng 263) |
| `POST /clinical/prescriptions/{id}/validate` | **THIẾU** | `prescription_fsm_service.py:202-213` |
| `PUT /clinical/orders/{id}/result` | **THIẾU + IDOR**: ghi đè được kết quả CLS | `clinical_order_service.py:224-262` |
| `POST /clinical/encounters/{id}/vitals` | **THIẾU + IDOR** | `clinical_exam_service.py:444-516` |
| `GET /clinical/encounters/{id}/amendments` | **IDOR (đọc)** | `clinical_amendment_service.py:332-345` |
| `POST /clinical/allergy-check` | **IDOR**: trả về tiền sử dị ứng của `patient_id` bất kỳ | `clinical_prescription_service.py:271-304` |
| `POST /clinical/encounters/{id}/copy-prescription/{src}` | **IDOR (đọc)**: đơn nguồn không được kiểm tra quyền | `clinical_prescription_service.py:232-269` |
| `POST /clinical/amendments/{id}/approve`, `/reject` | **Một phần**: bác sĩ nào cũng duyệt được, không cần là trưởng khoa (DT PH12 yêu cầu người phụ trách chuyên môn) | `clinical_amendment_service.py:268-318` |
| `POST /schedules/leaves` | **THIẾU**: bất kỳ ai cũng tạo được đơn nghỉ cho `bac_si_id` bất kỳ. `NGHI_DOT_XUAT` được duyệt ngay và tắt ca trực | `roster_leave_service.py:426-475` |
| `POST /appointments/{id}/cancel`, `/reschedule` | **Một phần**: THU_NGAN và KTV đi qua mọi nhánh kiểm tra | `booking_service.py:103-119` |
| `POST /appointments/{id}/confirm` | **Một phần**: chỉ kiểm tra khi người gọi là BENH_NHAN | `booking_service.py:461-462` |
| `GET /compliance/audit/patients/{id}`, `POST /compliance/audit/log` | **Một phần**: không cần quan hệ điều trị; ghi được log PHI tùy ý | `routers/compliance.py:231-268` |
| `GET /schedules/leaves` | **Thấp**: bệnh nhân xem được lý do nghỉ của bác sĩ | `schedule.py:38-44` |

**Các route đã kiểm tra là ĐỦ:**
- Đơn thuốc: `sign`, `issue`, `submit-gateway`, `retry-gateway` (đều qua `assert_prescription_edit_access`).
- Lượt khám: `start`, `complete`, `diagnoses`, `orders`, `physical-exam`, `specialty`, các GET (`assert_encounter_access`).
- `/clinical/patients/{id}/history`.
- Hàng đợi: `call-next`, `postpone`.
- `/compliance/prescriptions*`.
- Lịch hẹn: `no-show`, `process-unconfirmed`, `waitlist`.
- GET file CLS.
- Toàn bộ `/patient/*`, vì tự giới hạn theo bệnh nhân đăng nhập.
- `/notifications/*`.

---

## 2. ⚠️ LUỒNG TRỌNG YẾU — THANH TOÁN (Payment)

| # | Tính năng (đặc tả) | Endpoint BE (Method URL, Role) | FE gọi | Trạng thái | Ghi chú / bằng chứng |
|---|---|---|---|---|---|
| PAY-01 | Danh sách chờ thu, phân trang (API §1.1) | `GET /cashier/pending-bills`, `GET /cashier/unbilled-encounters` (`roles[THU_NGAN, ADMIN, LE_TAN]`) | `hooks/useCashierPageLogic.js` → `pages/admin/CashierManagementPage.jsx` (`/reception/cashier`, `/admin/thu-chi`); `CashierBillingAuditDashboard.jsx` | **Đủ** | |
| PAY-02 | Xem trước hóa đơn, không ghi DB (G1 BILL-002) | `GET /cashier/encounters/{id}/invoice-preview` (như trên) | `useCashierPageLogic` | **Đủ** | |
| PAY-03 | Lập hóa đơn: 1 hóa đơn hiệu lực cho mỗi lượt khám (trùng thì 409), `thuc_thu = max(0, tong − mien_giam)`, miễn giảm phải có lý do và **người duyệt khác người lập** (SM §2, G1 BILL-001/004, ERD §2.6) | `POST /cashier/invoices` (như trên) | `useCashierPageLogic` (`{luot_kham_id, mien_giam:0, include_cong_kham, chi_dinh_ids, ghi_chu}`) | **Nghi ngờ lệch** | `mien_giam` lấy từ client, **không có trần và không cần duyệt 4 mắt** (`cashier_service.py:226`, `schemas/cashier.py:32`). **FE:** khoản thu thêm bằng tay (`handleAddLineItem`) không gửi lên BE nhưng vẫn được cộng vào `so_tien_khach_tra`. |
| PAY-04 | Luồng lập hóa đơn thứ hai (production) | `POST /cashier/encounters/{id}/create-invoice` **và** `POST /billing/encounters/{id}/create-invoice`; `GET .../fee-sheet` ở cả `/cashier` và `/billing` | **Không FE nào gọi** | **Nghi ngờ lệch** | Hai hệ hóa đơn song song: `HoaDon/LuotKham` và `InvoiceProduction/EncounterProduction`, có nguy cơ một lượt khám bị lập 2 hóa đơn. Phí khám hardcode 150.000 và bỏ tiền thuốc (`production_cashier_service.py:90`). `cashier_id` lấy khác nhau giữa hai router. |
| PAY-05 | Thu tiền: tiền mặt / chuyển khoản / POS. `so_tien_khach_tra < thuc_thu` → 422. Thu 2 lần → 409 (FOR UPDATE). Sinh phiếu THU (API §1.2, SM §2.2, G1 BILL-003) | `POST /cashier/invoices/{id}/pay` (như trên) | `useCashierPageLogic` (thu lẻ, thu gộp = lặp từng hóa đơn); `CashierBillingAuditDashboard`; `AdministrationPage` qua `updateInvoiceStatusAsync` | **Nghi ngờ lệch** | BE: có khóa FOR UPDATE và số tiền do server tính (tốt). Nhưng hóa đơn `da_hoan_tien` / `hoan_tien_mot_phan` **vẫn thu lại được**, trái SM "không quay lại". **FE:** `updateInvoiceStatusAsync` (`receptionAction.js`) **không gửi `so_tien_khach_tra`** nên bị 422. `AdministrationPage` không bao giờ nạp `state.reception.invoices`, nên màn hình luôn trống (UI giả). |
| PAY-06 | VietQR động có số tiền và mã (WF Luồng 5) | `POST /cashier/invoices/{id}/generate-vietqr`, `POST /billing/invoices/{id}/generate-vietqr` (`roles[...]` + `require_bank_integration`, tức bị chặn khi hosted) | **Không gọi.** `components/common/VietQrModal.jsx` và `ReceiptModal.jsx` tự dựng QR ở client (`img.vietqr.io` / `qr.sepay.vn`); tài khoản lấy từ `VITE_SEPAY_*`, mặc định là số giả `0901234567` | **Nghi ngờ lệch** | BE cũng hardcode tài khoản VietQR giả (`production_cashier_service.py:205-208`). |
| PAY-07 | Xác nhận chuyển khoản. WF: thu ngân tự kiểm tra rồi bấm lưu. **Không đặc tả nào nói về SePay/webhook** | `POST /cashier/webhook/sepay` và alias `POST /webhook/sepay` (public, xác thực bằng header token) | Không gọi (server-to-server). FE `VietQrModal` **poll `GET /cashier/invoices/{id}` mỗi 3 giây** | **Nghi ngờ lệch — nghiêm trọng** ✔ | **Fail-open:** chưa cấu hình `SEPAY_WEBHOOK_TOKEN`/`SEPAY_API_KEY` và không hosted thì **không cần xác thực** (✔ `cashier_webhook_service.py:29-38`). Không ký body, không giới hạn IP. **Không khử trùng mã giao dịch SePay** (`ma_tham_chieu_cong_thanh_toan` không unique). Chuyển thừa tiền thì chấp nhận im lặng, phiếu thu ghi `thuc_thu` thay vì số thực nhận. Khớp hóa đơn quá lỏng: regex `HD...` bắt mọi chỗ; chuỗi toàn số được coi là `HoaDon.id`; dự phòng quét 200 hóa đơn theo chuỗi con (`cashier_helpers.py:50-86`), nên có thể ghi nhầm hóa đơn. Thu ngân mặc định là `NguoiDung` đầu tiên. `services/billing/sepay_service.py` là code chết. **FE:** khi poll thấy `da_thu` lại **gọi `/pay` lần nữa** → 409 và toast lỗi dù đã thu xong. Với hóa đơn gộp `GOP-…` thì 404 lặp lại mỗi 3 giây. |
| PAY-08 | Webhook ngân hàng có HMAC | `POST /cashier/payments/webhook`, `POST /payments/webhook` (chỉ có `require_bank_integration`, tức **chỉ chạy khi KHÔNG hosted**) | Không gọi | **Nghi ngờ lệch** | Có HMAC và unique `transaction_code`. Nhưng chuỗi ký chấp nhận dạng `txn\|amount` (không gồm `invoice_id`), nên `invoice_id` sửa được (`production_cashier_service.py:237-262`). Secret mặc định nằm trong code (AUTH-08). |
| PAY-09 | Xác nhận chuyển khoản thủ công | `POST /cashier/invoices/{id}/pay` với `chuyen_khoan` | `useCashierPageLogic.handleConfirmQrPayment` | **Nghi ngờ lệch** | Thu ngân tự đánh dấu "đã chuyển khoản" mà không có mã giao dịch hay đối soát. Khớp WF, nhưng xung đột với luồng webhook. |
| PAY-10 | Hủy hóa đơn: chỉ khi `chua_thu`, có lý do; `da_thu` → 409 (G1 BILL-007) | `POST /cashier/invoices/{id}/cancel?ly_do=` (`roles[THU_NGAN, ADMIN, LE_TAN]`) | `useCashierPageLogic` | **Nghi ngờ lệch (nhẹ)** | `da_thu` bị chặn (`cashier_service.py:454`), nhưng `hoan_tien_mot_phan` vẫn hủy được. |
| PAY-11 | Hoàn tiền: `0 < so_tien_hoan ≤ thuc_thu`, sinh phiếu CHI có lý do. Người duyệt **chưa được đặc tả chốt**. Admin không được hoàn (S1 PO-04) | `POST /cashier/refund` (`roles[LE_TAN, THU_NGAN, ADMIN]`) | **Không FE nào gọi.** Nút "Duyệt hoàn tiền" ở `AdministrationPage` gọi **`/pay`** | **Thiếu (FE) + Nghi ngờ lệch** | BE có chặn hoàn vượt mức và chặn khi đã khóa sổ (`cashier_shift_service.py:127-214`). Nhưng không duyệt 4 mắt, ADMIN vẫn hoàn được, và `phuong_thuc` là chuỗi tự do (trả chuyển khoản vẫn hoàn bằng tiền mặt được). |
| PAY-12 | Tổng kết ca: tổng theo phương thức (API §1.3) | `GET /cashier/shift-summary` (roles) | **Không gọi** (service có hàm nhưng không dùng) | **Thiếu (FE)** | |
| PAY-13 | Khóa sổ ca: nhập `tien_mat_thuc_te`, tính `chenh_lech`, bắt buộc ghi chú khi lệch. Sau khi khóa là bất biến (LT §9.1, G1 BILL-005/006) | `POST /cashier/close-shift` (roles) | `useCashierPageLogic` chỉ gửi `{ghi_chu}` | **Nghi ngờ lệch** | **FE không gửi `tien_mat_thuc_te`.** BE: tổng kết bỏ qua phiếu CHI (`so_phieu_chi=0` cố định), nên tiền mặt hệ thống bị **thổi phồng đúng bằng số đã hoàn**. Bỏ sót `vi_dien_tu`. Đọc tổng trước khi khóa FOR UPDATE (race). Đóng ca nhiều lần không bị chặn. Lịch sử khóa sổ ở FE chỉ là state trong phiên. Khóa sổ còn bị vượt qua bởi RBAC-08 (`cashierClosings`, sửa `so_tien` phiếu đã khóa). |
| PAY-14 | Kiểu tiền và khóa dữ liệu | `Numeric(15,2)` và `Decimal`; pay/refund/SePay dùng FOR UPDATE | — | **Đủ** | |
| PAY-15 | Bệnh nhân xem hóa đơn | `GET /patient/invoices` (auth, tự giới hạn theo bệnh nhân) | `pages/user/PatientBillingPage.jsx` | **Đủ** | Không có thanh toán online. Đặc tả cũng không yêu cầu. |
| PAY-16 | Doanh thu ghi nhận theo `paid_at`, hoàn tiền làm giảm doanh thu thuần (S1 OQ-7) | `GET /admin/bi/dashboard-stats` (ADMIN), `GET /admin/dashboard-stats` | `DashboardAdminPage` dùng `/admin/dashboard-stats` | **Nghi ngờ lệch** | Chưa xác minh được hoàn tiền có được trừ khỏi doanh thu hay không. Cần kiểm tra ở bước 2. |
| PAY-17 | BHYT: cấm (S1 PO-03, GAP, LT) | — | — | **Đủ** | Không thấy luồng BHYT. |

---

## 3. Các tính năng còn lại

### 3.1 Đặt lịch

| Tính năng | Endpoint BE (Role) | FE gọi | Trạng thái | Ghi chú |
|---|---|---|---|---|
| Danh mục khoa / bác sĩ | `GET /medical/specialties`, `/medical/doctors`, `/medical/academic-degrees` (public) | Trang chủ, booking, `AppointmentFormModal`, `CheckInPage` | **Đủ** | Không ai gọi `/medical/academic-degrees`. |
| Slot động 30 phút (NVKT; GAP ghi 15 phút) | `GET /appointments/doctors/{id}/slots` (public) | `bookingService.getAvailableSlots`, `receptionService.getDoctorSlots` | **Đủ** | S2 đặt tên `/appointments/available-slots`, chỉ khác tên. |
| Đặt lịch: 409 khi trùng, không thu tiền trước, chặn khi `is_blocked_booking` | `POST /appointments` (auth), `POST /appointments/guest` (public) | `BookingWizardPage`, `receptionAction` | **Đủ** (cần test 409) | |
| Hủy ≥ 2 giờ trước giờ khám; dời lịch | `POST /appointments/{id}/cancel`, `/reschedule` (auth) | `receptionService.*` | **Nghi ngờ lệch** | Xem 1c: THU_NGAN và KTV hủy/dời được mọi lịch. LT đặt tả bằng `PATCH /reception/appointments/{id}/...`, khác về đường dẫn. |
| Xác nhận lịch, no-show (≥ 2 lần thì chặn đặt) | `POST /appointments/{id}/confirm`, `/no-show`, `POST /appointments/process-unconfirmed`, `POST /reception/process-no-shows` | `receptionAction` | **Nghi ngờ lệch** | Lỗ hổng ở `confirm` (1c). |
| Lịch của tôi | `GET /appointments/my-appointments` (auth) | `patientPortalAction` | **Đủ** | |
| Waitlist, giữ slot 15 phút | `POST /appointments/waitlist`, `GET /appointments/my-waitlist`, `POST /appointments/waitlist/{id}/accept`; `GET/DELETE /reception/waitlist`, `POST /reception/waitlist/{id}/check-in` | Chỉ phía lễ tân có gọi | **Thiếu (FE bệnh nhân)** | Cổng bệnh nhân không có màn hình waitlist. |
| `GET /appointments/doctor-shift` | auth | Không gọi | — | |

### 3.2 Tiếp đón / Hàng đợi

| Tính năng | Endpoint BE (Role) | FE gọi | Trạng thái | Ghi chú |
|---|---|---|---|---|
| Check-in lịch hẹn; walk-in (ưu tiên 2/5) | `POST /reception/check-in`, `/reception/walk-in` (`roles[LE_TAN, ADMIN]`) | `receptionService.checkIn/walkIn` | **Đủ** | LT đặt tả bằng `/reception/admission/checkin-*`, khác về đường dẫn. |
| Tạo lượt khám, đăng ký bệnh nhân, đọc QR CCCD | `POST /reception/create-encounter`, `/register-patient`, `/parse-cccd-qr` | **Không gọi** | **Thiếu (FE)** | |
| FSM hàng đợi: gọi tối đa 3 lần, tạm hoãn, reopen, close, transfer | `PATCH /reception/queue/{id}/close`, `/leave`; `POST .../postpone`, `/restore`, `/transfer`; `GET /reception/queue/{doctor_id}` | `receptionService.*` | **Đủ** | Không ai gọi SSE `GET /reception/queue/stream`. |
| Hàng đợi phía bác sĩ | `POST /clinical/queue/call-next`, `/clinical/queue/{id}/postpone` | **Không gọi.** FE chạy hàng đợi ở client rồi đồng bộ qua `PUT /clinical/workspace-state` | **Nghi ngờ lệch** | Trạng thái hàng đợi phía bác sĩ không đi qua FSM của BE. |
| Dashboard ca, trạng thái phòng, flow-board | `GET /reception/dashboard/*`, `/reception/flow-board` | `receptionService.*` | **Đủ** | |
| Hồ sơ bệnh nhân, gói khám | `GET/POST/PUT /reception/patients*`; **BE không có** `/reception/patients/{id}/packages` | `getPatientPackages` gọi route không tồn tại | **Thiếu (BE)** | Thunk liên quan hiện không được dispatch. |
| Sự cố bác sĩ vắng, chia lại hàng đợi | `/reception/incidents/*` | `receptionService.*` | **Đủ** | |
| Báo cáo, nhật ký | `GET /reception/reports/summary`, `/reception/reports/audit-logs` | `ReportsPage` → `fetchAuditLogsAsync` | **Nghi ngờ lệch** ✔ | `fetchAuditLogsAsync` dùng biến `caKham` chưa khai báo (`receptionAction.js:996`), sinh ReferenceError, nên API không bao giờ được gọi. |

### 3.3 Khám lâm sàng / EMR

| Tính năng | Endpoint BE (Role) | FE gọi | Trạng thái | Ghi chú |
|---|---|---|---|---|
| FSM lượt khám; chặn hoàn tất khi thiếu chẩn đoán chính hoặc CLS chưa xong (422) | `POST /clinical/encounters`, `/complete`, `/diagnoses` (auth + kiểm tra ở service) | `completeEncounter`. **Không gọi** `POST /clinical/encounters` và `/diagnoses` | **Nghi ngờ lệch** | Chẩn đoán đi qua `workspace-state`, cần xác minh BE có nhận chẩn đoán trước `complete` hay không. |
| Sinh hiệu (BMI, SpO2) | `POST /clinical/encounters/{id}/vitals` (auth) | **Không gọi** | **Thiếu (FE)** + lỗ hổng (1c) | |
| Khám thể lực TT32 | `GET/POST /clinical/encounters/{id}/physical-exam` | **Không gọi** | **Thiếu (FE)** | |
| Khám chuyên khoa | `GET/PUT /clinical/encounters/{id}/specialty/{dept}`, `/specialties` | Có hàm service nhưng không component nào dùng | **Thiếu (FE)** | |
| Ký số và niêm phong EMR (SHA-256, khóa) | `POST /clinical/encounters/{id}/seal-and-sign` (auth) | **Không gọi** | **Thiếu (FE)** + **lỗ hổng nghiêm trọng** (1c) | |
| Biên bản đính chính 4 mắt | `POST/GET /clinical/encounters/{id}/amendments`; `POST /clinical/amendments/{id}/approve`, `/reject`; `GET /admin/amendments` | `ExaminedHistoryTab`, `AmendmentManagementTab` | **Nghi ngờ lệch** | Người duyệt không bị giới hạn ở trưởng khoa; GET bị IDOR. |
| Lịch sử khám | `GET /clinical/patients/{id}/history`, `/clinical/my-history`, `/clinical/doctor/completed-encounters` | `PrescriptionPrintAndCopyModal`, `DoctorDashboardPage` | **Đủ** | |
| Workspace bác sĩ | `GET/PUT /clinical/workspace-state` (`roles[BAC_SI, ADMIN]`) | `ClinicalService` hydrate/persist | **Đủ** (về kỹ thuật) | Hàng đợi và encounter nằm ở `localStorage` `clinic_doctor_workspace_v1`. |
| ICD-10, thuốc, dịch vụ | `/medical/icd10`, `/medical/drugs`, `/medical/services`, `/clinical/icd10/search` | `clinicalAction` | **Đủ** | Có dữ liệu dự phòng cứng `FALLBACK_*` khi API lỗi, có thể che lỗi. |
| Phản hồi gợi ý AI | `POST /clinical/ai-feedback` | `rateAiSuggestion` | **Đủ** | |

### 3.4 Cận lâm sàng

| Tính năng | Endpoint BE (Role) | FE gọi | Trạng thái | Ghi chú |
|---|---|---|---|---|
| Chỉ định CLS từ workspace | `POST /subclinical/workspace-orders` (`roles[BAC_SI, ADMIN]`); `POST /clinical/encounters/{id}/orders` | `ClinicalService.createOrders` | **Đủ** | |
| Hàng đợi KTV, nhận ca (chặn khi chưa thu nếu `yeu_cau_thu_truoc`) | `GET /subclinical/queue`, `POST /subclinical/orders/{id}/start` (`roles[KTV, BS, ADMIN]`) | `ClinicalService` | **Đủ** (cần test luật thu trước) | Đặc tả mâu thuẫn về thời điểm thu tiền (mục 6). |
| Nhập kết quả | `POST /subclinical/orders/{id}/results` (**route trùng, xem RBAC-12**), `/lab-results`, `/imaging-result`, `PUT /clinical/orders/{id}/result` | `ClinicalService` | **Nghi ngờ lệch — nghiêm trọng** | |
| Hai vòng đời duyệt: XN và CĐHA (bác sĩ đọc phim) | `POST /subclinical/orders/{id}/approve` (`roles[KTV, ADMIN]`), `/verify` (`roles[BAC_SI, ADMIN]`) | Gọi `approve`; **không gọi `verify`** | **Nghi ngờ lệch** | CLS BR-CLS-12: CĐHA phải do bác sĩ duyệt, nhưng `approve` cho KTV. |
| File đính kèm | `POST/GET/DELETE /subclinical/orders/{id}/files*` | `ClsImageUploader`, `ResultAttachments`… | **Đủ** | |
| Hủy chỉ định, barcode, phiếu kết quả, kết quả đã trả | `/cancel`, `/generate-barcode`, `/report`, `GET /subclinical/returned-results` | Có gọi, trừ barcode | **Đủ / Thiếu (FE barcode)** | |

### 3.5 Đơn thuốc / Cổng đơn thuốc quốc gia

| Tính năng | Endpoint BE (Role) | FE gọi | Trạng thái | Ghi chú |
|---|---|---|---|---|
| Tạo → validate → ký | `POST /clinical/encounters/{id}/prescriptions` → `/clinical/prescriptions/{id}/validate` → `/sign` | `ClinicalService.signPrescription` | **Nghi ngờ lệch** | `validate` không kiểm tra quyền (1c). Dị ứng: DT chặn ký, G1 chỉ cảnh báo. |
| Sửa đơn | `PUT /clinical/prescriptions/{id}` (auth) | Không gọi | **Nghi ngờ lệch — nghiêm trọng** (1c) | |
| Ban hành, thay thế | `/issue`, `/supersede` | **Không gọi** | **Thiếu (FE)** + lỗ hổng `supersede` | |
| Gửi cổng quốc gia: Idempotency-Key, UNKNOWN_RESULT, RETRY | `/submit-gateway`, `/retry-gateway`; `POST /compliance/prescriptions/{id}/sync`, `/sync-all`; `/admin/integration/*` | `StepPrescription` → `/compliance/.../sync`. `ComplianceAndAuditPage` gọi **`syncPrescriptionToNational` / `syncAllPendingPrescriptions`, hai hàm không tồn tại** ✔ | **Nghi ngờ lệch** | TypeError lúc chạy. Hai luồng gửi cổng song song: `/clinical/.../submit-gateway` và `/compliance/.../sync`. |
| Sao chép đơn cũ | `POST /clinical/encounters/{id}/copy-prescription/{src}` | `ExamWorkstationPage` | **Nghi ngờ lệch** (IDOR đọc) | |
| Cảnh báo dị ứng | `POST /clinical/allergy-check` | Không gọi | **Nghi ngờ lệch** (IDOR) | |

### 3.6 Cổng bệnh nhân

| Tính năng | Endpoint BE | FE gọi | Trạng thái | Ghi chú |
|---|---|---|---|---|
| Hồ sơ, người thân | `GET/PUT /patient/profile`, `/patient/family-members*` | `PatientProfilePage`, `PatientDashboardPage` | **Đủ** | Không ai gọi `PUT /patient/family-members/{id}`. |
| Bệnh án, đơn thuốc, kết quả CLS (chỉ hiện kết quả `DA_DUYET` và đơn từ `DA_KY`; mỗi lần xem phải ghi log) | `/patient/medical-records`, `/prescriptions`, `/lab-results` | `patientPortalAction` | **Nghi ngờ lệch** | Cần xác minh bộ lọc trạng thái và việc ghi `nhat_ky_truy_cap_y_te` (CLS BR-CLS-15, BR-DT-15). |
| Tìm mã bệnh nhân, góp ý | `/patient/find-lost-code`, `/patient/feedback` | Có | **Đủ** | |

### 3.7 Admin / Danh mục / Nhân sự / Ca trực

| Tính năng | Endpoint BE (Role) | FE gọi | Trạng thái | Ghi chú |
|---|---|---|---|---|
| Danh mục dịch vụ / phòng / khoa (trùng thì 409, soft delete) | **Hai bộ API:** `/admin/catalog/*` (mới) và `/admin/services`, `/admin/rooms`, `/admin/departments` (legacy) | `useCatalogManagementLogic`: chỉ PUT `/admin/catalog/*` khi id là số. Thêm/xóa **chỉ ghi vào blob JSON** `/admin/catalogs/{sub}`; lỗi bị nuốt im lặng | **Nghi ngờ lệch** | Không gọi `/admin/catalog/import` và POST/DELETE `/admin/catalog/*`. |
| Giá có hiệu lực theo thời điểm (`PUT /admin/catalog/services/{id}/price`) | BE: `POST /admin/catalog/prices`, `GET /prices`, `/prices/history` | Chỉ gọi `/prices/history` | **Nghi ngờ lệch** | Method/URL khác contract S1. |
| Bác sĩ kèm CCHN | `GET/POST/PUT /admin/doctors` (`perm`) và `/admin/staff/doctors` (ADMIN) | Gọi `/admin/doctors` | **Đủ** (trùng API) | |
| Phân ca (CCHN hết hạn thì chặn), lưới tuần, roster | `POST /admin/shifts`, `GET /admin/shifts`, `/schedule-matrix`, `PUT /admin/shifts/{id}/lock`, `/admin/rosters*`, `/admin/staff/shifts` | `DoctorScheduleManagementTab` gọi **`lockDoctorShiftAdmin`, hàm không tồn tại** ✔ (đúng phải là `toggleLockShiftAdmin`). `DoctorScheduleTab` của bác sĩ gọi `/admin/shifts/schedule-matrix` nên bị **403** | **Nghi ngờ lệch** | |
| Duyệt nghỉ phép | `/admin/leaves*`, `/schedules/leaves*`, `/admin/staff/doctor-leaves*` (**3 bộ API**) | `DoctorLeaveManagementTab`. Bác sĩ xin nghỉ qua `DoctorShiftRequestModal` **chỉ lưu state cục bộ, không gọi API** | **Thiếu (FE bác sĩ)** + lỗ hổng (RBAC-03, 1c) | |
| Nghỉ đột xuất, chia lại hàng đợi | `/admin/shifts/{id}/emergency-leave`, `/reassign`, `/postpone-and-cancel` | Có service nhưng không dùng | **Thiếu (FE)** | |
| Quản lý bệnh nhân (admin) | `/admin/patients*` | `PatientManagement` ghi vào blob `patients`, **không phải bảng thật** | **Nghi ngờ lệch** | |
| Tin tức, hướng dẫn, mẫu, gói khám, liệu trình, cấu hình | `/admin/collections/{key}` (blob JSON, seed lấy từ `fe/src/services/admin/seed/clinicSeed.json`) | Các trang admin tương ứng | **Nghi ngờ lệch** | BE đọc seed nằm trong thư mục FE. Dữ liệu không đi qua bảng nghiệp vụ. |
| Reset dữ liệu demo (chỉ dev/test, S1 FR-040) | `POST /admin/reset-demo` (`_require_admin` → `SYS_ADMIN.create`; chỉ chặn khi `is_hosted`) | `AdminHeader` | **Nghi ngờ lệch** | Phụ thuộc biến `ENVIRONMENT` (AUTH-08). |
| Cấu hình AI (concepts, red flags, độ chính xác) | `/admin/ai/*` | **Không gọi** | **Thiếu (FE)** | |

### 3.8 Compliance / Audit

| Tính năng | Endpoint BE (Role) | FE gọi | Trạng thái | Ghi chú |
|---|---|---|---|---|
| Giấy phép cơ sở và CCHN bác sĩ, cảnh báo 90/60/30 ngày | `/compliance/facility-licenses*`, `/compliance/doctors/{id}/license*`, `/compliance/alerts/expiring-licenses` | **Không gọi** | **Thiếu (FE)** | |
| Dashboard compliance, xuất báo cáo | `GET /compliance/dashboard` (ADMIN), `/compliance/reports/export` | `DashboardAdminPage` gọi dashboard; không gọi export | **Thiếu (FE export)** | |
| Nhật ký truy cập dữ liệu y tế (append-only; fail-closed với thao tác nhạy cảm) | `GET /admin/audit/logs` (S1 đặt tả `/admin/audit/access-logs`), `/compliance/audit/*` | `ComplianceAndAuditPage` | **Nghi ngờ lệch** | Log bị làm bẩn qua RBAC-08. Chưa xác minh cơ chế fail-closed. |
| Trạng thái tích hợp | `/admin/integration/*`, `/compliance/gateway-ping`, `/compliance/hssk-records`, `/compliance/prescriptions` | Gọi ping, hssk, prescriptions; không gọi `/admin/integration/*` | **Đủ / Thiếu một phần** | |

### 3.9 AI triage · Thông báo · BI

| Tính năng | Endpoint BE (Role) | FE gọi | Trạng thái | Ghi chú |
|---|---|---|---|---|
| AI triage: red flag, từ khóa, RF; ngưỡng 40%; input > 1500 ký tự → 422 | `POST /ai/analyze-symptoms`, `/ai-triage/analyze` (optional auth) | `SymptomSurveyPage` | **Đủ** (cần test ngưỡng) | SP2 ghi ngưỡng 60%, mâu thuẫn. |
| Thông báo (kết quả CLS, waitlist) | `/notifications*` (5 route) | **Không FE nào gọi** | **Thiếu (FE)** | |
| BI: dashboard, xuất Excel, top bệnh/dịch vụ/thuốc | `/admin/bi/*`, `/admin/analytics/*`, `/admin/dashboard-stats`, `/admin/reports/analytics` | `DashboardAdminPage` | **Đủ** | `/admin/bi/dashboard-stats` (theo contract S1) không được gọi; FE dùng bản legacy. |

---

## 4. Danh sách FE ↔ BE không khớp (lỗi chạy thật)

| # | Vị trí FE | Lỗi | Endpoint đúng |
|---|---|---|---|
| F1 | `services/reception/*` `getPatientPackages` | Gọi `GET /reception/patients/{id}/packages`, BE không có route này | — (thiếu BE) |
| F2 | `components/admin/DoctorScheduleManagementTab.jsx:516` ✔ | `adminService.lockDoctorShiftAdmin` không tồn tại → TypeError | `toggleLockShiftAdmin` → `PUT /admin/shifts/{id}/lock` |
| F3 | `pages/admin/ComplianceAndAuditPage.jsx:315` ✔ | `syncPrescriptionToNational` không tồn tại | `syncSinglePrescriptionGateway` → `POST /compliance/prescriptions/{id}/sync` |
| F4 | `pages/admin/ComplianceAndAuditPage.jsx:359,373` ✔ | `syncAllPendingPrescriptions` không tồn tại | `syncAllPrescriptionsGateway` → `POST /compliance/prescriptions/sync-all` |
| F5 | `components/doctor/DoctorScheduleTab.jsx` | Bác sĩ gọi `/admin/shifts/schedule-matrix` → 403 | `GET /admin/staff/shifts` (staff_or_admin) hoặc thêm endpoint riêng cho bác sĩ |
| F6 | `redux/actions/reception/receptionAction.js` `updateInvoiceStatusAsync` | Gọi `/pay` nhưng thiếu `so_tien_khach_tra` → 422 | Bổ sung field |
| F7 | `pages/reception/AdministrationPage.jsx` | Nút "Duyệt hoàn tiền" gọi `/pay` | `POST /cashier/refund` `{invoice_id, so_tien_hoan, ly_do, phuong_thuc}` |
| F8 | `receptionAction.js:996` ✔ | `caKham` chưa khai báo → ReferenceError | Thêm `caKham` vào tham số |
| F9 | `components/common/VietQrModal.jsx` | Poll thấy `da_thu` lại gọi `/pay` (409). Với hóa đơn gộp `GOP-…` thì 404 lặp lại | Bỏ lần gọi `/pay` thứ hai; poll theo từng id thật |
| F10 | `useCashierPageLogic` close-shift | Không gửi `tien_mat_thuc_te` | `POST /cashier/close-shift` với `{tien_mat_thuc_te, ghi_chu}` |
| F11 | `redux/actions/user/authAction.js:75` ✔ | Bypass đăng nhập bằng token giả của tài khoản demo | Xóa |

## 5. Chức năng giả (UI không gọi API) / dữ liệu mock

- **Không gọi API, chỉ đổi state cục bộ:**
  - `DoctorShiftRequestModal` (xin nghỉ/đổi ca)
  - `DoctorEditProfileModal`
  - `DoctorCertificateModal` (chỉ hiện toast "đã gửi máy in")
  - `TasksPage` (đánh dấu sự cố)
  - `AdministrationPage` (luôn trống)
- **Ghi vào blob JSON** `/admin/collections`, `/admin/catalogs`, `/staff/collections` (seed `clinicSeed.json`), không ghi vào bảng nghiệp vụ:
  - News, Guide/QA, Templates, CorporateHealth, ServicePackages, TreatmentCourses
  - Settings, Compliance settings
  - PatientManagement
  - Danh mục khoản thu thu ngân (`catalogs.khoanThu`)
- **Dữ liệu dự phòng cứng:**
  - `FALLBACK_SERVICES`, `FALLBACK_ICD10`, `FALLBACK_DRUGS` (`ClinicalService`)
  - `DEMO_OLD_PRESCRIPTIONS` (`ClinicalRail.jsx`)
  - `LAB_REFERENCE_CATALOG` (`ParaclinicalPage.jsx`)
- **BE route có nhưng không FE nào gọi** (rút gọn):
  - Thông báo (toàn bộ)
  - Giấy phép / compliance export
  - Ký niêm phong EMR, sinh hiệu, khám thể lực, chuyên khoa
  - Ban hành / thay thế đơn
  - VietQR server, refund, shift-summary
  - Waitlist phía bệnh nhân
  - `/admin/ai/*`, `/admin/integration/*`, `/admin/staff/*` (admin_staff.py), `/admin/catalog` POST/DELETE/import
  - Hai bộ API production `/billing/*` và `/cashier/encounters/{id}/create-invoice|fee-sheet`
  - OTP, `PUT /auth/me`, SSE hàng đợi, đọc QR CCCD, `create-encounter`

## 6. Mâu thuẫn trong đặc tả (cần PO chốt trước khi sửa)

| # | Chủ đề | Mâu thuẫn |
|---|---|---|
| D1 | Danh sách vai trò | S1 (DOCTOR, CASHIER, RECEPTION_SUPERVISOR…) ≠ G1 (BAC_SI, THU_NGAN…) ≠ MTTV (4 vai trò) ≠ DT RACI (thêm Dược sĩ, Chuyên viên tuân thủ) |
| D2 | Ai được thu tiền / hoàn tiền | API: `le_tan` + `admin`. LT: lễ tân kiêm thu ngân. S1 PO-04: ADMIN **không** thu/hoàn. **Chưa tài liệu nào chỉ định người duyệt hoàn tiền.** |
| D3 | ADMIN và dữ liệu lâm sàng | S1: luôn 403. API §3: admin ghi được khám thể lực. |
| D4 | Bán thuốc | DT, LT, WF, API, G1: có. CLS §1.2 và S1 PO-04: không. |
| D5 | Thời điểm thu tiền | LT: thu 1 lần sau khám. SM, WF, API: thu trước khi làm CLS. CLS: tùy `yeu_cau_thu_truoc`. |
| D6 | Trạng thái hóa đơn | SM (`chua_thu`/`da_thu`/`da_huy`/`da_hoan_tien`) ≠ S1 (CHO_THANH_TOAN/DA_THANH_TOAN/DA_KHOA_SO) ≠ G1 (+`hoan_tien_mot_phan`). Số hóa đơn mỗi lượt khám: G1 là 1, ERD cho phép nhiều. |
| D7 | Xác nhận chuyển khoản | WF: thu ngân xác nhận thủ công. Không có đặc tả nào cho SePay/webhook, dù code đã có. |
| D8 | Trạng thái CLS | 4 phiên bản FSM khác nhau. Ai nhập kết luận CĐHA: API cho KTV, CLS BR-CLS-12 cấm KTV. |
| D9 | FSM đơn thuốc | 5 phiên bản (DT, PRJ, S1 OQ-2, CLS, G1). Dị ứng: DT chặn ký, G1 chỉ cảnh báo. |
| D10 | Thông số khác | Slot 15 hay 30 phút. Ngưỡng AI 40% hay 60%. Ca MORNING/AFTERNOON/EVENING hay SANG/CHIEU. CCHN hết hạn khi phân ca trả 400, 403/409 hay không chặn. Ưu tiên ≥80 tuổi hay >75 tuổi. |
| D11 | Kiến trúc | LT mô tả ASP.NET Core / C#; mọi tài liệu khác dùng FastAPI. |

## 7. Giới hạn của bước này

- Chưa chạy test hay app. Mọi kết luận ở trên đến từ đọc code tĩnh.
- Các dòng không có dấu ✔ đến từ quét tự động hoặc agent, cần xác minh lại khi sửa ở bước 2.
- Chưa xác minh:
  - Ánh xạ id giữa hai hệ hóa đơn `HoaDon` và `InvoiceProduction`.
  - Hoàn tiền có được trừ khỏi doanh thu BI hay không.
  - Cổng bệnh nhân có lọc kết quả CLS và đơn thuốc theo trạng thái hay không.
  - Cơ chế fail-closed của audit log.
  - Chặn khóa ADMIN cuối cùng.
- Danh sách đủ 288 route BE kèm dependency xác thực: [`.audit/routes.txt`](routes.txt), sinh tự động bằng AST từ `backend/app/routers`.
