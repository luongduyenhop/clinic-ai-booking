# 04 — Kiểm thử E2E thực tế trên trình duyệt & sửa lỗi giao diện

> **Bước 4**, nhánh `audit/verify-and-fix`. Đầu vào: [`01-system-map.md`](01-system-map.md) và [`03-integration-log.md`](03-integration-log.md).
>
> Có 5 commit `fix(ui-e2e)`: `d659299`, `681432b`, `d36bdf4`, `0233fbd`, `9718b59`.

## 0. Môi trường & phương pháp

| Mục | Giá trị |
|---|---|
| Backend | uvicorn `app.main:app` ở **:8000** (`ENVIRONMENT=development`, `DEBUG=True`). `GET /health` → 200 |
| Frontend | Vite dev ở **:3000** (`npm --prefix fe run dev`). Trước khi chạy đã kiểm tra hai cổng 3000 và 8000 đều trống |
| Database | PostgreSQL 16 local (pgserver), DB mới `e2e_db`, migrate `019_align_demo_runtime` và seed `scripts.seed_one_week_realistic` |
| Tài khoản | 6 vai trò lấy từ seed / `TAI_KHOAN_DANG_NHAP.md`: admin, lễ tân, thu ngân, bác sĩ, KTV, bệnh nhân |
| Trình duyệt | Browser MCP (Chromium) của Claude desktop. Viewport giả lập **1366×850** (desktop), **768×1024** (tablet), **375×812** (mobile) |

**Cách kiểm tra 3 tiêu chí ở mỗi trang và thao tác.** Một script giám sát được cài vào trang, bọc `XMLHttpRequest`/`fetch` và `console.error`, đồng thời lắng nghe `error`/`unhandledrejection`. Việc chuyển trang dùng router SPA (`history.pushState` + `popstate`) để script không bị mất. Với mỗi route, script ghi lại:
- **Network:** mọi request có status 0 hoặc ≥ 400. Các request cùng route + method + URL lặp ≥ 4 lần được đánh dấu là nghi lặp.
- **Console:** `console.error`, lỗi runtime, promise bị reject mà không xử lý.
- **UI:**
  - `scrollWidth` so với viewport, để bắt tràn ngang.
  - Danh sách phần tử vượt mép màn hình mà không nằm trong vùng cuộn.
  - Màn hình lỗi (error boundary) và trang trống.
  - Ảnh chụp màn hình để soát bằng mắt.

---

## 1. Kết quả theo vai trò: đăng nhập, đăng xuất, truy cập trái phép

| Vai trò | Đăng nhập → trang đích | Số trang đã duyệt | Network 4xx/5xx | Lỗi console (sau khi sửa) | Truy cập trái phép | Đăng xuất |
|---|---|---|---|---|---|---|
| Admin | `/admin` ✔ | 36 trang `/admin/*`, 21 trang `/staff/*`, `/doctor`, `/doctor/can-lam-sang` | 0 | 0 (*) | `/benh-nhan/*` → `/admin` ✔ | ✔ `POST /auth/logout`, token bị xóa, về `/staff/login` (desktop và mobile) |
| Lễ tân | `/reception/dashboard` ✔ | 11 trang `/reception/*` | 0 | 0 (*) | `/admin`, `/admin/phan-quyen`, `/doctor`, `/staff/permissions`, `/benh-nhan` → `/reception/dashboard` ✔ | ✔ |
| Thu ngân | `/reception/dashboard` ✔ (menu 3 mục) | dashboard, cashier, administration, reports | 0 | 0 | đã kiểm ở bước 3 | ✔ |
| Bác sĩ | `/doctor` ✔ | `/doctor`, `?tab=schedule`, `?tab=history`, `/doctor/can-lam-sang` | 0 | 0 | `/admin`, `/reception/cashier`, `/staff/permissions`, `/benh-nhan` → `/doctor` ✔ | ✔ |
| KTV | `/staff/paraclinical-work` ✔ | paraclinical-work, paraclinical | 0 | 0 | `/admin`, `/reception/cashier`, `/doctor`, `/staff/exam-workstation`, `/benh-nhan` → `/staff/paraclinical-work` ✔ | ✔ |
| Bệnh nhân | `/benh-nhan` ✔. Sai mật khẩu → 401, thông báo "Email hoặc mật khẩu không chính xác!" ngay trên form, không crash | 8 trang `/benh-nhan/*`, `/dat-lich`, `/`, `/khao-sat-trieu-chung` | 0 (ngoài 401 có chủ đích) | 0 | `/admin`, `/staff/dashboard`, `/reception/cashier` → `/benh-nhan` ✔ | ✔ |
| Chưa đăng nhập | `/admin/thu-chi` → `/staff/login` ✔ | | | | | |

(*) Lỗi console còn lại duy nhất là cảnh báo `Warning: [antd: message/Modal] Static function can not consume context like dynamic theme`. Cảnh báo này chỉ có ở bản dev và không ảnh hưởng chức năng (xem §5).

---

## 2. Luồng CRUD chính

| Luồng | Vai trò | Thao tác trên UI | Request quan sát | Kết quả |
|---|---|---|---|---|
| Tạo hồ sơ bệnh nhân: validation | Lễ tân | Bấm "Tạo hồ sơ" khi form trống | không có request | ✔ Báo "Vui lòng nhập họ và tên", "Vui lòng nhập số điện thoại" |
| Tạo hồ sơ bệnh nhân | Lễ tân | Điền họ tên, SĐT, CCCD, địa chỉ → "Tạo hồ sơ" | `POST /reception/patients` **201** → `GET` 200 | ✔ Toast thành công, modal đóng, bản ghi xuất hiện trong danh sách |
| Sửa hồ sơ | Lễ tân | "Sửa" → đổi địa chỉ → "Lưu thay đổi" | `PUT /reception/patients/32` **200** | ✔ Danh sách cập nhật |
| Tạo hồ sơ trùng SĐT | Lễ tân | Cùng SĐT | `POST` **409** | ✔ Modal vẫn mở và hiện thông điệp BE kèm mã BN. **Trước khi sửa thông điệp hiện 2 lần** (UI-01) |
| Tiếp đón walk-in | Lễ tân | Chọn khoa Nội và bác sĩ → "Cấp số khám & In phiếu" | `POST /reception/walk-in` **201** | ✔ Số NOI-03, phiếu in, dashboard được làm mới |
| Khám và khóa bệnh án | Bác sĩ | Mở hồ sơ → "Tất cả bình thường" → chẩn đoán I10/K29.7 → "Hoàn tất khám & Khóa bệnh án" → xác nhận | `PUT workspace-state` 200 → `POST /clinical/encounters/{id}/complete` **200** | ✔ Chuyển sang "Đã xong"; hồ sơ chỉ đọc. Quy tắc "đang có BN khác trong phòng" chặn đúng |
| Chỉ định CLS | Bác sĩ | Tìm "máu" → chọn "Tổng phân tích tế bào máu" → "Gửi 1 chỉ định sang phòng KTV" | `POST /subclinical/workspace-orders` **201** | ✔ BN chuyển sang "Chờ CLS"; hỏi có giải phóng bàn khám không |
| Nhập và trả kết quả CLS | KTV | "Tiếp nhận & bắt đầu" → nhập 9 chỉ số → (thiếu kết luận) → nhập kết luận → "Hoàn tất kết quả" | `POST /orders/24/start` 200 → `lab-results` **200** → `approve` **200** | ✔ Sau khi sửa: thiếu kết luận thì báo lỗi tại form và **không** gửi request (UI-03). Trước đó BE trả 422 |
| Xem kết quả CLS ở bàn khám | Bác sĩ | Tab "Có KQ CLS" | | ✔ Hiện kết luận "Công thức máu trong giới hạn bình thường" |
| Đặt lịch khám | Bệnh nhân | Khoa Răng → BS → ngày mai 09:30 → triệu chứng → (chưa tích đồng ý) → tích → "Xác nhận đặt lịch" | `GET /appointments/doctors/5/slots` 200 → `POST /appointments` **201** | ✔ Chưa tích thì báo "Bạn cần đồng ý với chính sách bảo mật"; mã LK-20261202-BS05001 |
| Hủy lịch hẹn | Bệnh nhân | "Hủy lịch hẹn" → nhập lý do → "Xác nhận hủy" | `POST /appointments/28/cancel` **200** → làm mới cổng | ✔ **Tính năng mới** (UI-04): nút khóa khi chưa có lý do; trạng thái chuyển "Đã hủy" |

---

## 3. Luồng thanh toán end-to-end

Chuỗi thao tác: lễ tân tiếp đón walk-in → bác sĩ chỉ định CLS → thu ngân lập hóa đơn và thu tiền → KTV làm xét nghiệm → bác sĩ hoàn tất → kiểm tra hóa đơn.

| Bước | Vai trò | Kết quả |
|---|---|---|
| 1. Chọn "ca khám chờ lập phiếu" của BN E2E | Thu ngân | Phiếu xem trước có 2 dòng: công khám 150.000đ và CBC 120.000đ, tổng 270.000đ. **Trước khi sửa:** nhãn ghi "Đã thu tiền" và ô "Đã thu đủ" được tích sẵn dù chưa có hóa đơn (UI-02). **Sau khi sửa:** nhãn "Chưa lập hóa đơn", ô "Thu tiền khi lưu", nút "Xác nhận thu 270.000 đ" |
| 2. "Xác nhận thu 270.000 đ" | Thu ngân | `POST /cashier/invoices` **201** → `POST /cashier/invoices/24/pay` **200** → tải lại danh sách. Phiếu chuyển "Đã thu tiền", ô "Đã thu đủ" bị khóa, nút đổi thành "Lưu cập nhật" |
| 3. KTV làm xét nghiệm (đã thu trước) | KTV | start → lab-results → approve, tất cả 200 |
| 4. Bác sĩ hoàn tất khám | Bác sĩ | `complete` 200; hệ thống báo "tự động đồng bộ hóa đơn sang Thu ngân" |
| 5. Kiểm tra trạng thái cuối qua API | Thu ngân | Lượt khám 25 có **đúng 1** hóa đơn `HD-…-E6993F`, `da_thu`, 270.000đ, 2 dòng; không còn trong danh sách chưa lập phiếu. **Không phát sinh hóa đơn trùng** |
| 6. Cổng bệnh nhân `/benh-nhan/hoa-don` | Bệnh nhân | Trang tải sạch; tài khoản patient01 chưa có hóa đơn → hiện empty state "Chưa có hóa đơn" kèm hướng dẫn |

Các luồng thanh toán phụ (hoàn tiền, khóa sổ, 409 khi thu lại, 422 khi miễn giảm không có lý do) đã được chạy trên trình duyệt ở bước 3, xem `03-integration-log.md` S-03 đến S-08.

---

## 4. Lỗi phát hiện trên trình duyệt & đã sửa

Mọi lỗi đều được sửa, sau đó **reload hoặc thao tác lại trên Browser MCP** để xác nhận lỗi đã hết.

| # | Lỗi quan sát được | Mức độ | Sửa | Commit | Xác nhận lại |
|---|---|---|---|---|---|
| UI-01 | Lỗi 409/422 **hiện 2 thông báo**: toast của interceptor và `antd message.error` của trang. Có tới 124 chỗ trong code tự báo lỗi | Trung bình | `utils/helpers/errorNotificationDedupe.js`: interceptor ghi lại nội dung lỗi vừa toast; `message.error/warning` có cùng nội dung trong 4 giây sẽ bị bỏ qua. Cài một lần ở `main.jsx`, không phải sửa 124 chỗ | `d659299` | Tạo hồ sơ trùng SĐT → còn **1** thông báo ✔ |
| UI-02 | Phiếu thu chưa lập hóa đơn hiển thị **"Đã thu tiền"** và ô "Đã thu đủ" được tích sẵn. Nút "Xác nhận thu X đ" chỉ lưu hóa đơn chờ thu khi ô chưa tích (vấn đề đã ghi ở bước 3) | Cao (gây hiểu nhầm về tiền) | `VoucherEditorForm`: nhãn lấy từ trạng thái **đã lưu** (`trangThai` hoặc `combinedPaid`): Chưa lập hóa đơn / Chờ thanh toán / Đã thu tiền / Hoàn tiền một phần / Đã hoàn tiền / Đã hủy. Ô tích = "Thu tiền khi lưu" hoặc "Chưa thu, chỉ lập hóa đơn", bị khóa khi đã thu. Nhãn nút: "Xác nhận thu X đ" / "Lập hóa đơn chờ thu" / "Lưu hóa đơn chờ thu" / "Lưu cập nhật". Các nhánh dự phòng sau khi thu (thu gộp, VietQR) set đúng trạng thái đã lưu. Sửa toast hướng dẫn | `681432b` | Chọn ca → "Chưa lập hóa đơn"; thu xong → "Đã thu tiền", ô bị khóa ✔ |
| UI-03 | Nhập kết quả xét nghiệm không có kết luận → gửi request → BE 422 | Thấp | `IndicatorResultForm`: kết luận bắt buộc khi hoàn tất (lưu nháp thì không), có dấu `*` và báo lỗi ngay tại form | `681432b` | Lần 1: 0 request, báo lỗi; lần 2: 200 ✔ |
| UI-03b | Header bàn làm việc CLS ghi "0 chờ thực hiện" trong khi bộ lọc "Chờ làm" là 2 (ca đã thu tiền có `trang_thai=da_thanh_toan` bị bỏ sót) | Thấp | `ParaclinicalWorkPage`: đếm theo cùng hàm `displayStatus` với bộ lọc | `681432b` | "1 chờ thực hiện" = Chờ làm 1 + Đang làm 0 ✔ |
| UI-04 | Cổng bệnh nhân **không có chức năng hủy lịch hẹn** (đặc tả NVKT/SP2 yêu cầu: hủy được nếu còn ≥ 2 giờ; BE đã hỗ trợ) | Trung bình (thiếu tính năng) | `patientAppointmentHelpers.getPatientCancelState`, `PatientPortalService.cancelBooking`, nút trong `AppointmentCard` (khóa và hiện lý do nếu còn < 2 giờ), modal có điều khiển với lý do ≥ 5 ký tự | `d36bdf4` | Hủy LK-20261202-BS05001 → 200, "Đã hủy" ✔ |
| UI-05 | **Mobile 375px:** sidebar cố định 244px khiến nội dung chỉ còn khoảng 130px; chữ xuống dòng từng từ, số tiền "6.920.000" bị cắt. Bộ kiểm tra tràn không bắt được vì vùng `main` có `overflow: hidden`, phải nhìn ảnh chụp mới thấy | Cao trên mobile/tablet nhỏ | `hooks/useResponsiveSidebar.js`: thu gọn mặc định khi < 1024px và theo dõi thay đổi kích thước. Áp dụng cho Admin, Doctor, Staff, Reception | `0233fbd` | 375px: sidebar 64px, nội dung 311px ✔. 1366px: vẫn 244px ✔ |
| UI-06 | Header lễ tân ở 375px tràn 40px (tiêu đề có `shrink-0 whitespace-nowrap`), đẩy avatar ra ngoài | Thấp | `ReceptionHeader`: `min-w-0` + `truncate` | `0233fbd` | `scrollWidth` 351 → 311 = width ✔ |
| UI-07 | Console có cảnh báo deprecation antd v6: `Drawer width`, `Space direction`, `Alert message` | Thấp | Đổi sang `size`, `orientation`, `title` (13 file, chỉ sửa trong thẻ mở) | `9718b59` | 6 trang trước đây có cảnh báo, sau reload còn 0 ✔. Alert vẫn hiển thị đúng title |

**Kiểm tra sau khi sửa**
- FE `npm test`: **117/117** pass (thêm `tests/audit-e2e-ui.test.mjs`).
- `npm run lint`: exit 0, **169 cảnh báo, giữ nguyên mức gốc**.
- `npm run build`: OK.
- Không sửa BE ở bước này.

---

## 5. Ghi nhận nhưng chưa sửa (đề xuất)

| Mục | Quan sát | Lý do chưa sửa / đề xuất |
|---|---|---|
| Cảnh báo `antd: Static function can not consume context` | Xuất hiện khi trang gọi `message.*` / `Modal.confirm` tĩnh | Muốn sửa phải chuyển sang `App.useApp()` ở hàng trăm chỗ; chỉ có ở bản dev |
| Polling `GET /subclinical/queue` mỗi 3 giây | Bàn làm việc KTV (`REFRESH_MS = 3000`): khoảng 14 request mỗi 40 giây | Có chủ đích (real-time) và dừng khi rời trang. Có thể tăng lên 10–15 giây hoặc dùng SSE |
| `GET /clinical/workspace-state` lặp 3–4 lần sau mỗi thao tác của bác sĩ | Nhiều effect cùng hydrate | Không phải lặp vô hạn; nên gộp lại để giảm tải |
| Mã hóa đơn lấy ngày theo UTC | Lúc 00:20 ngày 01/12 giờ VN, mã là `HD-261130-…` | Sửa ở BE: dùng giờ phòng khám (GMT+7) khi sinh mã HD/PT/GD |
| Nút tài khoản ở header không có `aria-label` khi tên bị ẩn trên mobile | Tiếp cận (a11y) | Nên thêm `aria-label="Tài khoản"` |
| Nhiều nút chỉ có icon trong bảng bệnh nhân không có tên truy cập | Tiếp cận (a11y) | Nên thêm `aria-label` |
| Toast "Đã đăng nhập" còn hiển thị khi đã sang trang khác | Hành vi mặc định của react-toastify | Không ảnh hưởng chức năng |

---

## 6. Dữ liệu tạo ra trong quá trình kiểm thử

Toàn bộ chỉ nằm trong DB local tạm `e2e_db` (không phải môi trường dùng chung):
- Bệnh nhân "Trần Kiểm Thử E2E" (BN-202612-0042).
- Lượt khám walk-in NOI-03, kèm 1 chỉ định CBC và kết quả.
- Hóa đơn `HD-…-E6993F` (đã thu 270.000đ).
- Lịch hẹn LK-20261202-BS05001 (đã hủy).
- Lượt khám #01 của seed đã được hoàn tất.
