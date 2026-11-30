# 02 — Sửa lỗi Backend & API Contract chuẩn

> **Bước 2**, nhánh `audit/verify-and-fix`. Đầu vào là [`01-system-map.md`](01-system-map.md).
>
> Phụ lục [`02a-api-contract-full.md`](02a-api-contract-full.md) liệt kê đủ 288 endpoint, sinh tự động từ OpenAPI. File [`routes.txt`](routes.txt) đã được sinh lại theo code sau khi sửa.

## 0. Kết quả kiểm thử

Môi trường giống CI: Python 3.11, PostgreSQL 16 (pgserver local), `SECRET_KEY` của CI, `DEBUG=True`, `CI=true`.

| Lượt chạy | Kết quả |
|---|---|
| Code gốc (`054dc88`, worktree riêng), toàn bộ `backend/tests` | **818 passed**, 1 xfailed |
| Code sau sửa, toàn bộ `backend/tests` (lượt cuối) | **842 passed**, 1 xfailed, 0 failed. Tăng 24 test mới trong `tests/test_audit_security_fixes.py` |
| 21 test HTTP mới, chạy trên **code gốc** | **20 failed**, 1 passed. Xác nhận các test này bắt đúng lỗi cũ |
| `ruff check .` (cấu hình CI) | All checks passed |

**3 test cũ phải sửa theo hành vi mới đúng đặc tả.** Không test nào bị xóa hay bỏ qua.
- `test_p0_auto_invoice_on_complete.py`: thêm `ghi_chu` khi `mien_giam=10000`, vì miễn giảm phải có lý do (ERD §2.6).
- `test_frontend_backend_integration.py`: bỏ yêu cầu blob `vouchers` sinh phiếu thu/hóa đơn thật (P-01). Bỏ yêu cầu có bản ghi nhật ký y tế giả (P-02); thay bằng kiểm tra là **không** có bản ghi giả.
- `test_concurrency_cashier_and_cls.py`: không sửa test. Giữ nguyên câu thông báo cũ "đã thu tiền" khi hủy hóa đơn `da_thu`, để FE không bị đổi thông điệp.

---

## 1. Danh sách lỗi BE đã sửa

**Cột "Bằng chứng":** `T:` là tên test trong `backend/tests/test_audit_security_fixes.py`. Test HTTP được chạy trên **cả code gốc lẫn code đã sửa**: 20/21 test fail trên code gốc và pass trên code đã sửa. Test còn lại pass trên cả hai (xem P-04).

### 1.1 Phân quyền lâm sàng: IDOR và thiếu kiểm tra vai trò
Commit `fix(be): rbac/idor tren endpoint lam sang va route CLS trung`

| # | Lỗi (mã ở bước 1) | Sửa | Bằng chứng |
|---|---|---|---|
| C-01 | `POST /clinical/encounters/{id}/seal-and-sign`: ai đăng nhập cũng khóa và ký được bệnh án người khác | Thêm helper mới `assert_encounter_write_access` (`clinical_encounter_service.py`). Chỉ cho BAC_SI phụ trách lượt khám (legacy `LuotKham` hoặc production `EncounterProduction`, ánh xạ qua email) hoặc ADMIN | T: `test_patient_cannot_seal_and_sign_encounter` |
| C-02 | `PUT /clinical/prescriptions/{id}`, `/validate`, `/supersede` không kiểm tra quyền | Gọi `assert_prescription_edit_access` trước khi xử lý: chỉ BAC_SI phụ trách lượt khám hoặc ADMIN | T: `test_prescription_mutations_require_owning_doctor` (3 case) |
| C-03 | `POST /subclinical/orders/{id}/results` khai báo 2 lần. Route chỉ cần đăng nhập chạy trước nên route có phân quyền không bao giờ được dùng | Route còn lại: `require_roles([KTV, BAC_SI, ADMIN])` + `check_cls_file_scope` (BAC_SI chỉ được ghi lượt khám của mình). Xóa route trùng ở dòng 385 (code chết; test gọi thẳng service) | T: `test_patient_cannot_write_cls_results`, `test_cls_results_route_registered_once` |
| C-04 | `PUT /clinical/orders/{id}/result`: ai đăng nhập cũng ghi đè được kết quả CLS | `_assert_order_result_writer`: KTV/ADMIN, hoặc BAC_SI phụ trách lượt khám | T: `test_patient_cannot_write_cls_results` |
| C-05 | `POST /clinical/encounters/{id}/vitals`: ai đăng nhập cũng ghi được | `assert_encounter_write_access` | T: `test_vitals_and_allergy_check_are_doctor_only` |
| C-06 | `POST /clinical/allergy-check`: trả về tiền sử dị ứng của bất kỳ `patient_id` nào | Chỉ `roles[BAC_SI, ADMIN]` | như trên |
| C-07 | `GET /clinical/encounters/{id}/amendments`: đọc được biên bản đính chính của người khác (IDOR) | Gọi `assert_encounter_access` (bác sĩ phụ trách / bệnh nhân chủ hồ sơ / ADMIN) | T: `test_amendments_of_other_patient_not_readable` |
| C-08 | `POST /clinical/encounters/{id}/copy-prescription/{src}`: đơn nguồn không được kiểm tra, sao chép (tức đọc) được đơn của bệnh nhân bất kỳ | Bắt buộc quyền ghi lượt khám đích **và** đơn nguồn phải cùng `benh_nhan_id` | T: `test_copy_prescription_requires_same_patient` |

### 1.2 Phân quyền admin, lịch nghỉ, lịch hẹn
Commit `fix(be): rbac admin, lich nghi va lich hen`

| # | Lỗi | Sửa | Bằng chứng |
|---|---|---|---|
| A-01 | Guard `_require_admin` của `legacy_admin.py` suy quyền từ chuỗi con của URL. BENH_NHAN có `PATIENT_MGT.view` nên đọc được `GET /admin/patients` (toàn bộ danh bạ bệnh nhân) | BENH_NHAN luôn bị 403 trên `/admin/*` | T: `test_patient_cannot_read_admin_patient_directory` |
| A-02 | BAC_SI có `SHIFT_SCHEDULING.create` nên tự duyệt được đơn nghỉ, chạy được nghỉ đột xuất, chia lại hàng đợi, hoãn/hủy hàng loạt, sinh ca | Thêm danh sách `_ADMIN_ONLY_ENDPOINTS` (13 handler: duyệt/hủy/xóa nghỉ, emergency-leave, reassign, postpone-and-cancel, generate-shifts, lock ca, reset-demo, ghi blob collections/catalogs, đổi trạng thái bệnh nhân). Các handler này chỉ ADMIN gọi được, không phụ thuộc ma trận module | T: `test_doctor_cannot_approve_leave_or_trigger_mass_actions` |
| A-03 | `POST /schedules/leaves`: ai đăng nhập cũng tạo được đơn nghỉ cho bác sĩ bất kỳ. `NGHI_DOT_XUAT` được duyệt ngay và tắt ca trực | `_assert_can_register_leave`: ADMIN/LE_TAN đăng ký hộ được; BAC_SI chỉ cho chính mình; vai trò khác 403. `GET /schedules/leaves` chặn BENH_NHAN | T: `test_leave_registration_scope` |
| A-04 | `POST /admin/staff/doctor-leaves`: cùng lỗi như A-03 | Dùng chung `_assert_can_register_leave` | như trên |
| A-05 | `POST /appointments/{id}/cancel`, `/reschedule`: THU_NGAN và KTV hủy/đổi được mọi lịch. `/confirm` chỉ kiểm tra khi người gọi là bệnh nhân | `_assert_appointment_access` chỉ cho: BENH_NHAN với lịch của mình, BAC_SI với lịch mình phụ trách, ADMIN, LE_TAN; vai trò khác 403. `confirm` áp dụng cho mọi vai trò | T: `test_cashier_cannot_cancel_or_confirm_appointments` |
| A-06 | `POST /admin/reset-demo` chỉ bị chặn khi `is_hosted`, trong khi `ENVIRONMENT` mặc định là `development` | Yêu cầu thêm `DEBUG=True` | — (đọc code) |

### 1.3 Thanh toán
Commit `fix(be): thanh toan - trang thai hoa don, webhook SePay, chot ca`

| # | Lỗi | Sửa | Bằng chứng |
|---|---|---|---|
| P-01 | `PUT /staff/collections/vouchers` (LE_TAN, THU_NGAN) và `PUT /admin/collections/vouchers`: bộ đồng bộ blob đổi HoaDon `chua_thu` thành `da_thu` với `thuc_thu` tùy ý, sửa `so_tien` của phiếu đã khóa sổ, tạo hóa đơn `da_thu` và khóa sổ giả (`cashierClosings`) | Ngừng đồng bộ `vouchers` và `cashierClosings` sang bảng tài chính (`admin_sync_service.py`). Blob vẫn được lưu để giao diện hiển thị. **Mọi thay đổi tiền phải đi qua `/cashier/*`** | T: `test_staff_voucher_blob_cannot_mark_invoice_paid` |
| P-02 | `append_audit_entry` ghi bản ghi giả vào `nhat_ky_truy_cap_y_te` (patient_id=1, resource_id=1, IP 127.0.0.1), làm bẩn nhật ký pháp lý | Bỏ dòng ghi đó. Audit của blob chỉ lưu trong blob `auditLogs` | — (đọc code) |
| P-03 | `pay_invoice` vẫn thu lại được hóa đơn `da_hoan_tien` / `hoan_tien_mot_phan`. `cancel_invoice` hủy được `hoan_tien_mot_phan` | State machine chặt: chỉ thu khi `chua_thu`, chỉ hủy khi `chua_thu`; trạng thái khác → **409** | T: `test_refunded_invoice_cannot_be_paid_or_cancelled` (2 case) |
| P-04 | `phuong_thuc_thanh_toan` / `phuong_thuc` hoàn tiền là chuỗi tự do. Phương thức lạ làm lệch tổng kết ca | `normalize_payment_method` (`cashier_helpers.py`): chỉ nhận `tien_mat`, `chuyen_khoan`, `the_pos`, `vi_dien_tu` (alias `vietqr`/`qr` → `chuyen_khoan`, `pos` → `the_pos`), sai → **422**. Áp dụng cho `pay` và `refund` | T: `test_pay_rejects_unknown_payment_method`, `test_payment_method_whitelist`. Test `test_sepay_does_not_treat_random_hd_text_as_invoice` pass trên cả code gốc vì chuỗi mẫu tình cờ không khớp regex cũ; đây là test chống hồi quy |
| P-05 | `mien_giam` lấy từ client, không có trần và không cần lý do (`POST /cashier/invoices`, luồng production `discount_amount`) | `mien_giam > tong_tien` → **422**; `mien_giam > 0` mà không có `ghi_chu` → **422**. Luồng production: miễn giảm > tổng → 400 | — (đọc code). Duyệt 4 mắt chưa làm (D2, chờ PO) |
| P-06 | Webhook SePay **fail-open**: chưa cấu hình token và không hosted là ai cũng POST được | Fail-closed: không có `SEPAY_WEBHOOK_TOKEN`/`SEPAY_API_KEY` → **403**, trừ khi chạy local với `DEBUG=True` rõ ràng | T: `test_sepay_webhook_fails_closed_without_token_outside_debug` |
| P-07 | Không chống xử lý trùng giao dịch SePay | Khóa idempotency `SEPAY:{id}` (hoặc `SEPAY-REF:{referenceCode}`) lưu ở `giao_dich_thanh_toan.ma_tham_chieu_cong_thanh_toan`. Giao dịch đã xử lý → trả `success=true` kèm "đã được xử lý trước đó", không ghi phiếu lần 2 | T: `test_sepay_webhook_is_idempotent_per_transaction` |
| P-08 | Khớp hóa đơn quá lỏng: regex `HD…` bắt mọi chuỗi, và bước quét dự phòng nhận khớp đầu tiên | Chỉ nhận `CLINIC HD <ref>` (định dạng FE) hoặc mã đầy đủ `HD-YYMMDD-XXXX…`. Bước quét dự phòng chỉ ghi nhận khi khớp **duy nhất** một hóa đơn và mã ≥ 10 ký tự | T: `test_sepay_does_not_treat_random_hd_text_as_invoice` |
| P-09 | Chuyển thừa tiền thì nhận im lặng. Chuyển khoản vào hóa đơn đã thu thì báo "đã thanh toán", không cảnh báo | Ghi số tiền thừa vào `ghi_chu` của giao dịch và thông báo trong response. Hóa đơn không ở `chua_thu` thì ghi log `SEPAY_RECONCILE` và trả message yêu cầu đối soát thủ công | — (đọc code) |
| P-10 | Webhook ngân hàng (`/payments/webhook`) chấp nhận chữ ký `txn\|amount`, không gồm `invoice_id` | Bỏ dạng đó, chỉ nhận HMAC của raw body hoặc `txn\|invoice_id\|amount`. Từ chối secret mặc định nằm trong code trừ khi `DEBUG=True` | — (đọc code) |
| P-11 | Chốt ca bỏ qua phiếu CHI (`so_phieu_chi=0` cố định), nên tiền mặt hệ thống bị thổi phồng đúng bằng số đã hoàn. Bỏ sót `vi_dien_tu`. Tính tổng trước khi khóa hàng (race). Chốt ca rỗng nhiều lần | `_summarize_slips`: tiền theo từng phương thức là **ròng** (thu − chi), thêm `tong_vi_dien_tu`, `tong_tien_hoan`, `so_phieu_chi` thật. Khóa `FOR UPDATE` trước rồi mới tính. Không có phiếu chưa khóa → **409**. Tiền mặt thực tế lệch mà không có `ghi_chu` → **422**. `tien_mat_thuc_te ≥ 0` | T: `test_shift_summary_nets_refunds_and_counts_ewallet` |

### 1.4 Xác thực và xử lý lỗi
Commit `fix(be): auth trung SDT va map IntegrityError ve 409`

| # | Lỗi | Sửa | Bằng chứng |
|---|---|---|---|
| U-01 | `POST /auth/register-patient` với SĐT đã có → vi phạm unique `ix_nguoi_dung_so_dien_thoai` → **500** | Kiểm tra trước → **409** "Số điện thoại đã được dùng" | T: `test_register_patient_with_taken_phone_returns_409` |
| U-02 | Mọi `IntegrityError` (unique/FK, thường do request đồng thời) đều trả **500** | Thêm handler toàn cục: `IntegrityError` → **409** kèm envelope lỗi chuẩn | (gián tiếp qua U-01) |
| U-03 | Login tra email **hoặc** SĐT bằng `scalar_one_or_none` | Tra email trước, rồi mới tra SĐT. Thêm phòng thủ khi SĐT khớp nhiều tài khoản → 401 kèm hướng dẫn. *Ghi chú:* DB đã có unique index trên SĐT nên nguy cơ "trùng SĐT làm chủ tài khoản không đăng nhập được" mà bước 1 nêu **thực tế không xảy ra** | — |

### 1.5 Đã kiểm tra, KHÔNG sửa ở bước này (lý do)

| Mục (bước 1) | Lý do chưa sửa |
|---|---|
| RBAC-04: ADMIN đọc/ghi được dữ liệu lâm sàng; S1 yêu cầu luôn 403 | Đặc tả mâu thuẫn (D3: API §3 cho admin ghi khám thể lực). Nhiều test hiện có dùng ADMIN ở luồng lâm sàng. **Cần PO chốt** |
| RBAC-05 / PAY-11: ADMIN và LE_TAN được thu/hoàn tiền; S1 PO-04 cấm ADMIN | Mâu thuẫn D2 (LT: lễ tân kiêm thu ngân). Giữ nguyên `roles[THU_NGAN, ADMIN, LE_TAN]` |
| Duyệt 4 mắt cho miễn giảm/hoàn tiền | Chưa có đặc tả chỉ định người duyệt (D2). Đã thêm trần và lý do bắt buộc (P-05) |
| Duyệt biên bản đính chính chỉ dành cho trưởng khoa | Hệ thống không có vai trò hay thuộc tính "trưởng khoa" |
| AUTH-03: logout không thu hồi access JWT (2 giờ). Refresh token và OTP lưu dạng rõ | Cần migration (`jti` / `token_version`, cột hash). Để đợt sau |
| AUTH-05: `register-patient` kích hoạt ngay, không cần OTP | Là luồng FE đang dùng. Đổi sẽ gãy FE; cần quyết định sản phẩm |
| PAY-04: hai hệ hóa đơn song song (`/billing/*` production và `/cashier/*`), phí khám 150.000 hardcode | Thay đổi kiến trúc. Chỉ thêm trần miễn giảm (P-05) |
| `ENVIRONMENT` mặc định là `development` | Giữ nguyên để không gãy local/CI. Các tác động nguy hiểm của nó (webhook, reset-demo, secret mặc định) đã được gắn thêm điều kiện `DEBUG=True` (A-06, P-06, P-10) |
| Webhook gán thu ngân mặc định = `NguoiDung` đầu tiên | Cần một "tài khoản hệ thống" riêng (migration/seed) |
| `GET /admin/shifts/schedule-matrix` với bác sĩ (F5 ở bước 1) | Xác minh lại: path chứa `/shifts`, nên được ánh xạ sang `SHIFT_SCHEDULING.view`, mà BAC_SI có quyền này → **200, không phải 403**. F5 ở bước 1 là nhận định sai |

---

## 2. Quy ước chung của API

**Base URL**
- `{VITE_API_URL}/api/v1`.
- Alias `/api/auth/*` được giữ cho tương thích ngược; FE không dùng.

**Xác thực**
- Header `Authorization: Bearer <access_token>`.
- Access token sống `ACCESS_TOKEN_EXPIRE_MINUTES`. Refresh token xoay vòng: mỗi lần refresh, token cũ mất hiệu lực.
- Route không nhận token qua query string.

**Envelope cho mọi response (thành công và lỗi)**
```json
{
  "success": true,
  "code": 200,
  "message": "Thông báo hiển thị cho người dùng",
  "data": {},
  "meta": { "page": 1, "page_size": 50, "total_items": 120, "total_pages": 3, "has_next": true, "has_prev": false },
  "errors": null
}
```
- `meta` chỉ có ở API phân trang.
- Khi lỗi: `success=false`, `code` = HTTP status, `data=null`, `errors=[{...}]`. Lỗi validation 422 có `errors[].loc/msg`.

**Bảng mã HTTP thống nhất**

| Status | Khi nào | FE xử lý |
|---|---|---|
| 200 / 201 | Thành công (201 cho tạo mới) | đọc `data` |
| 400 | Lỗi nghiệp vụ dữ liệu đầu vào (`BadRequestException`), ví dụ hoàn vượt mức | hiện `message` |
| 401 | Thiếu token, token hết hạn hoặc sai, sai mật khẩu | chạy refresh một lần; thất bại thì logout |
| 403 | Đúng người nhưng sai vai trò, hoặc không phải chủ dữ liệu (IDOR) | hiện `message`, **không** refresh |
| 404 | Không tìm thấy tài nguyên | |
| 409 | Xung đột trạng thái (thu 2 lần, hủy hóa đơn đã thu, chốt ca rỗng, trùng dữ liệu, `IntegrityError`) | tải lại dữ liệu |
| 422 | Sai schema (Pydantic) hoặc vi phạm luật nghiệp vụ (thiếu tiền, miễn giảm vượt tổng, phương thức không hợp lệ, lệch quỹ không ghi chú) | hiện lỗi theo field / `message` |
| 429 | Vượt rate-limit (login 60/phút, OTP 20/phút theo IP) | |
| 500 | Lỗi không lường trước. Lỗi nghiệp vụ không được rơi vào 500 | |

**Vai trò (`vai_tro` trong token / `TokenResponse.vai_tro`)**
- Gồm: `admin`, `bac_si`, `le_tan`, `thu_ngan`, `ky_thuat_vien`, `benh_nhan`.
- Lưu ý cho FE: **không** gộp `thu_ngan` vào `le_tan`, vì BE phân biệt hai vai trò này.

---

## 3. Contract chuẩn: Xác thực & Phân quyền

| Endpoint | Request | Response `data` | Status |
|---|---|---|---|
| `POST /auth/login` (public) | `{ "email": "<email hoặc SĐT>", "mat_khau": "..." }`. Cũng nhận `usernameOrEmail`/`password` | `TokenResponse { access_token, refresh_token, token_type:"bearer", vai_tro, role, expires_in_minutes, user_id, accessToken, refreshToken, user }` | 200; 401 sai thông tin; 403 tài khoản bị khóa/chưa kích hoạt; 422; 429 |
| `POST /auth/refresh` (public) | `{ "refresh_token": "..." }`. Cũng nhận `refreshToken` | `TokenResponse` mới (refresh token cũ mất hiệu lực) | 200; 401 token sai, hết hạn, đã xoay vòng, hoặc là access token |
| `POST /auth/logout` (auth) | — | `null` | 200; 401 |
| `GET /auth/me` / `PUT /auth/me` (auth) | PUT: các field hồ sơ | hồ sơ người dùng | 200; 401; 422 |
| `POST /auth/register-patient` (public, chặn ở bản demo) | `PatientRegisterRequest { ho_ten*, email*, mat_khau*(≥6), ngay_sinh*, so_dien_thoai?, gioi_tinh, dia_chi?, cccd_so?, nhom_mau?, tien_su_benh?, di_ung_thuoc? }` | `TokenResponse` | 201; **409** email hoặc **SĐT** đã tồn tại; 403 bản demo; 422 |
| `POST /auth/register` → `POST /auth/verify-otp` | `RegisterRequest` → `{ email, otp_code }` | `{...}` → `TokenResponse` | 201/200; 409; 400 OTP sai/hết hạn |

**Ma trận quyền cho các nhóm endpoint đã sửa** (✅ được phép, ❌ 403)

| Nhóm endpoint | ADMIN | BAC_SI | LE_TAN | THU_NGAN | KTV | BENH_NHAN |
|---|---|---|---|---|---|---|
| Ghi lâm sàng: `seal-and-sign`, `vitals`, `diagnoses`, `orders`, `complete`, `physical-exam`, `specialty` | ✅ | ✅ chỉ lượt khám mình phụ trách | ❌ | ❌ | ❌ | ❌ |
| Đơn thuốc: PUT, `validate`, `sign`, `issue`, `supersede`, `submit-gateway`, `retry-gateway` | ✅ | ✅ chỉ đơn thuộc lượt khám mình phụ trách | ❌ | ❌ | ❌ | ❌ |
| Đọc lượt khám, đơn, biên bản đính chính | ✅ | ✅ của mình | ❌ | ❌ | ❌ | ✅ chỉ hồ sơ của mình |
| `POST /clinical/allergy-check` | ✅ | ✅ | ❌ | ❌ | ❌ | ❌ |
| Ghi kết quả CLS: `POST /subclinical/orders/{id}/results`, `PUT /clinical/orders/{id}/result` | ✅ | ✅ của mình | ❌ | ❌ | ✅ | ❌ |
| `/admin/*` (legacy): đọc | ✅ | theo ma trận module | theo ma trận module | theo ma trận module | theo ma trận module | ❌ luôn |
| `/admin/*`: duyệt nghỉ, emergency, reassign, sinh ca, khóa ca, reset-demo, ghi blob | ✅ | ❌ | ❌ | ❌ | ❌ | ❌ |
| `POST /schedules/leaves`, `POST /admin/staff/doctor-leaves` | ✅ mọi bác sĩ | ✅ chỉ cho mình | ✅ mọi bác sĩ | ❌ | ❌ | ❌ |
| `POST /appointments/{id}/cancel`, `/reschedule`, `/confirm` | ✅ | ✅ lịch mình phụ trách | ✅ | ❌ | ❌ | ✅ lịch của mình |
| `/cashier/*` (trừ webhook) | ✅ | ❌ | ✅ | ✅ | ❌ | ❌ |

---

## 4. Contract chuẩn: Thanh toán

**Máy trạng thái hóa đơn (`HoaDon.trang_thai`), BE bắt buộc:**
```
chua_thu ──pay──▶ da_thu ──refund(một phần)──▶ hoan_tien_mot_phan ──refund(phần còn lại)──▶ da_hoan_tien
   │                 └──refund(toàn bộ)──────────────────────────────────────────────────────▶ da_hoan_tien
   └──cancel──▶ da_huy
```
- `pay` và `cancel` **chỉ** chạy được từ `chua_thu`; từ trạng thái khác trả 409.
- `refund` chỉ chạy được từ `da_thu` hoặc `hoan_tien_mot_phan`.
- Không có đường quay lại `chua_thu`.
- Số tiền luôn do server tính. Client chỉ gửi `so_tien_khach_tra` để kiểm tra đủ tiền, không dùng để ghi nhận.

| Endpoint (roles `THU_NGAN, ADMIN, LE_TAN`) | Request | Response `data` | Status |
|---|---|---|---|
| `GET /cashier/unbilled-encounters?page&page_size` | — | danh sách lượt khám chưa lập hóa đơn + `meta` | 200 |
| `GET /cashier/encounters/{luot_kham_id}/invoice-preview` | — | `InvoicePreview` (chỉ đọc, không ghi DB) | 200; 404 |
| `POST /cashier/invoices` | `InvoiceCreateRequest { luot_kham_id*, mien_giam=0 (≥0, ≤ tổng), ghi_chu (bắt buộc nếu mien_giam>0), include_cong_kham?, chi_dinh_ids? }` | `InvoiceResponse { id, ma_hoa_don, luot_kham_id, benh_nhan_id, tong_tien, mien_giam, thuc_thu, phuong_thuc_thanh_toan, trang_thai:"chua_thu", so_hoa_don_in, ghi_chu, ngay_thanh_toan, created_at, chi_tiet_hoa_don[] }` | 201; 404; **409** lượt khám đã có hóa đơn hiệu lực; **422** không có khoản thu / miễn giảm vượt tổng / thiếu lý do miễn giảm |
| `GET /cashier/invoices?trang_thai&tu_khoa&tu_ngay&den_ngay&ca_kham&page&page_size(≤200)` | `trang_thai`: bỏ trống = chỉ `chua_thu` và `da_thu`; `tat_ca` = mọi trạng thái (sửa ở bước 3, commit `a3f4da9`); hoặc một trạng thái cụ thể | `PendingBillsListResponse { items: PendingBillItem[] { id, ma_hoa_don, luot_kham_id, benh_nhan { mabn, ho_ten, so_dien_thoai }, tong_tien, mien_giam, thuc_thu, trang_thai, phuong_thuc_thanh_toan, ngay_thanh_toan, so_hoa_don_in, ghi_chu, created_at, cac_khoan_thu[] }, total }` (không có `meta`) | 200; 400 khoảng ngày sai |
| `GET /cashier/invoices/{invoice_id}` | — | `InvoiceResponse` | 200; 404 |
| `POST /cashier/invoices/{invoice_id}/pay` | `InvoicePayRequest { phuong_thuc_thanh_toan: tien_mat\|chuyen_khoan\|the_pos\|vi_dien_tu (alias vietqr, qr, pos), so_tien_khach_tra*: ≥ thuc_thu, ghi_chu? }` | `InvoiceResponse` (`trang_thai:"da_thu"`, `so_hoa_don_in`). Sinh `PhieuThuChi(THU)` và `GiaoDichThanhToan(THANH_CONG)`; chỉ định CLS chuyển `da_thanh_toan` | 200; 404; **409** đã thu / đã hủy / đã hoàn; **422** thiếu tiền / phương thức sai / thiếu `so_tien_khach_tra` |
| `POST /cashier/invoices/{invoice_id}/cancel?ly_do=` | query `ly_do` | `InvoiceResponse` (`da_huy`) | 200; 404; **409** không ở `chua_thu` |
| `POST /cashier/refund` | `RefundInvoiceRequest { invoice_id*, so_tien_hoan? (>0, mặc định hoàn hết phần còn lại), ly_do* (5–500 ký tự), phuong_thuc: tien_mat\|chuyen_khoan\|the_pos\|vi_dien_tu }` | `RefundInvoiceResponse { ma_phieu_chi, phieu_chi_id, hoa_don_id, ma_hoa_don, so_tien_hoan, trang_thai_hoa_don_moi, thoi_gian, nguoi_thuc_hien_id, ly_do }` | 200; 404; **400** trạng thái không hoàn được / vượt số còn lại / đã hoàn hết; **409** phiếu thu đã khóa sổ; 422 |
| `GET /cashier/shift-summary` | — | `ShiftSummaryResponse { thu_ngan_id, ten_thu_ngan, tong_hoa_don, tong_tien_mat (ròng = thu − hoàn), tong_chuyen_khoan, tong_the_pos, tong_vi_dien_tu, tong_tien_hoan, tong_doanh_thu (ròng), so_phieu_thu, so_phieu_chi }` | 200 |
| `POST /cashier/close-shift` | `CloseShiftRequest { tien_mat_thuc_te? (≥0, mặc định = tong_tien_mat), ghi_chu? (bắt buộc nếu lệch) }` | `CloseShiftResponse { ok, ma_khoa_so, thoi_gian_dong_so, tien_mat_thuc_te, chenh_lech_tien_mat, khoa_so_id, tong_ket: ShiftSummaryResponse }` | 200; **409** không có phiếu nào chưa khóa sổ; **422** lệch quỹ mà không ghi chú |
| `POST /cashier/invoices/{id}/generate-vietqr` | — | thông tin QR. Chỉ bật khi **không** hosted (`require_bank_integration`) | 200; 403 trên bản hosted |
| `GET /patient/invoices` (BENH_NHAN) | — | hóa đơn của chính bệnh nhân | 200 |

**Webhook SePay** (`POST /webhook/sepay`, alias `POST /cashier/webhook/sepay`)

*Xác thực*
- Header `Authorization: Apikey <SEPAY_WEBHOOK_TOKEN>` (hoặc `Bearer`), so khớp constant-time.
- Thiếu cấu hình token → 403. Ngoại lệ duy nhất: chạy local với `DEBUG=True`.

*Body:* `SepayWebhookPayload { id, gateway, transactionDate, accountNumber, code, content, transferType, transferAmount, referenceCode, description, … }`

*Xử lý*
1. `transferType ≠ in` → bỏ qua, trả `success=true`.
2. `transferAmount ≤ 0` → `success=false`.
3. Kiểm tra idempotency theo `SEPAY:{id}`.
4. Khớp hóa đơn theo `CLINIC HD <id|mã>` hoặc mã đầy đủ `HD-YYMMDD-XXXX`. Nếu không khớp, dùng bước quét dự phòng và chỉ nhận khi khớp **duy nhất**.
5. Thiếu tiền → `success=false`. Thừa tiền → vẫn thu, đồng thời ghi chú và cảnh báo phải hoàn lại.
6. Hóa đơn không ở `chua_thu` → `success=true`, kèm message yêu cầu đối soát thủ công.

*Response:* luôn HTTP 200 khi xác thực qua (để SePay không gửi lại liên tục), `data = { success, message, invoice_id, ma_hoa_don, amount_paid }`.

**FE phải** coi `trang_thai == "da_thu"` (đọc qua `GET /cashier/invoices/{id}`) là đã thanh toán, **không** gọi `/pay` thêm lần nữa.

**Webhook ngân hàng** (`POST /payments/webhook`, `POST /cashier/payments/webhook`)
- Chỉ bật khi không hosted.
- Header `X-Signature` = HMAC-SHA256 của raw body, hoặc của `"{transaction_code}|{invoice_id}|{amount}"`, với secret `PAYMENT_WEBHOOK_SECRET`. Secret mặc định chỉ được chấp nhận khi `DEBUG=True`.
- Idempotent theo `transaction_code` (unique).

---

## 5. Contract cần FE đối chiếu ở bước 3 (từ danh sách lệch F1–F11 ở bước 1)

| Mã | BE chuẩn sau bước 2 | FE cần làm |
|---|---|---|
| F1 | **Không có** `GET /reception/patients/{id}/packages` | Bỏ lời gọi, hoặc dùng `/reception/patients/{id}/history-summary` |
| F2 | `PUT /admin/shifts/{shift_id}/lock` (chỉ ADMIN) | Gọi `toggleLockShiftAdmin` |
| F3, F4 | `POST /compliance/prescriptions/{id}/sync`, `POST /compliance/prescriptions/sync-all` (ADMIN) | Đổi sang `syncSinglePrescriptionGateway` / `syncAllPrescriptionsGateway` |
| F5 | `GET /admin/shifts/schedule-matrix`: BAC_SI được phép (`SHIFT_SCHEDULING.view`) | Không cần sửa; kiểm tra lại trên UI |
| F6 | `POST /cashier/invoices/{id}/pay` bắt buộc `so_tien_khach_tra`; phương thức phải thuộc whitelist | Bổ sung field |
| F7 | `POST /cashier/refund` (§4) | Nút hoàn tiền gọi refund, không gọi `/pay` |
| F8 | `GET /reception/reports/audit-logs` | Sửa biến `caKham` chưa khai báo |
| F9 | Thu 2 lần → 409. Hóa đơn gộp `GOP-…` không có id thật | Bỏ lần gọi `/pay` sau khi poll thấy `da_thu`; poll theo id thật |
| F10 | `POST /cashier/close-shift { tien_mat_thuc_te, ghi_chu }`. Lệch quỹ mà không ghi chú → 422. Không có phiếu → 409 | Thêm ô nhập tiền mặt thực tế, hiển thị `tong_tien_hoan` / `tong_vi_dien_tu` |
| F11 | Không có token demo | Xóa bypass `demo-patient-access-token` |
| Mới | `mien_giam > 0` bắt buộc `ghi_chu`. `PUT /staff\|admin/collections/vouchers` **không còn** ghi vào hóa đơn thật | Màn hình nào dựa vào blob `vouchers` để ghi nhận tiền phải chuyển sang `/cashier/*` |
| Mới | Vai trò `thu_ngan` ≠ `le_tan` ở BE (lễ tân vẫn được dùng `/cashier/*`) | Bỏ `normalizeStaffRole` THU_NGAN→LE_TAN cho các màn tiếp đón |
