# Kịch bản demo luồng vàng 6 vai trò

Kịch bản này đi đúng một lượt khám của bệnh nhân `patient01` (Đặng Minh Khôi) qua 6 vai trò. Mọi bước làm trên giao diện. Bản tự động hóa của kịch bản là `fe/e2e/12-golden-path-6-roles.spec.mjs`; spec này đã chạy qua 2 lần liên tiếp sau một lần nạp lại dữ liệu.

Tài khoản và mật khẩu xem ở `TAI_KHOAN_DANG_NHAP.md`. Nhân viên đăng nhập tại `/staff/login`, bệnh nhân tại `/login`.

## Trước khi demo

- Demo trong giờ khám: 07:30–11:30 hoặc 13:30–17:00 (giờ Việt Nam). Ngoài giờ không còn khung giờ trống trong ngày để đặt lịch.
- Nếu muốn dữ liệu sạch, đặt lại dữ liệu theo `docs/demo/VAN_HANH_DEMO.md` ít nhất 10 phút trước buổi demo.
- Sau khi nạp lại, `doctor.demo` có sẵn bệnh nhân **Lê Văn Tiến đang khám**. Bàn khám chỉ cho một ca đang khám tại một thời điểm, nên ở bước 4 bác sĩ phải xử lý ca này trước (gửi chỉ định CLS hoặc hoàn tất).
- Nếu thiếu thời gian cho bước đặt lịch, `patient01` đã có sẵn lịch hẹn hôm nay `LK-P01-<ngày>` với `doctor.demo` (buổi chiều, chưa tiếp đón). Lễ tân tiếp đón thẳng lịch này rồi đi tiếp từ bước 3.
- Ở bước 4, sau khi bấm **Gọi vào khám**, chờ nút này biến mất (hồ sơ nạp lại xong) rồi mới nhập; nhập quá sớm có thể bị ghi đè.
- Nên mở mỗi vai trò trong một cửa sổ ẩn danh hoặc một hồ sơ trình duyệt riêng để không phải đăng xuất qua lại.

## 10 bước

| Bước | Vai trò, tài khoản | Thao tác | Kết quả cần thấy |
| :---: | :--- | :--- | :--- |
| 1 | Bệnh nhân `patient01` | `/dat-lich`: chọn Khoa Nội tổng quát → BS.CKI Nguyễn Văn An → ngày hôm nay → khung giờ trống gần nhất → nhập lý do → tích đồng ý → **Xác nhận đặt lịch** | Màn hình "Đã đặt lịch" hiện mã `LK-<ngày>-BS…` |
| 2 | Lễ tân `letan.demo` (hoặc `thungan.demo`) | `/reception/check-in`: tìm dòng có mã lịch vừa đặt → **Tiếp nhận** → **Cấp STT khám và xem phiếu in** | Thông báo "Tiếp nhận thành công! Số thứ tự khám: …" |
| 3 | Lễ tân | `/reception/queue`: chọn **Mọi ca**, tìm tên bệnh nhân → **Gọi số** | Thông báo "Đã phát loa gọi số vé …" |
| 4 | Bác sĩ `doctor.demo` | `/doctor`: nếu có "Đang khám dở: Lê Văn Tiến" thì mở hồ sơ, gửi một chỉ định CLS cho ca đó. Sau đó chọn `patient01` ở hàng đợi → **Gọi vào khám** → **Tất cả bình thường** → bước Chỉ định CLS: chọn "Siêu âm tuyến giáp Doppler màu" → **Gửi 1 chỉ định sang phòng KTV** → **Ở lại ca này** | "Đã bắt đầu phiên khám…", rồi "Đã gửi 1 chỉ định Cận lâm sàng" |
| 5 | KTV `ktv.demo` | `/staff/paraclinical-work` → tab Chẩn đoán hình ảnh → tìm tên bệnh nhân → **Tiếp nhận & bắt đầu** → nhập mô tả, kết luận → **Hoàn tất kết quả** → **Duyệt & Trả kết quả** | "Đã duyệt & trả kết quả — kết quả đã khóa" |
| 6 | Bác sĩ | Tải lại hồ sơ, thấy kết luận CLS → Chẩn đoán: tìm `J02` → Đơn thuốc: thêm Paracetamol → Ctrl+S | "Đã lưu hồ sơ khám lên máy chủ." |
| 7 | Bác sĩ | **Ký số đơn thuốc** → xác nhận → **Hoàn tất và khóa bệnh án** → **Khóa bệnh án** | "Đã ký số và khóa đơn thuốc…", "Đã hoàn tất khám và khóa bệnh án" |
| 8 | Thu ngân `thungan.demo` | `/reception/cashier`: tìm hóa đơn của bệnh nhân → chọn **Chuyển khoản QR** → **Mở mã QR …** để trình chiếu mã VietQR → đóng → chọn **Tiền mặt** → **Xác nhận thu …** → In biên lai | "Đã thu viện phí và cập nhật biên lai", biên lai số `BL-…` |
| 9 | Bệnh nhân | `/benh-nhan/hoa-don`, `/benh-nhan/benh-an`, `/benh-nhan/don-thuoc`, `/benh-nhan/ket-qua-can-lam-sang` | Hóa đơn có số biên lai; bệnh án hiện lý do khám; đơn thuốc "Đã ký điện tử"; kết quả CLS đã duyệt |
| 10 | Admin `admin.demo` | `/admin` (Dashboard), `/admin/tuan-thu?tab=AUDIT` | Thẻ "Đã thu (…)" có số liệu; "Nhật ký kiểm toán (N)" có các thao tác vừa làm |

## Điều cần nói rõ với hội đồng

- Chữ ký đơn thuốc là **ký điện tử nội bộ** của hệ thống (lưu người ký, thời điểm, mã băm). Không dùng USB Token hay chứng thư số của CA.
- Mã VietQR là thật theo cấu hình tài khoản nhận. Bản demo **không** giả lập tiền về; xác nhận SePay chạy ở chế độ Sandbox có nhãn. Trong buổi demo, thu ngân thu tiền mặt.
- Cổng Đơn thuốc Quốc gia chạy **Sandbox (mô phỏng)**, giao diện có nhãn Sandbox.
- Đăng ký tài khoản và OTP bị ẩn trong bản demo. Tính năng vẫn có trong mã nguồn cho môi trường thật.
- Tình trạng từng tính năng: `docs/demo/TRANG_THAI_TINH_NANG.md`.
