# Trạng thái tính năng của bản demo

Tài liệu này là nguồn tra cứu chính về những gì chạy thật, chạy mô phỏng có nhãn, hoặc đang tắt trong bản demo sau Batch 9. Khi tài liệu cũ nói khác, tin tài liệu này.

## Real, Sandbox, Disabled

| Tính năng hoặc tích hợp | Trạng thái | Ghi chú |
| :--- | :--- | :--- |
| Đặt lịch, tiếp đón, hàng chờ, khám, chỉ định và kết quả CLS, bệnh án, đơn thuốc, hóa đơn, cổng bệnh nhân, quản trị, nhật ký kiểm toán | **Real** | Dữ liệu ghi vào PostgreSQL của bản demo |
| AI khảo sát triệu chứng (phía bệnh nhân) | **Real** | Mô hình học máy cục bộ chỉ gợi ý chuyên khoa, không chẩn đoán |
| Chữ ký đơn thuốc | **Real, nội bộ** | Ký điện tử nội bộ: lưu người ký, thời điểm, chuỗi xác nhận. Giao diện vẫn gọi là "ký số" (quyết định PO Batch 5). Không phải chữ ký số có chứng thư CA, không dùng USB Token |
| Khóa bệnh án và đính chính | **Real** | Bệnh án khóa thì không sửa được; muốn sửa phải lập biên bản đính chính, Admin duyệt |
| VietQR | **Real** | Ảnh QR dựng theo tài khoản nhận đã cấu hình. Chưa cấu hình tài khoản thì không hiện QR, mời thu tiền mặt |
| SePay | **Real khi có token**, không giả lập | Nhận webhook khi đặt `SEPAY_WEBHOOK_TOKEN`; giao dịch không khớp được lưu để đối soát. Bản demo không giả lập tiền về; buổi demo thu tiền mặt |
| Cổng Đơn thuốc Quốc gia | **Sandbox** có nhãn | Mã giao dịch `SANDBOX-…`, giao diện ghi "Sandbox, mô phỏng" |
| TypeSafe (chấm ưu tiên khi duyệt CLS) | **Disabled** mặc định | Chỉ bật khi cấu hình địa chỉ dịch vụ |
| Email OTP (đăng ký, quên mật khẩu, đổi mật khẩu) | **Disabled** trên demo | Giao diện ẩn khi build `VITE_DEMO_MODE=true`; backend demo không gửi email. Có đủ ở môi trường thật |
| Cloudinary | **Disabled** mặc định | Ảnh CLS lưu trên volume `cls_uploads` của máy chủ |
| Sổ sức khỏe điện tử (HSSK) | **Disabled** | Không có trên giao diện |
| Kho dược theo lô, FEFO | **Không có** | Chỉ có danh mục thuốc |
| Liệu trình, khám đoàn | **Không có** | Các trang mô phỏng đã gỡ ở Batch 8 |
| Ma trận phân quyền | **Chỉ đọc, tham khảo** | Quyền thật được kiểm ở backend theo vai trò |
| Sao lưu và khôi phục bản demo | **Không có** | Quyết định PO Batch 9. Xem `docs/demo/VAN_HANH_DEMO.md` |

Lễ tân và thu ngân là một nhóm nghiệp vụ: tài khoản lễ tân thu được tiền, tài khoản thu ngân tiếp đón được.

## Giới hạn đã chấp nhận

**An toàn và vận hành**

- Mật khẩu chung của các tài khoản demo nằm trong repo công khai (`TAI_KHOAN_DANG_NHAP.md`). PO giữ nguyên (Batch 9). Ai đọc repo cũng đăng nhập được Admin bản demo. Không nhập dữ liệu thật.
- Mỗi lần deploy hoặc chạy lại `bootstrap` thì các ca mẫu trong ngày được đặt lại. Không merge vào `develop` trong giờ nghiệm thu.
- Không có sao lưu CSDL và ảnh CLS. `down -v` mất toàn bộ dữ liệu.
- Chuỗi migration Alembic không dựng được CSDL từ rỗng; bản demo dựng bằng `create_all` rồi đánh dấu phiên bản.

**Nghiệp vụ**

- Bàn khám chỉ cho một ca "đang khám" tại một thời điểm. Muốn gọi bệnh nhân khác phải hoàn tất ca đang khám, hoặc gửi chỉ định CLS cho ca đó.
- Tạm hoãn chỉ dùng được khi bệnh nhân đã có chỉ định CLS.
- Sau khi bấm **Gọi vào khám**, màn hình nạp lại hồ sơ từ máy chủ (khoảng 1 giây). Thao tác nhập ngay trong lúc đang nạp (ví dụ bấm "Tất cả bình thường") có thể bị ghi đè; chờ nút "Gọi vào khám" biến mất rồi mới nhập.
- Chỉ nhận ảnh CLS dạng JPG/PNG, không nhận PDF.
- Số lượng thuốc làm tròn khi liều lẻ (0,5 viên × 5 ngày = 3 viên).
- Bệnh nhân chưa xem được nội dung đính chính trên cổng bệnh nhân; kết quả CLS phía bệnh nhân chưa có cờ bất thường.
- Không thanh toán một phần, không có thao tác "mở ca". Tổng thu trong lịch sử khóa sổ chưa trừ hoàn tiền.
- Hóa đơn đã thu do seed tạo không có số biên lai `BL-…`; hóa đơn thu qua hệ thống luôn có.
- Admin chưa có giao diện mở khóa đặt lịch cho bệnh nhân vắng mặt nhiều lần (có API). Seed tự gỡ khóa cho `patient01`.
- Khóa idempotency của cổng đơn thuốc nằm trong bộ nhớ; chỉ có ý nghĩa khi nối cổng thật.

## Bằng chứng kiểm thử (Batch 9)

| Hạng mục | Kết quả |
| :--- | :--- |
| Backend pytest toàn bộ trên PostgreSQL mới | Xem `docs/plans/FINAL_RELEASE_AUDIT.md` mục 6.3 |
| Test đồng thời PostgreSQL của Batch 1 | Chạy trong CI từ Batch 9 (`BATCH1_POSTGRES_TEST_URL`) |
| FE `npm test`, lint, build | Xem mục 6.3 |
| E2E 01–12, giao diện build `VITE_DEMO_MODE=true`, DB demo vừa đặt lại | Xem mục 6.3; spec 12 là luồng vàng 6 vai trò chạy liền bằng giao diện, chạy 2 lần liên tiếp sau một lần đặt lại |

E2E không chạy trong CI; chạy tay theo `docs/demo/VAN_HANH_DEMO.md`.
