# 05 — Báo cáo tổng hợp: kiểm tra & sửa lỗi toàn diện (audit/verify-and-fix)

> Nhánh `audit/verify-and-fix`, tách từ `develop` @ `054dc88`. Tổng cộng 18 commit và 5 tài liệu trong `.audit/`:
> [01](01-system-map.md) bản đồ đối chiếu · [02](02-be-contract.md) sửa BE & API contract ([02a](02a-api-contract-full.md) contract đầy đủ) · [03](03-integration-log.md) khớp nối FE–BE · [04](04-e2e-ui-log.md) E2E & giao diện · 05 (file này).

## 1. Kết quả kiểm tra hồi quy cuối cùng

Chạy lại ngày 01/12/2026 trên HEAD của nhánh. Môi trường giống CI: Python 3.11, PostgreSQL 16, `CI=true`, `DEBUG=True`, Node 24.

| Hạng mục | Lệnh | Gốc (`054dc88`) | Hiện tại |
|---|---|---|---|
| BE test suite | `python -m pytest tests -q` | 818 passed, 1 xfailed | **843 passed, 1 xfailed, 0 failed** (thêm 25 test hồi quy) |
| BE lint | `ruff check .` (cấu hình CI) | pass | **All checks passed** |
| BE compile | `python -m compileall app` | — | **OK** |
| FE test | `npm test` (node --test) | 107/107 | **117/117** |
| FE lint | `npm run lint` (oxlint) | exit 0, 169 cảnh báo, 0 lỗi | **exit 0, 169 cảnh báo, 0 lỗi** (không phát sinh cảnh báo mới) |
| FE build | `npm run build` (Vite) | OK | **OK** |
| E2E trình duyệt | Browser MCP, 6 vai trò, khoảng 80 trang, 3 kích thước màn hình | — | 0 request 4xx/5xx ngoài các mã lỗi có chủ đích; 0 lỗi runtime (xem `04`) |

1 test `xfailed` là đánh dấu có sẵn trong code gốc, không do nhánh này tạo ra.

Phần rà soát mã nguồn (`git diff develop...HEAD`) đã kiểm:
- **Không có** `console.log`, `debugger`, `print(`, `breakpoint()`, `pdb` mới.
- Không chứa bí mật, không có đường dẫn máy cục bộ (chỉ có nhắc tới trong tài liệu).
- Không commit file rác.
- Cấu hình tạm `be-local` trong `.claude/launch.json` (local, không được commit) đã khôi phục về nguyên trạng.
- Các file untracked còn lại trong working tree (báo cáo `.docx`/`.pdf`, `rea-*`, `scratch/`…) đã có từ trước khi bắt đầu audit và không thuộc PR này.

---

## 2. Lỗi nghiêm trọng đã khắc phục

### 2.1 Backend (chi tiết: `02-be-contract.md` §1)

| Mức | Lỗi | Sửa |
|---|---|---|
| 🔴 Nghiêm trọng | **Bất kỳ ai đăng nhập (kể cả bệnh nhân)** đều ký/niêm phong được bệnh án, sửa/validate/thay thế được đơn thuốc, ghi đè được kết quả CLS và sinh hiệu của người khác (IDOR) | Chỉ bác sĩ phụ trách lượt khám hoặc ADMIN (`assert_encounter_write_access`, `assert_prescription_edit_access`) |
| 🔴 Nghiêm trọng | `POST /subclinical/orders/{id}/results` khai báo 2 lần; route chỉ cần đăng nhập che mất route có phân quyền | Giữ một route có `require_roles` cộng kiểm tra phạm vi |
| 🔴 Nghiêm trọng | Guard admin suy quyền từ chuỗi con của URL: bệnh nhân đọc được danh bạ toàn bộ bệnh nhân; bác sĩ tự duyệt được đơn nghỉ và hủy lịch hàng loạt | Chặn bệnh nhân khỏi `/admin/*`; 13 thao tác nhạy cảm chỉ dành cho ADMIN |
| 🔴 Nghiêm trọng | Lễ tân/thu ngân **đổi được hóa đơn sang "đã thu" với số tiền tùy ý** và sửa phiếu đã khóa sổ qua blob JSON `/staff\|admin/collections/vouchers` | Ngừng đồng bộ blob tài chính; tiền chỉ đi qua `/cashier/*` |
| 🔴 Nghiêm trọng | Webhook SePay **không xác thực** khi chưa cấu hình token; không chống xử lý trùng giao dịch; khớp hóa đơn quá lỏng | Fail-closed (trừ local `DEBUG=True`); idempotent theo `SEPAY:{id}`; chỉ ghi nhận khi khớp duy nhất một hóa đơn |
| 🟠 Cao | Bất kỳ ai cũng tạo được đơn nghỉ cho bác sĩ bất kỳ (nghỉ đột xuất được duyệt ngay và tắt ca trực) | Bác sĩ chỉ đăng ký cho mình; ADMIN/LE_TAN đăng ký hộ |
| 🟠 Cao | Thu ngân/KTV hủy, đổi, xác nhận được mọi lịch hẹn | Chỉ chủ lịch, bác sĩ phụ trách, lễ tân, admin |
| 🟠 Cao | Hóa đơn đã hoàn tiền vẫn thu lại được; miễn giảm không có trần và không cần lý do; phương thức thanh toán tự do | Máy trạng thái chặt (chỉ thu/hủy khi `chua_thu`); miễn giảm ≤ tổng và bắt buộc lý do; whitelist 4 phương thức |
| 🟠 Cao | Chốt ca bỏ qua phiếu chi, nên tiền mặt bị thổi phồng đúng bằng số đã hoàn; bỏ sót ví điện tử; race khi tính tổng | Tính tiền ròng theo phương thức; khóa hàng trước khi cộng; chặn chốt ca rỗng; bắt buộc ghi chú khi lệch quỹ |
| 🟡 Trung bình | Chữ ký webhook ngân hàng không bao gồm `invoice_id`; chấp nhận secret mặc định nằm trong code | Bỏ dạng chữ ký đó; từ chối secret mặc định ngoài `DEBUG` |
| 🟡 Trung bình | Nhật ký truy cập y tế bị ghi bản ghi giả; `reset-demo` chạy được khi quên đặt `ENVIRONMENT` | Bỏ bản ghi giả; `reset-demo` yêu cầu thêm `DEBUG=True` |
| 🟡 Trung bình | Trùng SĐT hoặc `IntegrityError` → **500** | → **409** kèm envelope chuẩn |
| 🟡 Trung bình | `trang_thai=tat_ca` không trả hóa đơn đã hoàn/đã hủy | Trả mọi trạng thái |

Bằng chứng: `backend/tests/test_audit_security_fixes.py` gồm **25 test**. 20/21 test HTTP **fail trên code gốc** và pass trên code đã sửa.

### 2.2 Khớp nối FE–BE (chi tiết: `03-integration-log.md` §1)

| Mức | Lỗi | Sửa |
|---|---|---|
| 🔴 Nghiêm trọng | Đăng nhập bằng tài khoản demo khi BE lỗi thì FE **cấp token giả** và tự đoán vai trò `ADMIN` theo username | Bỏ bypass; không xác định được vai trò thì từ chối đăng nhập |
| 🟠 Cao | Hoàn phí gọi `/pay`; thu tiền thiếu `so_tien_khach_tra` (422); trang Quản trị viện phí **luôn trống** | Gọi `/cashier/refund`; gửi đủ payload; nạp hóa đơn thật từ API |
| 🟠 Cao | VietQR gọi `/pay` lần 2 sau khi webhook đã ghi nhận (409); QR trỏ tới **số tài khoản giả** khi chưa cấu hình | Khi phát hiện đã thu chỉ làm mới UI; ẩn QR khi tài khoản là giá trị giả |
| 🟠 Cao | Thu tiền cộng cả các khoản thêm tay mà BE không ghi nhận | Chặn cho tới khi xóa các khoản thêm tay |
| 🟠 Cao | Thu ngân bị gộp thành lễ tân nên thấy các trang mà BE trả 403 | `THU_NGAN` là vai trò riêng; menu và route theo đúng quyền BE |
| 🟡 Trung bình | 3 lời gọi hàm service không tồn tại (khóa ca, đồng bộ đơn thuốc lẻ và hàng loạt); endpoint `/packages` không tồn tại; lỗi `ReferenceError caKham` | Sửa tên hàm và endpoint |
| 🟡 Trung bình | Chốt ca không gửi tiền mặt thực tế | Thêm modal chốt ca có tổng kết và kiểm tra lệch quỹ |

### 2.3 Giao diện / E2E (chi tiết: `04-e2e-ui-log.md` §4)

| Mức | Lỗi | Sửa |
|---|---|---|
| 🟠 Cao | Phiếu thu chưa lập hóa đơn hiển thị **"Đã thu tiền"**, ô "Đã thu đủ" được tích sẵn | Nhãn lấy theo trạng thái đã lưu; ô tích chỉ có nghĩa "thu tiền khi lưu" |
| 🟠 Cao | Mobile 375px: sidebar 244px khiến nội dung còn khoảng 130px, số tiền bị cắt | Sidebar tự thu gọn khi < 1024px (cả 4 cổng); header không tràn |
| 🟡 Trung bình | Cổng bệnh nhân **thiếu chức năng hủy lịch hẹn** (đặc tả yêu cầu) | Nút hủy theo quy tắc ≥ 2 giờ, kèm modal nhập lý do |
| 🟡 Trung bình | Mọi lỗi API hiện **2 thông báo** | Khử trùng lặp tập trung giữa interceptor và antd message |
| 🟢 Thấp | Thiếu kiểm tra kết luận khi trả kết quả CLS; bộ đếm hàng đợi KTV sai; cảnh báo deprecation antd v6 trong console | Đã sửa |

---

## 3. Còn tồn đọng / cần kiểm tra thủ công thêm

### 3.1 Cần Product Owner chốt (mâu thuẫn trong đặc tả, xem `01` §6)
- ADMIN có được đọc/ghi dữ liệu lâm sàng hay không: S1 nói luôn 403, API §3 lại cho phép.
- ADMIN và lễ tân có được thu/hoàn tiền hay không: S1 PO-04 cấm, LT cho phép. **Ai duyệt hoàn tiền và miễn giảm** (cơ chế 4 mắt)?
- Có bán thuốc hay không; thời điểm thu tiền (trước CLS hay sau khám); bộ trạng thái hóa đơn, CLS và đơn thuốc chuẩn.
- Thông số: slot 15 hay 30 phút; ngưỡng AI 40% hay 60%; ca trực; tuổi được ưu tiên.

### 3.2 Cần kiểm tra với hệ thống thật / sandbox bên ngoài
| Hạng mục | Vì sao chưa kiểm được ở đây | Đề xuất |
|---|---|---|
| **SePay webhook thật** | Chỉ kiểm bằng test và request giả lập; chưa nhận giao dịch thật | Trên staging: cấu hình `SEPAY_WEBHOOK_TOKEN`, chuyển khoản thử số tiền nhỏ với nội dung `CLINIC HD <id>`, kiểm idempotency khi SePay retry, kiểm trường hợp chuyển thừa/thiếu |
| **VietQR / tài khoản nhận** | Môi trường local dùng tài khoản giả nên QR bị ẩn | Cấu hình `VITE_SEPAY_*` và cài đặt ngân hàng; quét QR bằng app ngân hàng (sandbox) |
| **Webhook ngân hàng HMAC** (`/payments/webhook`) | Chỉ bật khi không hosted | Kiểm chữ ký với đối tác ngân hàng; xác nhận chuỗi ký `txn\|invoice_id\|amount` hoặc raw body |
| **Cổng đơn thuốc quốc gia** | Dùng mock adapter | Kiểm thử với sandbox của cổng: Idempotency-Key, timeout dẫn tới UNKNOWN_RESULT, retry |
| **Thu gộp nhiều hóa đơn qua QR** | Webhook không khớp được nội dung `GOP-…` | Xác nhận thủ công, hoặc bổ sung "phiếu thu gộp" ở BE |
| **Biến môi trường khi deploy** | `ENVIRONMENT` mặc định là `development` | Bảo đảm production đặt `ENVIRONMENT=production`, `DEBUG=False` và các secret riêng (`SECRET_KEY`, `PAYMENT_WEBHOOK_SECRET`, `SEPAY_WEBHOOK_TOKEN`) |

### 3.3 Nợ kỹ thuật đã ghi nhận (chưa sửa)
- Đăng xuất không thu hồi access JWT; refresh token và OTP lưu dạng rõ (cần migration `token_version` / hash).
- `register-patient` kích hoạt ngay mà không qua OTP (quyết định sản phẩm).
- Hai hệ hóa đơn song song (`/billing/*` production và `/cashier/*`); phí khám 150.000đ hardcode trong luồng production.
- Webhook gán thu ngân mặc định là người dùng đầu tiên, nên cần một tài khoản hệ thống riêng.
- Mã hóa đơn lấy ngày theo UTC thay vì giờ phòng khám.
- Cảnh báo `antd Static function` (cần chuyển sang `App.useApp()`); polling hàng đợi KTV mỗi 3 giây; `workspace-state` bị gọi lặp 3–4 lần mỗi thao tác.
- A11y: nút tài khoản và các nút chỉ có icon thiếu `aria-label`.

### 3.4 Kịch bản trình duyệt chưa chạy
Xem `03-integration-log.md` §4 (các mục ☐), chủ yếu là:
- Webhook SePay thật hoặc giả lập trên UI.
- Thu gộp qua QR.
- Quản trị: khóa ca, đồng bộ đơn thuốc.
- Refresh token khi access token hết hạn.

---

## 4. Danh sách commit

| Commit | Nội dung |
|---|---|
| `974d69e`, `ae4c895`, `885255b` + commit chứa file này | docs(audit) |
| `6392333` | fix(be): RBAC/IDOR lâm sàng, route CLS trùng |
| `f917b40` | fix(be): RBAC admin, lịch nghỉ, lịch hẹn |
| `f9d4313` | fix(be): thanh toán: trạng thái hóa đơn, SePay, chốt ca |
| `d3450ec` | fix(be): trùng SĐT, IntegrityError → 409 |
| `d043688` | test(be): hồi quy audit |
| `a3f4da9` | fix(be): `trang_thai=tat_ca` |
| `15f83fa`, `5c827c4`, `a13c984` | fix(fe-integration) |
| `d659299`, `681432b`, `d36bdf4`, `0233fbd`, `9718b59` | fix(ui-e2e) |
