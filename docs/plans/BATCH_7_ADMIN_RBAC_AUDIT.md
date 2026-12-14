# BATCH 7 – ADMIN + RBAC · Phase A Audit (Patch 7.0)

- Nhánh kiểm tra: `develop` @ `d21fcb2` (đã gồm Batch 4, PR #123, và Batch 5, PR #124).
- Phạm vi: Admin đăng nhập → Dashboard → Nhân sự, bác sĩ, lịch trực → Danh mục, giá, cấu hình → Giám sát, nhật ký; kiểm quyền 6 vai trò PATIENT, RECEPTIONIST, DOCTOR, TECHNICIAN, CASHIER, ADMIN trên toàn bộ API.
- Cách làm: đọc code backend + frontend (chỉ đọc). Bảng route × vai trò dựng bằng script đọc router FastAPI, không làm tay. Bảy lỗi nghi ngờ được tái hiện bằng một file pytest tạm đặt **ngoài repo**, chạy trên DB riêng `clinic_b7`. Chưa sửa dòng code nào.
- Song song: Batch 6 (thu ngân, hóa đơn, cổng bệnh nhân) đang audit trong cùng thư mục. Phase B của Batch 7 cắt nhánh **sau khi Batch 6 merge**. Các mục nằm ở router/màn hình thu ngân được đánh dấu **[chờ Batch 6]**.
- **Lễ tân và Thu ngân là một** trong nghiệp vụ (bổ sung của người dùng). Vì vậy việc "kiểm 6 vai trò" của kế hoạch thực chất là **5 nhóm nghiệp vụ**: Bệnh nhân, Lễ tân–Thu ngân, Bác sĩ, KTV, Admin. Trong code vẫn là hai vai trò `le_tan` và `thu_ngan`. Báo cáo coi một route thu ngân chặn `le_tan`, hoặc FE ẩn thao tác thu ngân với lễ tân, là lỗi. Kết quả đối chiếu ở mục 2.4; việc có gộp hai vai trò trong code hay không đưa vào câu hỏi 9 cho PO.
- PR đang mở cần tránh: #121 (`PatientBanner`, `QueuePanel`, `WorkstationEmptyState`, `WorkstationHeaderBar`, `examHelpers.js`). Batch 7 không cần đụng các file này.

---

## 1. Baseline

Số liệu đo hôm nay trên đúng commit `d21fcb2`, dùng lại, không chạy lại:

| Hạng mục | Kết quả |
|---|---|
| Backend toàn bộ (DB PostgreSQL mới, Python 3.11, 9m29s) | 918 passed, 11 skipped, 0 failed |
| `ruff check app tests` | pass |
| FE `npm test` | 179/179 |
| FE `npm run lint` | 0 lỗi, 168 cảnh báo |
| FE `npm run build` | pass |
| E2E 01–08 | 7/8, chỉ spec 03 (thu ngân) fail, lỗi có từ trước |
| CI và deploy VPS của `d21fcb2` | xanh |

Tái hiện riêng cho Batch 7 (file tạm `D:\dowload\tailieu\.verify-env\b7\test_b7_repro.py`, DB `clinic_b7`): **7/7 test pass, tức cả 7 lỗi đều xảy ra thật** (R1–R7 dẫn ở mục 3).

Test hiện có xanh nhưng không bắt được các lỗi dưới đây. Có test còn đang khẳng định hành vi lỗi: `tests/test_admin_sync_service.py:17` kiểm việc đồng bộ JSON sang bảng thật cho `patients`, `appointments`, `registrations`, `paraclinicalTasks` (chính là đường ghi sai bệnh nhân ở P0-1).

---

## 2. Bản đồ luồng thực tế (FE → BE)

### 2.1 Hai lớp dữ liệu quản trị

Màn hình Admin dùng hai nguồn khác nhau:

1. **API quan hệ (bảng thật):** `/admin/catalog/*`, `/admin/staff`, `/admin/doctors`, `/admin/accounts/*`, `/admin/shifts`, `/admin/rosters`, `/admin/leaves`, `/admin/rbac/*`, `/admin/dashboard-stats`, `/admin/analytics/*`, `/admin/audit/logs`, `/compliance/*`.
2. **Kho JSON "BFF"** (bảng `he_thong_trang_thai_bff`, mỗi khóa một khối JSON): `GET /admin/bootstrap` (Admin) hoặc `GET /staff/bootstrap` (nhân viên khác); ghi qua `PUT /admin/collections/{key}`, `PUT /admin/catalogs/{subKey}`, `PUT /staff/collections/{key}`. Khối JSON khởi tạo từ `fe/src/services/admin/seed/clinicSeed.json`. Khi ghi, backend **đồng bộ ngược** một số khóa sang bảng thật (`admin_sync_service.py:239-264`).

### 2.2 Theo màn hình

| Màn hình Admin | FE gọi | Backend | Nguồn dữ liệu |
|---|---|---|---|
| Dashboard (`/admin`, `/admin/bao-cao`) | `/admin/dashboard-stats`, `/compliance/dashboard`, `/admin/analytics/*`, `/admin/audit/logs`, `/admin/bootstrap` | `admin_analytics_service.get_dashboard_stats` | KPI từ DB thật; doanh thu là **ước tính** (P1-3); khi API lỗi hoặc rỗng thì lùi về JSON |
| Nhân sự, CCHN (`/admin/nhan-vien`) | `/admin/staff`, `/admin/doctors`, `/admin/staff/{id}/account`, `/admin/accounts/{id}/status`, `/reset-password` | `admin_staff_service`, `admin_doctor_service` | Bảng thật |
| Phân lịch, nghỉ phép | `/admin/shifts*`, `/admin/rosters*`, `/admin/leaves*` (lỗi thì gọi lại `/schedules/leaves*`) | `shift_schedule_service`, `roster_leave_service` | Bảng thật |
| Ma trận phân quyền (`/admin/phan-quyen`) | `GET/PUT /admin/rbac/roles` | `admin_rbac_service` → bảng `vai_tro_quyen` | Bảng thật, nhưng chỉ tác động một phần (P1-1) |
| Danh mục (`/admin/danh-muc/*`) | Đọc `/admin/catalog/*`; ghi **cả** `PUT /admin/catalogs/{subKey}` (JSON + đồng bộ) **và** `/admin/catalog/*` | `admin_catalog_service` + `admin_sync_service` | Hai đường ghi song song (P0-4, P1-4) |
| Cấu hình phòng khám (`/admin/cai-dat`) | `PUT /admin/collections/clinicSettings` | Chỉ lưu JSON (+ giấy phép cơ sở) | JSON; công tắc không có hiệu lực (P1-6) |
| Tuân thủ, kiểm toán (`/admin/tuan-thu`) | `/compliance/*`, `/admin/audit/logs`; lùi về JSON `auditLogs` | `audit_trail_service`, `compliance_gateway_service` | Tab AUDIT thật nếu có dữ liệu, nếu không hiện JSON (P1-7) |
| Duyệt đính chính | `/admin/amendments`, `/clinical/amendments/{id}/approve` | `clinical_amendment_service` | Bảng thật, chỉ Admin (Batch 5) |
| Gói dịch vụ, liệu trình, khám đoàn, tin tức, hướng dẫn, mẫu in | `PUT /admin/collections/{key}` | Chỉ JSON; gói và liệu trình còn ghi sang bảng thật **vào bệnh nhân đầu tiên** | Mô phỏng (P0-1, P2) |
| Bệnh nhân (`/admin/benh-nhan`) | Trang của lễ tân (`PatientsPage`) | API lễ tân | Không có thao tác quản trị bệnh nhân (P1-9) |

### 2.3 Bảng route × vai trò (sinh bằng script)

- Script: `D:\dowload\tailieu\.verify-env\b7\routes.py` (duyệt `app.routes`, kể cả router được include lười của FastAPI 0.162, và đọc closure của `require_roles`/`require_permission`) và `matrix.py`.
- Kết quả đầy đủ 291 route `/api/v1` × 6 vai trò: `D:\dowload\tailieu\.verify-env\b7\route_role_matrix.csv`.

| Kiểu guard ở tầng router | Số route | Ghi chú |
|---|---|---|
| `require_roles([...])` | 74 | reception, cashier, subclinical, billing, staff, một phần clinical |
| Guard riêng chỉ Admin (`require_admin`, `_require_admin` của từng router) | 46 | `/admin/catalog`, `/admin/staff/*`, `/admin/audit`, `/admin/integration`, `/admin/bi`, một phần compliance và schedule |
| `_require_admin` của `legacy_admin.py` (**Admin hoặc ma trận động**) | 54 | `/admin/*` cũ: phòng, dịch vụ, ca, roster, nghỉ, AI, báo cáo, bệnh nhân, bootstrap, collections |
| `require_permission("ROLE_RBAC.*")` (**chỉ ma trận, không loại bệnh nhân**) | 9 | `/admin/staff`, `/admin/doctors`, `/admin/accounts/*` |
| Chỉ nhân viên (`_require_staff`, `_require_staff_or_admin`) / Admin + lễ tân | 11 / 1 | compliance, schedule, `/admin/staff/shifts|doctor-leaves` |
| Chỉ cần đăng nhập, vai trò kiểm trong service | 74 | clinical 34, appointment 11, patient 10, compliance 5, notification 5, auth 5, ai-triage 2, reception 1, subclinical 1. Khớp trần của `test_architecture_guardrails.py:26-35` |
| Công khai | 22 | auth, `/medical/*` (tra cứu), slot, đặt lịch khách, webhook có token/HMAC |

Ma trận mặc định (`admin_rbac_service.py:20-52`) mở thêm các route `/admin/*` cũ cho vai trò khác Admin:

| Route | DOCTOR | RECEPTIONIST | TECHNICIAN, CASHIER, PATIENT |
|---|---|---|---|
| `GET /admin/shifts`, `/shifts/schedule-matrix`, `/rosters`, `/leaves`, `/leaves/{id}/affected-bookings` | ✔ | ✔ | ✘ |
| **`POST /admin/shifts`**, **`POST /admin/rosters`** | **✔ (P0-2)** | ✘ | ✘ |
| `GET /admin/patients`, `/admin/patients/{id}` | ✔ (P1-8) | ✔ (P1-8) | ✘ |
| Mọi route khác dưới `/admin/*` | ✘ | ✘ | ✘ |

### 2.4 Lễ tân và Thu ngân: một nhóm nghiệp vụ, hai vai trò trong code

| Lớp | `le_tan` | `thu_ngan` | Kết luận |
|---|---|---|---|
| Route thu ngân/billing (`cashier_role_guard`, `routers/cashier.py:42` (sau Batch 6; trước là :39), `routers/billing.py:24`) | 17/17 cashier, 4/4 billing | 17/17, 4/4 | **Không có route thu ngân nào chặn lễ tân** **[chờ Batch 6]** |
| Route tiếp đón (`routers/reception.py:57-59`) | 34/34 | 16/34 | 18 route ghi (check-in, walk-in, tạo/sửa bệnh nhân, hàng đợi, sự cố, no-show, waitlist) chặn tài khoản `thu_ngan` |
| Lịch hẹn, kiểm trong service (`booking_service.py:115-133`, `waitlist_service.py:101`, `appointment.py:266`) | hủy, đổi, xác nhận, đặt hộ, no-show, xử lý lịch chưa xác nhận | bị 403 | Tài khoản `thu_ngan` không làm được việc lễ tân |
| `/staff/collections` (`staff_portal_service.py:10-21`) | đọc/ghi `patients`, `appointments`, `registrations`, `vouchers`, `servicePackageRegistrations` | đọc thêm `cashierClosings`, ghi `vouchers`, `cashierClosings` | Lệch nhau, nhưng cả hai sẽ bị chặn ghi theo đề xuất 7.3a |
| Ma trận mặc định (`admin_rbac_service.py:20-52`) | không có `CASHIER_BILLING` | có `CASHIER_BILLING` | Trang ma trận hiện lễ tân **không** có quyền thu ngân, trái với thực tế backend (thêm một ví dụ cho P1-1) |
| FE route (`portalAccess.js:48-53`, `STAFF_PAGE_ROLES`) | mọi trang `/reception/*`, có `/reception/cashier` | chỉ `dashboard`, `cashier`, `billing-audit`, `administration`, `reports` | **FE không ẩn thao tác thu ngân với lễ tân**; nhãn vai trò `le_tan` trên FE đã là "Lễ tân – Thu ngân" (`staffRoles.js:22-23`) |
| Quản trị nhân sự | Admin chọn được loại "Lễ tân" | Admin chọn được loại "Thu ngân" riêng (`AdminStaffManagementTab.jsx:15-19`; `schemas/admin.py` `StaffAdminCreateRequest.loai_nhan_vien`; `admin_staff_service.py:157`) | Hệ thống vẫn cho tạo tài khoản Thu ngân tách riêng; dữ liệu demo có hai tài khoản `letan.demo` và `thungan.demo` (`scripts/seed_demo.py:27-29`), E2E spec 03 dùng tài khoản thu ngân |
| Dashboard Admin | — | — | Không đếm nhân sự theo vai trò; chỉ có hai thẻ liên kết "Lễ tân, tiếp đón" và "Thu ngân viện phí" trỏ tới hai trang khác nhau (`DashboardAdminPage.jsx:24-53`). Không sai số liệu |

Tóm lại: theo hướng "lễ tân làm được việc thu ngân" thì code đã đúng ở cả backend lẫn FE. Chỗ lệch là tài khoản `thu_ngan` riêng thiếu chức năng lễ tân, và màn hình quản trị vẫn coi Thu ngân là một vai trò tách biệt. Không tự kết luận phải gộp: xem câu 9.

---

## 3. Kết quả audit

### 3.1 P0 — leo quyền, ghi sai bệnh nhân, ghi sai tiền, API ghi dữ liệu với guard sai

| # | Lỗi | Bằng chứng | Tái hiện |
|---|---|---|---|
| P0-1 | **Kho JSON ghi ngược vào bảng thật, sai bệnh nhân và vượt mọi quy tắc nghiệp vụ.** `PUT /staff/collections/{key}` cho Lễ tân ghi `patients`, `appointments`, `registrations`, `servicePackageRegistrations`; Bác sĩ ghi `registrations`, `paraclinicalTasks`, `treatmentCourses`; KTV ghi `paraclinicalTasks` (`staff_portal_service.py:16-21`). FE **không** gọi route này cho vai trò nào ngoài Admin, nên đây là bề mặt chỉ dùng được bằng gọi API trực tiếp. Hậu quả: (a) đổi trạng thái, ngày, giờ của **bất kỳ** lịch hẹn nào theo `maLH`/`appointmentId`, kể cả đặt "Kết thúc khám" khi chưa khám; trạng thái không nhận diện được thì đặt lại thành `da_xac_nhan` (`admin_sync_service.py:325-379`, dòng 343, 365); mã mới thì **tạo lịch hẹn cho bệnh nhân đầu tiên trong DB** (dòng 352). (b) Ghi đè dị ứng thuốc của bệnh nhân bất kỳ (dòng 321), tạo bệnh nhân với nhóm máu `O+`, dị ứng `Không`, ngày sinh 1990-01-01 bịa (dòng 287-310). Dữ liệu dị ứng này chính là nguồn của cảnh báo dị ứng Batch 5. (c) `registrations` ghi sinh hiệu bịa (168 cm, 62 kg…) vào **lượt khám đầu tiên** trong DB (dòng 430-453). (d) `paraclinicalTasks` tạo tới 5 chỉ định CLS ở trạng thái `da_co_ket_qua` với kết quả "Kết quả bình thường" vào **lượt khám đầu tiên**, đi vòng qua tiếp nhận/duyệt của Batch 4 (dòng 471-492). (e) Màn hình Admin "Gói dịch vụ" và "Liệu trình" (dùng qua UI thật) ghi `DangKyGoiKham`/`LieuTrinhDieuTri` vào **bệnh nhân đầu tiên** và bác sĩ đầu tiên (dòng 510-570); mã gói lấy từ `hash()` ngẫu nhiên theo tiến trình (dòng 495) nên mỗi lần khởi động lại sinh gói trùng. Hai bảng này hiện không có chỗ nào đọc, nên (e) là dữ liệu sai nằm im. "Đầu tiên" = `select(...).first()` không sắp xếp (`ensure_default_entities`, dòng 157-215) | `routers/staff.py:13, 30-40`; `staff_portal_service.py:142-150`; `bff_admin_service.py:223-247`; `admin_sync_service.py` các dòng nêu bên trái | **R2**: Lễ tân `PUT /staff/collections/appointments` với `maLH` của lịch bệnh nhân B, `trangThai:"Đã hủy"`, `ngayDatLich:"2020-01-01 07:00"` → 200; lịch của B bị hủy và dời về 2020; mục mã mới tạo lịch cho bệnh nhân id 1 (A). **R7**: Lễ tân ghi `patients` với `diUng:"Không"` → dị ứng "Penicillin" của B thành "Không". **R3**: KTV ghi `paraclinicalTasks` → chỉ định `da_co_ket_qua` "Bình thường" xuất hiện trên lượt khám đầu tiên |
| P0-2 | **Bác sĩ tạo ca trực và mẫu lịch cho bác sĩ khác.** Ma trận mặc định cấp `SHIFT_SCHEDULING.create` cho Bác sĩ (`admin_rbac_service.py:20-30`); `_require_admin` của `legacy_admin.py` cho qua mọi endpoint không nằm trong `_ADMIN_ONLY_ENDPOINTS` (dòng 72-86, 89-127). `create_shift` và `create_roster_template` không có trong danh sách đó và service không kiểm `bac_si_id` có phải của người gọi không (`shift_schedule_service.py:173`, `roster_leave_service.py:158`). Ca mới mở thêm slot đặt lịch công khai cho bác sĩ kia | `legacy_admin.py:280-296, 529-545` | **R1**: Bác sĩ X `POST /admin/shifts {bac_si_id: Y}` → 201 "Phân ca làm việc cho bác sĩ thành công!"; `POST /admin/rosters {bac_si_id: Y}` → 201 |
| P0-3 | **Ma trận phân quyền cho phép cấp quyền dẫn tới chiếm tài khoản Admin.** 9 route nhân sự/tài khoản dùng `require_permission("ROLE_RBAC.*")` (`legacy_admin.py:144-234`): Admin luôn qua, vai trò khác qua nếu ma trận có mã quyền, **kể cả Bệnh nhân** (`dependencies.py:81-113` không loại bệnh nhân, khác `_require_admin` dòng 96). Chỉ cần Admin tick ô "Sửa" ở phân hệ "Phân quyền & tài khoản" cho Lễ tân (hoặc Bệnh nhân) trên giao diện, vai trò đó gọi được `POST /admin/accounts/{id}/reset-password` cho **tài khoản Admin**, `PATCH /accounts/{id}/status` để khóa người khác, tạo bác sĩ có tài khoản. Giao diện không cảnh báo gì | `legacy_admin.py:177-193`; `admin_staff_service.py:200-207` (không chặn đổi mật khẩu Admin); `RolePermissionPage.jsx:88-101` | **R5**: Admin lưu `["RECEPTION.view","ROLE_RBAC.update"]` cho `le_tan` → Lễ tân `POST /admin/accounts/{id_admin}/reset-password` → 200 "Đã đặt lại mật khẩu" |
| P0-4 | **Lưu danh mục dịch vụ ghi sai giá hàng loạt.** Mỗi lần lưu một dịch vụ, FE gửi **toàn bộ** danh sách qua `PUT /admin/catalogs/dichVu` (`useCatalogManagementLogic.js:511-532`); backend ghi lại giá của **mọi** dịch vụ bằng `giaDV or donGia or 150000` (`admin_sync_service.py:641-668`, dòng 647). Dịch vụ giá 0 (miễn phí) bị đổi thành 150.000 đ, kể cả ngay lúc tạo; giá lẻ bị cắt phần thập phân (projection ép `int`, `admin_projection_service.py:422`); không ghi lịch sử giá (đường `/admin/catalog/prices` có lịch sử bị bỏ qua); hai Admin lưu cùng lúc thì người sau ghi đè giá người trước | xem bên trái | **R6**: tạo dịch vụ `don_gia=0` và một dịch vụ khác; Admin đổi tên dịch vụ khác rồi lưu → dịch vụ miễn phí thành 150000.00 |

### 3.2 P1 — sai dữ liệu, báo thành công giả, hỏng luồng chính

| # | Lỗi | Bằng chứng |
|---|---|---|
| P1-1 | **Ma trận `vai_tro_quyen` tạo cảm giác có hiệu lực trên toàn hệ thống.** Trang "Ma trận phân quyền (23 module)" lưu vào DB và báo "Đã lưu ma trận quyền …". Thực tế ma trận chỉ được đọc ở `_require_admin` của `legacy_admin.py` và 9 route `require_permission`, tức chỉ 7/23 phân hệ (SYS_ADMIN, PATIENT_MGT, SHIFT_SCHEDULING, CATALOG_MANAGEMENT, ROLE_RBAC, AI_TRIAGE_CONFIG, ANALYTICS_REPORTS) và chỉ trên route `/api/v1/admin/*` cũ, ánh xạ theo chuỗi con của URL (`legacy_admin.py:106-119`). 16 phân hệ còn lại (Khám bệnh, Kê đơn, Thu ngân, Tiếp đón, CLS…) bỏ tick hay tick đều không đổi gì, vì các router đó dùng `require_roles` cố định. Trên giao diện không có chữ nào nói điều này | `RolePermissionPage.jsx:88-101`; `dependencies.py:71-113`; `legacy_admin.py:89-127` |
| P1-2 | Bỏ hết quyền của một vai trò rồi lưu → báo thành công, nhưng lần đọc sau quyền mặc định tự quay lại (`_ensure_catalog` gieo lại mặc định khi vai trò có 0 quyền) | `admin_rbac_service.py:83-97`. **R4**: lưu `[]` cho `bac_si` → 200 `permission_codes: []`; `GET /admin/rbac/roles` ngay sau trả lại 12 quyền mặc định |
| P1-3 | **"Doanh thu" trên Dashboard không phải tiền đã thu.** `tong_doanh_thu = max(ước tính, đã thu)`, trong đó ước tính = giá khám mặc định của bác sĩ × mọi lịch hẹn chưa hủy (kể cả chưa đến) + giá mọi chỉ định CLS chưa hủy. FE hiển thị "Doanh thu (7 ngày gần nhất)" ở hai tab. Tên trường còn là `tong_doanh_thu_trong_ngay` dù lọc theo khoảng ngày. **[chờ Batch 6]** cho định nghĩa "đã thu" theo trạng thái hóa đơn | `admin_analytics_service.py:142-207, 231`; `DashboardAdminPage.jsx:499, 687` |
| P1-4 | **Lưu danh mục báo thành công giả.** Sau khi gửi JSON (không `await`), FE gọi API thật `/admin/catalog/services|departments|rooms` trong `try {} catch {}` rỗng rồi luôn hiện "Đã lưu dữ liệu danh mục thành công". Bản ghi mới (id chưa là số) chỉ đi qua đường JSON + đồng bộ của P0-4 | `useCatalogManagementLogic.js:511-573` (dòng 548, 569, 573) |
| P1-5 | **Xuất bảng giá dịch vụ hiện số liệu bịa.** FE chờ khóa `danh_sach_dich_vu` nhưng `/admin/services/export` trả `danh_muc`, nên luôn rơi vào nhánh tự sinh: "số lượng đã làm" = `12 + idx*5`, "doanh thu tích lũy" = giá × số đó; modal còn cộng tổng doanh thu từ số bịa này | `useCatalogManagementLogic.js:189-208`; `schemas/admin.py:558-561`; `ExportServiceModal.jsx:20, 114` |
| P1-6 | **Cấu hình phòng khám lưu được nhưng không có hiệu lực.** Ba công tắc "Bắt buộc ICD-10", "Thu tiền trước CLS", "Tự động khóa sổ sau giờ" không được backend hay FE nào đọc. Các ô "Chữ ký số: VNPT SmartCA HSM (Đã kích hoạt cho 04 Bác sĩ)", "Hóa đơn điện tử: MISA meInvoice…" là chữ tự do mặc định, trông như trạng thái tích hợp thật. Ô tài khoản ngân hàng (`bankInfo`) sửa được và đi thẳng vào QR ở màn hình thu ngân, trong khi đối soát SePay dùng tài khoản trong biến môi trường **[chờ Batch 6]** | `SettingClinicPage.jsx:57-64, 126-160`; `CashierManagementPage.jsx:405-408`; `staff_portal_service.py:123-128` |
| P1-7 | **Nhật ký kiểm toán lẫn dữ liệu giả.** Khi `/admin/audit/logs` lỗi hoặc rỗng, Dashboard ("Hoạt động gần đây") và tab AUDIT (kể cả file Excel "HỒ SƠ THANH TRA Y TẾ") lùi về JSON `auditLogs`: ở môi trường không hosted là 4 dòng seed giả ("Ký số đơn thuốc… TT 26/2025"); ở mọi môi trường, mỗi lần Admin lưu danh mục/cấu hình lại chèn một dòng với người thực hiện mặc định "BS.CKII Nguyễn Minh Hoàng", IP `127.0.0.1`, `ketQua` do client gửi. Ngược lại, các thao tác nhạy cảm thật (đổi ma trận quyền, khóa/mở tài khoản, đặt lại mật khẩu) **không** ghi vào bảng nhật ký thật `nhat_ky_truy_cap_du_lieu_y_te` | `admin_sync_service.py:130-155` (dòng 145); `DashboardAdminPage.jsx:1006`; `ComplianceAndAuditPage.jsx:161, 518`; `admin_rbac_service.py`, `admin_staff_service.py` không gọi `log_access` |
| P1-8 | Bác sĩ và Lễ tân đọc được **toàn bộ danh bạ bệnh nhân** (họ tên, SĐT, email, CCCD, ngày sinh) và chi tiết từng người (tiền sử, dị ứng, lịch sử đặt khám) qua `GET /admin/patients`, `/admin/patients/{id}` nhờ quyền mặc định `PATIENT_MGT.view`. FE không dùng hai route này cho hai vai trò đó (lễ tân tra cứu qua API riêng của tiếp đón) | `legacy_admin.py:869-894`; `admin_rbac_service.py:20-35`. R1 in: Bác sĩ `GET /admin/patients` → 200 |
| P1-9 | **Admin không quản lý được bệnh nhân từ giao diện.** `/admin/benh-nhan` mở trang tra cứu của lễ tân; không có thao tác mở khóa đặt lịch hay chỉnh điểm tín nhiệm dù API `PUT /admin/patients/{id}/status` đã có. `PatientManagementPage.jsx` không có route nào trỏ tới (code chết) và nếu dùng sẽ ghi vào JSON `patients` (đường P0-1) | `App.jsx:154-155`; `legacy_admin.py:895-922`; `PatientManagementPage.jsx:132-150` |

### 3.3 P2 — đề xuất chấp nhận giới hạn

- 74 route "chỉ cần đăng nhập" kiểm vai trò trong service (đã bị `test_architecture_guardrails.py` chặn tăng). Đã soát nhóm appointment, compliance, reception, notification: có kiểm vai trò/sở hữu trong service. Không chuyển hàng loạt sang `require_roles` ở MVP.
- `POST /compliance/audit/log`: mọi nhân viên ghi được dòng "truy cập" tùy ý cho bệnh nhân bất kỳ (người ghi được lưu đúng). Bác sĩ nào cũng xem được nhật ký truy cập của bệnh nhân bất kỳ (`compliance.py:219-266`).
- Ma trận thứ hai trong JSON (`GET/PUT /admin/staff/roles`) không nơi nào dùng; `PUT /admin/staff/staff` luôn trả 400 (`admin_staff.py:202-263`). Code chết.
- FE quản lý nghỉ phép: lỗi nghiệp vụ ở `/admin/leaves*` (409, 422) cũng kích hoạt gọi lại `/schedules/leaves*`, nên một thao tác có thể gửi hai lần và hiện lỗi thứ hai (`AdminService.js:518-596`).
- Dashboard lùi về số đếm từ JSON khi API lỗi (`DashboardAdminPage.jsx:447` và các ô cùng kiểu); "Cơ cấu chuyên khoa" dùng toàn bộ lượt đăng ký khi khoảng ngày rỗng nhưng vẫn ghi nhãn khoảng ngày (dòng 316-336); "Bác sĩ đang làm việc" thực ra là số bác sĩ đang hoạt động, không phải đang trong ca.
- `clinicSeed.json` (đóng gói vào FE) có `authSeed` với `admin@clinic-ai.vn` / `password123`; bootstrap ngoài môi trường hosted cũng trả khối này. Mật khẩu chỉ tồn tại khi chạy `scripts/seed_data.py` ở máy dev; bản demo dùng `DEMO_PASSWORD`.
- Các trang Tin tức, Hướng dẫn/Hỏi đáp, Mẫu in, Khám đoàn, Gói dịch vụ, Liệu trình chạy hoàn toàn trên JSON, không có luồng nghiệp vụ thật phía sau. Thuộc phạm vi dọn của Batch 8.
- `GET /patient/profile` bị script xếp "công khai" vì guard nằm trong hàm phụ thuộc tự viết (`patient.py:26-32`); thực tế vẫn đòi token.

### 3.4 Điểm đã ổn

- Toàn bộ router quản trị mới (`/admin/catalog`, `/admin/staff/*`, `/admin/audit`, `/admin/integration`, `/admin/bi`) chỉ cho Admin. `GET/PUT /admin/rbac/*` chỉ Admin. Không xóa được quyền của vai trò Admin.
- Không khóa được Admin cuối cùng; khóa tài khoản thu hồi refresh token và chặn ngay access token (`ensure_account_active`); ngừng hồ sơ nhân viên tự khóa tài khoản; CCHN hết hạn tự đưa bác sĩ về không hoạt động. API tạo nhân viên chỉ nhận LE_TAN, THU_NGAN, KY_THUAT_VIEN, không tạo được Admin qua đường này.
- Tạo/duyệt/hủy nghỉ phép, khóa ca, ca khẩn cấp, sinh ca từ roster, cập nhật trạng thái bệnh nhân, `collections`, `catalogs`, `reset-demo` chỉ Admin. `reset-demo` bị chặn trên môi trường hosted.
- Lễ tân làm được mọi việc thu ngân: mọi route thu ngân/billing cho `le_tan`, FE cho lễ tân vào `/reception/cashier`, không có nút thu ngân nào bị ẩn với lễ tân (mục 2.4). Việc lễ tân hủy hóa đơn, hoàn tiền (`routers/cashier.py:42` (sau Batch 6; trước là :39)) trước đây được nêu là điểm cần xem; với "lễ tân và thu ngân là một" thì đây là hành vi đúng. Riêng việc hoàn tiền không cần người duyệt đưa vào câu 8 **[chờ Batch 6]**.
- FE chặn route theo vai trò ở cả `ProtectedRoute` và sidebar (`utils/route/portalAccess.js`): bác sĩ, KTV, thu ngân, lễ tân không mở được trang quản trị nào dưới `/admin/*` hay `/staff/{permissions,settings,catalogs,compliance,dashboard,...}`. Quyết định Batch 4 (bác sĩ không vào bàn KTV) và Batch 5 (chỉ Admin duyệt đính chính) giữ nguyên.
- Không thấy secrets đi xuống FE: SePay API key/webhook token, `PAYMENT_WEBHOOK_SECRET`, SMTP, Cloudinary chỉ dùng phía server. `/staff/bootstrap` lọc `clinicSettings` theo danh sách trắng và chỉ trả 4 trường công khai của tài khoản ngân hàng. FE chỉ đọc `VITE_API_URL`, `VITE_DEMO_MODE`.
- Bootstrap trên môi trường hosted xóa các khối seed giả (bệnh nhân, lịch hẹn, phiếu thu, nhật ký…); bệnh nhân, lịch hẹn, nhân sự, danh mục, phiếu thu được chiếu từ bảng thật.
- KPI Dashboard (lịch hẹn, tiếp nhận, đang khám, hoàn tất, hủy, no-show, thời gian chờ, bác sĩ, chuyên khoa, công suất buồng, bệnh án đã khóa, đính chính) và các báo cáo top bệnh/dịch vụ/thuốc/hiệu suất bác sĩ/tải phòng đều truy vấn DB thật theo khoảng ngày.
- Tab nhật ký AUDIT đọc bảng thật có phân trang khi có dữ liệu; middleware PHI ghi truy cập các route lâm sàng.
- Quản lý nhân sự, tài khoản, bác sĩ, ca trực, nghỉ phép trên giao diện đều đi API thật và hiện đúng lỗi từ server.

---

## 4. Đề xuất Phase B (tối thiểu, không migration, cắt nhánh sau khi Batch 6 merge)

| Patch | Việc sửa | Test kèm |
|---|---|---|
| 7.3a Khóa kho JSON | (a) `PUT /staff/collections/*`: bỏ quyền ghi của mọi vai trò không phải Admin (FE không dùng). (b) `bff_admin_service.update_collection` ngừng đồng bộ sang bảng thật cho `patients`, `appointments`, `registrations`, `paraclinicalTasks`, `servicePackageRegistrations`, `treatmentCourses` (giữ JSON để các trang mô phỏng còn chạy; `templates`, `newsArticles`, `clinicSettings` giữ nguyên). Sửa `tests/test_admin_sync_service.py:17` cho khớp. Phần `vouchers`, `cashierClosings` (thu ngân ghi JSON, `test_staff_portal_rbac.py:83`) **[chờ Batch 6]** | Lễ tân/Bác sĩ/KTV ghi `appointments`, `patients`, `registrations`, `paraclinicalTasks` → 403; Admin ghi `appointments` không đổi `lich_kham` |
| 7.3b Route `/admin/*` cũ | (a) Thêm `create_shift`, `create_roster_template`, `update_roster_template`, `delete_roster_template` vào `_ADMIN_ONLY_ENDPOINTS`; giữ quyền **xem** lịch cho Bác sĩ/Lễ tân (`test_doctor_can_read_schedule_matrix` vẫn đúng). (b) 9 route nhân sự/tài khoản đổi `require_permission(...)` → chỉ Admin. (c) `/admin/patients*` chỉ Admin (theo quyết định PO, câu 2) | Bác sĩ `POST /admin/shifts|rosters` → 403; Lễ tân có `ROLE_RBAC.update` trong ma trận vẫn 403 khi đặt lại mật khẩu Admin; Bác sĩ `GET /admin/patients` → 403; Bác sĩ vẫn `GET /admin/shifts/schedule-matrix` → 200 |
| 7.3c Ma trận `vai_tro_quyen` | Theo quyết định PO (câu 1). Đề xuất: trang ma trận thành **chỉ đọc**, gắn nhãn "Bảng tham khảo. Quyền thực tế do hệ thống áp cố định theo vai trò", bỏ nút lưu; `_require_admin` của `legacy_admin.py` không tra ma trận nữa mà dùng danh sách cố định (Admin + các GET lịch cho Bác sĩ/Lễ tân). Hết luôn lỗi P1-2. Không xóa bảng, không migration | Bỏ quyền trong bảng `vai_tro_quyen` không đổi kết quả của bất kỳ route nào |
| 7.4 Danh mục & cấu hình | (a) Lưu dịch vụ/khoa/phòng chỉ qua `/admin/catalog/*` (có lịch sử giá), không còn gửi cả danh sách qua `PUT /admin/catalogs/dichVu|khoaPhong|chuyenKhoa`; `_sync_catalog_dich_vu` không còn mặc định 150000 khi giá là 0. (b) Bỏ `catch {}` rỗng, chỉ báo thành công khi API trả 2xx. (c) Modal xuất bảng giá đọc `danh_muc`, bỏ số lượng/doanh thu tự sinh (ẩn hai cột). (d) Cấu hình phòng khám: ẩn 3 công tắc không hiệu lực; các ô liên thông thành "thông tin hiển thị", bỏ chữ "Đã kích hoạt". (e) `bankInfo` **[chờ Batch 6]** theo quyết định câu 5 | Dịch vụ giá 0 lưu xong vẫn 0; đổi giá tạo một dòng lịch sử; API lỗi → FE báo lỗi |
| 7.1 Dashboard | (a) Thẻ "Doanh thu" chỉ hiện tiền đã thu (hóa đơn đã thu trong khoảng ngày), ước tính tách thành dòng phụ ghi rõ "Dự kiến" **[chờ Batch 6]** cho định nghĩa trạng thái hóa đơn. (b) Bỏ lùi về JSON khi API lỗi: hiện "Không tải được số liệu". (c) "Cơ cấu chuyên khoa" chỉ đếm trong khoảng ngày; đổi nhãn "Bác sĩ đang hoạt động" | Hóa đơn chưa thu không làm tăng "Đã thu"; lịch hẹn tương lai không tính vào doanh thu |
| 7.5 Oversight | (a) Bỏ lùi về JSON `auditLogs` ở Dashboard, tab AUDIT, file Excel; không có dữ liệu thì hiện trống. (b) Ghi 4 thao tác nhạy cảm (đổi ma trận nếu còn, khóa/mở tài khoản, đặt lại mật khẩu, đổi giá dịch vụ) bằng `audit_trail_service.log_access` có sẵn, không tạo hệ thống mới. (c) Các trang chạy trên JSON (Tin tức, Hướng dẫn, Mẫu in, Khám đoàn, Gói dịch vụ, Liệu trình) gắn nhãn "Dữ liệu mô phỏng" chờ Batch 8 | Đặt lại mật khẩu → có dòng trong `/admin/audit/logs` với đúng người thực hiện |
| 7.2 + E2E | Nhân sự đã ổn, không sửa. Quản lý bệnh nhân theo câu 7. E2E mới `09-admin-rbac.spec.mjs`: Admin đăng nhập → Dashboard → tạo nhân viên + tài khoản → phân ca → sửa giá dịch vụ (kiểm giá trên API) → xem nhật ký; Bác sĩ mở `/admin` bị chặn | — |
| 7.3d **[chờ Batch 6]** | Theo câu 8: giữ quyền hủy hóa đơn, hoàn tiền cho Lễ tân–Thu ngân; nếu PO đồng ý thì chỉ thêm ghi nhật ký (người làm, lý do) cho hủy và hoàn tiền. Sửa trong `routers/cashier.py`/service sau khi Batch 6 merge | Lễ tân hoàn tiền → 200 và có dòng nhật ký |
| 7.3e Lễ tân–Thu ngân | Theo câu 9. Đề xuất mặc định: không migration; ẩn lựa chọn "Thu ngân" khi Admin tạo nhân sự mới, đổi nhãn "Lễ tân" thành "Lễ tân – Thu ngân" ở trang nhân sự và trang ma trận; tài khoản `thu_ngan` cũ được cấp thêm quyền tiếp đón bằng cách thêm `THU_NGAN` vào `require_reception_admin` (`reception.py:57`) và các kiểm tra lịch hẹn trong service. Phần `routers/cashier.py` không đụng | Tài khoản `thu_ngan` check-in, tạo bệnh nhân, hủy lịch → 200 (nếu PO chọn phương án này) |

Test mới: `backend/tests/test_batch7_admin_rbac.py`, chuyển từ R1–R7 (đảo kỳ vọng), chạy trên code cũ để chắc chắn fail. Không thêm route "chỉ cần đăng nhập", không thêm comment.

Ngoài phạm vi: RBAC động thật sự, HRM, BI nâng cao, dọn hẳn kho JSON (Batch 8).

---

## 5. Cần Project Owner quyết định

1. **Trang ma trận phân quyền `vai_tro_quyen`: ẩn, chỉ đọc, hay giữ chỉnh sửa?** Hiện chỉ 7/23 phân hệ có tác dụng và chỉ trên route quản trị cũ; lại mở đường chiếm tài khoản Admin (P0-3). *Đề xuất*: giữ trang ở chế độ **chỉ đọc**, nhãn "Bảng tham khảo, quyền thực tế cố định theo vai trò", backend không tra ma trận nữa. Đúng định hướng MVP "`require_roles` là nguồn quyết định".
2. **Bác sĩ và Lễ tân có cần xem danh bạ bệnh nhân toàn phòng khám qua `/admin/patients` không?** FE không dùng đường này cho họ. *Đề xuất*: chỉ Admin. Lễ tân tiếp tục tra cứu qua API tiếp đón, bác sĩ xem bệnh nhân qua hàng đợi/lượt khám của mình.
3. **Kho JSON (`/staff/collections`, `/admin/collections`) xử lý thế nào trong Batch 7?** *Đề xuất*: chặn ghi của vai trò khác Admin, ngừng đồng bộ sang bảng thật cho 6 khóa nêu ở 7.3a; các trang chạy trên JSON gắn nhãn "Dữ liệu mô phỏng"; dọn hẳn để Batch 8.
4. **"Doanh thu" trên Dashboard tính theo gì?** *Đề xuất*: số chính = tiền đã thu (hóa đơn đã thu, theo định nghĩa chốt ở Batch 6); số ước tính nếu giữ thì hiển thị riêng, ghi "Dự kiến".
5. **Tài khoản ngân hàng trên QR quầy lấy từ đâu?** Hiện Admin sửa được ở "Cấu hình phòng khám" và QR hiện theo đó, còn đối soát SePay dùng biến môi trường. *Đề xuất* **[chờ Batch 6]**: chỉ lấy từ biến môi trường `SEPAY_*`, ô trong cấu hình thành chỉ đọc, để tiền chuyển vào đúng tài khoản đang được đối soát.
6. **Nhật ký kiểm toán cho thao tác quản trị?** *Đề xuất*: không xây hệ thống mới; ghi thêm 4 thao tác nhạy cảm vào bảng nhật ký thật bằng hàm có sẵn, và bỏ hẳn dữ liệu JSON giả khỏi mọi màn hình nhật ký.
7. **Admin có cần thao tác quản lý bệnh nhân (mở khóa đặt lịch, điểm tín nhiệm) trong MVP không?** API đã có, giao diện chưa có. *Đề xuất*: để P2 (giới hạn chấp nhận), vì DoD Batch 7 không yêu cầu và lễ tân vẫn bảo lãnh đặt lịch được cho bệnh nhân bị khóa.
8. **[chờ Batch 6] Hủy hóa đơn và hoàn tiền có cần người duyệt không?** Vì lễ tân và thu ngân là một người, đề xuất trước đó của Batch 6 ("hủy, hoàn tiền chỉ Thu ngân và Admin") sẽ chặn chính người đang đứng quầy, nên không còn phù hợp. *Đề xuất*: giữ quyền hủy và hoàn tiền cho Lễ tân–Thu ngân, bắt buộc nhập lý do và ghi nhật ký thật; duyệt hai bước bởi Admin để P2.
9. **Lễ tân và Thu ngân: gộp hẳn hay giữ hai vai trò trong code?** Hiện backend và FE đã cho `le_tan` làm toàn bộ việc thu ngân, nhưng Admin vẫn tạo được tài khoản `thu_ngan` riêng và tài khoản này thiếu 18 route tiếp đón cùng các thao tác lịch hẹn (mục 2.4). Phương án A: giữ enum `thu_ngan` để tương thích dữ liệu (hóa đơn, phiếu thu, khóa sổ, tài khoản demo `thungan.demo`, E2E spec 03), không migration; ẩn lựa chọn "Thu ngân" khi tạo nhân sự mới và cấp thêm quyền tiếp đón cho `thu_ngan` để hai vai trò làm được như nhau. Phương án B: gộp hẳn về `le_tan`, migrate tài khoản và nhân sự `thu_ngan`, sửa seed, E2E, ma trận, các guard. *Đề xuất*: **phương án A** cho MVP, vì không cần migration, không đụng dữ liệu tiền, và phù hợp quy tắc "không tạo migration nếu không bắt buộc". Phương án B để sau MVP nếu muốn.

Sau khi PO duyệt, Phase B làm trên nhánh `fix/batch7-admin-rbac` cắt từ `origin/develop` **sau khi Batch 6 đã merge**, 1 PR vào `develop`.

### Danh sách mục [chờ Batch 6]

| Mục | Vì sao chờ |
|---|---|
| P1-3 / câu 4: định nghĩa "Đã thu" trên Dashboard | Phụ thuộc trạng thái hóa đơn Batch 6 chốt |
| P1-6 / câu 5: `bankInfo` và QR ở `CashierManagementPage.jsx` | File và luồng thanh toán thuộc Batch 6 |
| Câu 8 / 7.3d: lý do và nhật ký khi hủy hóa đơn, hoàn tiền (`routers/cashier.py:42` (sau Batch 6; trước là :39)) | Batch 6 có thể thêm route vào cùng file |
| Câu 9 / 7.3e: phần liên quan thu ngân (nếu PO chọn gộp hẳn, phải sửa cả `cashier_role_guard`, `thu_ngan_id` trên hóa đơn và khóa sổ) | Dữ liệu và route thu ngân thuộc Batch 6 |
| 7.3a phần `vouchers`, `cashierClosings` trên `/staff/collections` (Thu ngân, Lễ tân ghi JSON; test `test_staff_portal_rbac.py:83`) | Phiếu thu, khóa sổ thuộc Batch 6 |

---

## 6. Kết quả Phase B (nhánh `fix/batch7-admin-rbac`, cắt từ `origin/develop` `7b8d2be`, sau khi Batch 6 merge)

PO duyệt nguyên văn mục 4 và cả 9 câu ở mục 5 ("Duyệt theo đề xuất").

**Nghiệm thu:** PO đã nghiệm thu Batch 7 ("Nghiệm thu, PR và merge"). PO được báo và chấp nhận thêm:
- 11 test cũ đổi theo quyết định PO (danh sách ở 6.3), gồm test bankInfo của Batch 1 và test quyền thu ngân của Batch 3;
- hàm mới `log_admin_action` (ghi nhật ký thao tác quản trị không gắn bệnh nhân, cùng bảng, không migration);
- sửa nhật ký đổi giá dịch vụ đang gắn nhầm bệnh nhân id 1;
- QR ở quầy chỉ lấy tài khoản từ biến môi trường `SEPAY_*`;
- test chập chờn có từ trước `test_walkin_supports_thermal_print_and_onscreen_display_with_code` để nguyên;
- toàn bộ giới hạn ở mục 6.4.

**Đối chiếu lại sau Batch 6 (trước khi sửa):**
- `cashier_role_guard` chuyển sang `routers/cashier.py:42` (đã cập nhật số dòng ở mục 2–5). Batch 6 không đổi guard.
- Hoàn tiền đã bắt buộc lý do từ trước (`RefundInvoiceRequest.ly_do`, tối thiểu 5 ký tự) nhưng **chưa** ghi nhật ký thật; hủy hóa đơn có ghi nhật ký `CANCEL_INVOICE` nhưng lý do có giá trị mặc định "Lập sai thông tin" và FE luôn gửi một câu cố định.
- Tài khoản hệ thống "Cổng SePay" chỉ là `NguoiDung`, không có `TaiKhoan`/`NhanVien`/`BacSi`/`BenhNhan`, nên không xuất hiện ở danh sách nhân sự, bác sĩ, bệnh nhân hay tài khoản của Admin. Không cần sửa.
- Các mục "[chờ Batch 6]" ở bảng cuối mục 5 đều làm trong Phase B này.

### 6.1 Quyết định PO đã áp dụng

| # | Quyết định | Cách làm |
|---|---|---|
| 1 | Ma trận `vai_tro_quyen` chỉ đọc, backend không tra ma trận | `_require_admin` của `legacy_admin.py` không đọc ma trận nữa: chỉ Admin, trừ 5 route **xem** lịch (`get_shifts`, `get_doctor_schedule_matrix`, `get_roster_templates`, `get_leaves`, `get_leave_affected_bookings`) cho Bác sĩ, Lễ tân, Thu ngân. 9 route nhân sự/tài khoản đổi từ `require_permission` sang chỉ Admin. Gỡ `require_permission`, `require_module_permission`, `has_role_permission` (không còn dùng). FE: trang ma trận bỏ nút "Chọn tất cả / Bỏ chọn / Lưu phân quyền", ô tích bị khóa, nhãn "Chỉ đọc · Tham khảo" và dòng giải thích quyền thực tế cố định theo vai trò. Bảng `vai_tro_quyen` và API `PUT /admin/rbac/...` (chỉ Admin) giữ nguyên, không migration |
| 2 | `/admin/patients*` chỉ Admin | Theo cách làm ở câu 1 |
| 3 | Kho JSON: chặn ghi với vai trò khác Admin, ngừng đồng bộ 6 khóa, gắn nhãn mô phỏng | `PUT /staff/collections/*` trả 403 cho mọi vai trò khác Admin (`staff_portal_service.update_collection`, bỏ `WRITE_COLLECTIONS`). `admin_sync_service.sync_relational_tables` không còn ghi bảng thật cho `patients`, `appointments`, `registrations`, `paraclinicalTasks`, `servicePackageRegistrations`, `treatmentCourses` (gỡ luôn các hàm ghi "bệnh nhân/bác sĩ/lượt khám đầu tiên"); `templates`, `newsArticles`, `clinicSettings` vẫn đồng bộ như cũ. Sáu trang Tin tức, Hướng dẫn/Hỏi đáp, Mẫu in, Khám đoàn, Gói dịch vụ, Liệu trình có dòng "Dữ liệu mô phỏng: phân hệ này chưa nối với nghiệp vụ thật…" |
| 4 | Dashboard: số chính = tiền đã thu, ước tính tách riêng "Dự kiến" | `tong_doanh_thu_trong_ngay` = tổng `thuc_thu` của hóa đơn `da_thu`/`hoan_tien_mot_phan`/`da_hoan_tien` thanh toán trong khoảng ngày, trừ phiếu chi hoàn tiền trong khoảng ngày. `doanh_thu_du_kien_hom_nay` = ước tính (công khám theo lịch hẹn + CLS), không còn bằng số chính. FE: thẻ "Đã thu (khoảng ngày)" kèm dòng "Dự kiến: …"; tab Tài chính ghi "(dự kiến)" ở công khám và CLS, thẻ "Tổng dự kiến", thẻ "Đã thu (trừ hoàn tiền)". Bỏ mọi số lùi về JSON khi API lỗi (hiện "—"); cơ cấu chuyên khoa chỉ đếm trong khoảng ngày; đổi nhãn "Bác sĩ đang hoạt động" |
| 5 | Tài khoản ngân hàng QR chỉ từ biến môi trường `SEPAY_*`, ô cấu hình chỉ đọc | `bff_admin_service.get_bootstrap_data` luôn thay `clinicSettings.bankInfo` bằng thông tin từ `SEPAY_ACCOUNT_NUMBER/BANK_BIN/BANK_NAME/ACCOUNT_NAME` (không có thì bỏ hẳn), áp dụng cho cả `/admin/bootstrap` và `/staff/bootstrap`. FE "Cấu hình phòng khám": ô ngân hàng, số tài khoản, chủ tài khoản chỉ đọc, có ghi chú nguồn; lưu cấu hình không gửi `bankInfo` nữa |
| 6 | Ghi 4 thao tác nhạy cảm vào nhật ký thật, bỏ nhật ký JSON giả | Khóa/mở tài khoản (`LOCK_ACCOUNT`/`UNLOCK_ACCOUNT`), đặt lại mật khẩu (`RESET_PASSWORD`), đổi bảng quyền tham khảo (`UPDATE_ROLE_MATRIX`) ghi vào `nhat_ky_truy_cap_y_te` với đúng người thực hiện, `loai_nhat_ky = QUAN_TRI`. Đổi giá dịch vụ: `/admin/catalog/services/{id}` đã ghi `UPDATE_PRICE`, nay FE lưu giá qua đúng API này (xem 6.2 P0-4). Dashboard "Hoạt động gần đây", tab Nhật ký kiểm toán và file Excel "Hồ sơ thanh tra" chỉ còn đọc `/admin/audit/logs`, không lùi về JSON `auditLogs` |
| 7 | Quản lý bệnh nhân của Admin để P2 | Không làm (6.4) |
| 8 | Hủy hóa đơn, hoàn tiền giữ cho Lễ tân–Thu ngân, bắt buộc lý do + nhật ký thật | `POST /cashier/invoices/{id}/cancel`: `ly_do` bắt buộc, 5–500 ký tự (thiếu → 422); hộp xác nhận hủy ở quầy có ô "Lý do hủy" bắt buộc, gửi đúng lý do người dùng nhập. Hoàn tiền ghi `REFUND_INVOICE` (số tiền, mã hóa đơn, lý do, đúng tài khoản thao tác). Quyền giữ nguyên cho Lễ tân, Thu ngân, Admin |
| 9 | Phương án A: giữ enum `thu_ngan`, không migration, ẩn "Thu ngân" khi tạo nhân sự mới, cấp quyền tiếp đón cho `thu_ngan` | Backend: thêm `THU_NGAN` vào mọi chỗ chỉ cho `LE_TAN` (19 chỗ: `require_reception_admin`, lịch hẹn hủy/đổi/xác nhận/đặt hộ/no-show/xử lý lịch chưa xác nhận, hàng đợi, check-in, waitlist, sự cố, đăng ký nghỉ cho bác sĩ, xem lịch). FE: tài khoản thu ngân vào được mọi trang `/reception/*` và các trang `/staff/*` mà lễ tân vào được. Trang nhân sự: loại "Lễ tân – Thu ngân"; "Thu ngân (tài khoản cũ)" chỉ hiện khi sửa hồ sơ đang là thu ngân. Trang ma trận hiện tên "Lễ tân – Thu ngân" |

### 6.2 Lỗi đã sửa

| Mức | Lỗi | Sửa |
|---|---|---|
| P0-1 | Kho JSON ghi ngược vào bảng thật, sai bệnh nhân | Quyết định 3 |
| P0-2 | Bác sĩ tạo ca trực, mẫu lịch cho bác sĩ khác | Quyết định 1 (tạo/sửa/xóa ca và roster chỉ Admin) |
| P0-3 | Ma trận mở đường chiếm tài khoản Admin | Quyết định 1 (ma trận không còn cấp quyền) |
| P0-4 | Lưu danh mục ghi sai giá hàng loạt | Backend: đồng bộ JSON `dichVu` **không** ghi giá của dịch vụ đã có; dịch vụ mới lấy đúng giá gửi lên (0 vẫn là 0, không còn mặc định 150000). FE: lưu dịch vụ, chuyên khoa, buồng khám (tạo mới và sửa) chỉ qua `/admin/catalog/*`, nên đổi giá luôn có dòng lịch sử `UPDATE_PRICE` |
| P1-1, P1-2 | Ma trận tạo cảm giác có hiệu lực; bỏ hết quyền thì tự khôi phục | Quyết định 1 |
| P1-3 | Doanh thu Dashboard là ước tính | Quyết định 4 |
| P1-4 | Lưu danh mục báo thành công giả | Bỏ `catch {}` rỗng: API lỗi thì báo lỗi và không báo thành công; danh mục khác (thuốc, ICD, địa chỉ…) vẫn đi đường JSON nhưng chờ kết quả, lỗi thì báo lỗi |
| P1-5 | Xuất bảng giá có số liệu bịa | FE đọc `danh_muc` thật; bỏ cột "Số lượt làm", "Doanh thu" và tổng doanh thu tích lũy; API lỗi thì báo lỗi, không tự sinh dữ liệu |
| P1-6 | Cấu hình phòng khám không có hiệu lực | Ẩn tab "Quy chế vận hành" (3 công tắc không ai đọc); ô cổng liên thông, chữ ký số, hóa đơn điện tử thành chỉ đọc với ghi chú "Thông tin hiển thị…", bỏ chữ "(Đã kích hoạt cho 04 Bác sĩ)"; ngân hàng theo quyết định 5; chỉ báo "Lưu cấu hình thành công" khi API trả thành công |
| P1-7 | Nhật ký lẫn dữ liệu giả, thao tác quản trị không ghi | Quyết định 6 |
| P1-8 | Bác sĩ, Lễ tân đọc toàn bộ danh bạ bệnh nhân qua `/admin/patients` | Quyết định 2 |
| (Thêm) | Nhật ký đổi giá dịch vụ gắn nhầm vào bệnh nhân id 1 (`admin_catalog_service.py`, `patient_id=1`) | Đổi thành không gắn bệnh nhân (`patient_id=None`) |

### 6.3 Bằng chứng kiểm thử

| Hạng mục | Kết quả |
|---|---|
| Backend pytest toàn bộ (DB PostgreSQL mới `clinic_b7full2`, Python 3.11, env như CI) | **944 passed**, 11 skipped, 0 failed (11m03s). Baseline sau Batch 6: 927 passed, 11 skipped; +17 đúng bằng số ca test mới |
| Lần chạy đầy đủ đầu tiên (DB mới `clinic_b7full`) | 941 passed, 3 failed: 2 test cũ khẳng định hành vi PO đã đổi (sửa, ghi ở dưới) và `test_reception_checkin.py::test_walkin_supports_thermal_print_and_onscreen_display_with_code`, test chập chờn có từ trước: mã chuyên khoa gắn đuôi hex ngẫu nhiên, khi đuôi toàn chữ cái (xác suất khoảng 0,3%) thì tiền tố thành "TA" thay vì "TMH". Chạy riêng và chạy lại toàn bộ đều pass. Không liên quan Batch 7 |
| Test mới `backend/tests/test_batch7_admin_rbac.py` (12 hàm, 17 ca) | 17/17 pass. Chạy trên code cũ `7b8d2be` (worktree tạm, đã xóa): **17/17 fail** đúng lý do (201 khi bác sĩ phân ca; 200 khi bác sĩ/lễ tân đọc danh bạ; 200 khi lễ tân đặt lại mật khẩu Admin; 403 "chưa được cấp quyền SHIFT_SCHEDULING.view" sau khi sửa ma trận; 200 khi nhân viên ghi kho JSON; lịch hẹn bị hủy và dời về 2020; giá 0 thành 150000; doanh thu 500000 thay vì 120000; không có dòng nhật ký; QR lấy số tài khoản "1111222233" trong JSON; hủy hóa đơn không lý do vẫn 200; thu ngân tạo bệnh nhân 403) |
| Ruff `check app tests` | All checks passed |
| FE `npm test` | **185/185** |
| FE `npm run lint` | 0 lỗi, **167** cảnh báo (mốc 168; giảm 1 do bỏ biến không dùng ở Dashboard) |
| FE `npm run build` | OK |
| E2E 01 → 10 (DB demo `clinic_e2e` vừa xóa, migrate, seed lại; `--workers=1`) | **10/10 pass** (3,0 phút) |
| E2E 10 (mới, `fe/e2e/10-admin-rbac.spec.mjs`) | Bác sĩ tự phân ca → 403, đọc `/admin/patients` → 403; thu ngân ghi `/staff/collections/vouchers` → 403, tạo bệnh nhân ở quầy → 201. Admin: Dashboard có "Đã thu (…)" và "Dự kiến:"; trang ma trận có nhãn chỉ đọc, không có nút "Lưu phân quyền", ô tích bị khóa; sửa giá một dịch vụ trên giao diện danh mục → API trả đúng giá mới và lịch sử giá tăng thêm một dòng (sau đó trả giá cũ qua API); khóa rồi mở tài khoản thu ngân → `/admin/audit/logs?action=LOCK_ACCOUNT` có dòng đúng tài khoản; tab Nhật ký mở được. Thu ngân đăng nhập vào được `/reception/check-in`, không vào được `/admin/phan-quyen`. Không lỗi trang, không HTTP 5xx |

**Test cũ phải sửa vì quyết định PO:**

| Test | Quyết định | Thay đổi |
|---|---|---|
| `backend/tests/test_admin_staff_management.py::test_rbac_permission_is_persisted_and_controls_staff_api` → `..._is_persisted_but_does_not_open_staff_api` | 1 | Sau khi cấp `ROLE_RBAC.view` cho bác sĩ, `/admin/staff` vẫn 403 |
| `backend/tests/test_admin_sync_service.py::test_sync_relational_tables_creates_and_updates_core_collections` → `..._keeps_content_and_skips_clinical_collections` | 3 | 6 khóa không tạo `BenhNhan`, `LichKham`, `LieuTrinhDieuTri`; giấy phép, mẫu in, tin tức vẫn đồng bộ |
| `backend/tests/test_frontend_backend_integration.py::test_all_17_admin_modules_and_relational_db_sync` | 3 | Ghi JSON `patients`, `servicePackageRegistrations`, `treatmentCourses` không tạo bản ghi `BenhNhan`, `GoiDichVu`, `DangKyGoiKham`, `LieuTrinhDieuTri` |
| `backend/tests/test_staff_portal_rbac.py::test_cashier_write_persists_with_real_actor_and_sanitized_response` → `test_cashier_cannot_write_staff_json_collections` | 3 | Thu ngân ghi `cashierClosings` → 403, không lưu gì |
| `backend/tests/test_audit_security_fixes.py::test_staff_voucher_blob_cannot_mark_invoice_paid` | 3 | Ghi JSON phiếu thu trả 403 (trước 200); hóa đơn vẫn chưa thu |
| `backend/tests/test_audit_security_fixes.py::test_cashier_cannot_cancel_or_confirm_appointments` → `test_cashier_account_works_reception_desk_appointments` | 9 | Thu ngân xác nhận và hủy lịch → 200; bác sĩ khác vẫn 403 |
| `backend/tests/test_batch3_reception_mvp.py::test_b3_rbac_letan_noshow_and_thungan_blocked_and_stream_removed` → `test_b3_rbac_letan_thungan_noshow_and_ktv_blocked_and_stream_removed` | 9 | Vai trò bị chặn no-show/check-in/walk-in đổi từ thu ngân sang KTV; thêm thu ngân ghi no-show → 200 |
| `backend/tests/test_batch1_vietqr_sepay.py::test_staff_bootstrap_returns_public_bank_info_only_and_strips_secrets` → `test_staff_bootstrap_ignores_stored_bank_info_and_strips_secrets` | 5 | Biến môi trường trống thì không có `bankInfo`, kể cả khi JSON có tài khoản; vẫn không lộ khóa bí mật |
| `backend/tests/test_seed_one_week_idempotent.py::test_seed_one_week_populates_admin_and_both_reception_shifts` | 4 | Hôm nay trong seed chỉ có hóa đơn chờ thu, nên kiểm `doanh_thu_du_kien_hom_nay > 0` và tiền đã thu cả tuần > 0 thay cho "doanh thu hôm nay > 0" |
| `fe/tests/portal-access.test.mjs` ("cashier is a distinct role…" → "cashier account has the same reception desk pages as receptionist…") | 9 | Thu ngân vào được check-in, hàng đợi, bệnh nhân, lịch, lịch hẹn |
| `fe/tests/audit-fe-integration.test.mjs` (test điều hướng thu ngân) | 9 | `THU_NGAN` vào `/reception/appointments` → được |

**PO cần biết (ngoài nguyên văn đề xuất):**
- `audit_trail_service.log_access` bắt buộc có bệnh nhân, nên thêm hàm nhỏ `log_admin_action` ghi cùng bảng `nhat_ky_truy_cap_y_te` (không bảng mới, không migration) cho thao tác không gắn bệnh nhân.
- Nút "Khôi phục dữ liệu mẫu" (chỉ chạy khi `DEBUG`, bị chặn trên bản deploy) không còn tạo bệnh nhân, lịch hẹn, CLS… từ JSON mẫu vào bảng thật, vì dùng chung đường đồng bộ đã tắt.
- Trước khi deploy: kiểm biến môi trường `SEPAY_*` trên VPS. Nếu trống, QR ở quầy dùng giá trị `VITE_SEPAY_*` của FE (hoặc báo chưa cấu hình), không còn lấy tài khoản Admin nhập tay.
- Tab Tài chính của Dashboard: thẻ "Dịch vụ kỹ thuật chuyên sâu" (luôn 0 đ vì backend không có trường này) được thay bằng "Tổng dự kiến".
- Xóa một mục danh mục vẫn đi đường JSON cũ (có kiểm liên kết); chỉ thêm/sửa chuyển sang API thật.
- Thu ngân có đủ quyền tiếp đón như lễ tân, gồm cả xử lý sự cố bác sĩ vắng, điều phối hàng đợi và đăng ký nghỉ hộ bác sĩ (cùng bộ quyền của lễ tân).

### 6.4 Giới hạn chấp nhận (P2)

- Quyết định 7: Admin chưa có giao diện mở khóa đặt lịch / chỉnh điểm tín nhiệm bệnh nhân (API `PUT /admin/patients/{id}/status` có sẵn, chỉ Admin). `PatientManagementPage.jsx` vẫn là code chết.
- API tạo nhân sự vẫn nhận `THU_NGAN`; chỉ giao diện ẩn lựa chọn này khi tạo mới. Tài khoản demo `thungan.demo` giữ nguyên (E2E 03 dùng).
- Tab "Cấu hình" trong trang Tuân thủ (`ComplianceAndAuditPage`) vẫn lưu cả khối `clinicSettings` JSON bằng các trường của nó (có từ trước, chỉ ảnh hưởng dữ liệu hiển thị; `bankInfo` không còn bị ảnh hưởng vì luôn lấy từ biến môi trường).
- Bảng `vai_tro_quyen` và API ghi ma trận vẫn còn (chỉ Admin, có ghi nhật ký, không tác động quyền). Ma trận JSON thứ hai `/admin/staff/roles` và `PUT /admin/staff/staff` (luôn 400) vẫn là code chết.
- Các mục P2 ở 3.3 giữ nguyên: 74 route "chỉ cần đăng nhập" kiểm vai trò trong service (không tăng trần guardrail); `POST /compliance/audit/log`; FE nghỉ phép gọi lại `/schedules/leaves*` khi lỗi; `authSeed` có `password123` trong JSON mẫu đóng gói ở FE; các trang chạy trên JSON (đã gắn nhãn mô phỏng) chờ Batch 8 dọn.
- Test chập chờn có từ trước `test_walkin_supports_thermal_print_and_onscreen_display_with_code` (khoảng 0,3% mỗi lần chạy) chưa sửa, ngoài phạm vi.
