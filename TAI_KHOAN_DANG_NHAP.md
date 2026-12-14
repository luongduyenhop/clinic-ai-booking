# TỔNG HỢP TẤT CẢ TÀI KHOẢN VÀ MẬT KHẨU TRÊN HỆ THỐNG CLINIC-AI

- **Địa chỉ truy cập chính thức (HTTPS):** [https://clinic-ai.luongduyenhop.me](https://clinic-ai.luongduyenhop.me)
- **Địa chỉ IP máy chủ (HTTP):** [http://3.27.138.183](http://3.27.138.183)
- **Đường dẫn đăng nhập:** Nhân sự & Bác sĩ tại `/staff/login` · Bệnh nhân tại `/login` · Tài liệu API Swagger chỉ mở ở môi trường phát triển local (`http://127.0.0.1:8000/docs`, `DEBUG=True`) và **tắt chủ động trên VPS demo/production** để bảo mật.
- **MẬT KHẨU DÙNG CHUNG CHO TẤT CẢ CÁC TÀI KHOẢN DƯỚI ĐÂY:** **`Demo@12345678`**
- **Lưu ý an toàn (quyết định PO, Batch 9):** mật khẩu chung được giữ nguyên và công khai trong repo. Repo đang để công khai nên bất kỳ ai đọc tệp này đều đăng nhập được mọi vai trò, kể cả Admin, trên bản demo. Chỉ nhập dữ liệu giả. Kịch bản demo ở `docs/demo/KICH_BAN_DEMO.md`, vận hành và đặt lại dữ liệu ở `docs/demo/VAN_HANH_DEMO.md`.

---

## 1. KHỐI QUẢN TRỊ & NHÂN VIÊN VẬN HÀNH

| STT | Phân hệ / Vai trò | Họ tên hiển thị | Email đăng nhập | Mật khẩu | Chức năng chính |
| :---: | :--- | :--- | :--- | :--- | :--- |
| **1** | **Quản trị viên (Admin)** | Trần Minh Quân | `admin.demo@clinic-ai.test` | `Demo@12345678` | Quản trị viện phí, dashboard 7 ngày, duyệt biên bản đính chính bệnh án EMR, cấu hình hệ thống. |
| **2** | **Lễ tân & Điều phối** | Nguyễn Thảo Vy | `letan.demo@clinic-ai.test` | `Demo@12345678` | Tiếp đón, phân luồng triệu chứng AI, cấp số thứ tự, điều phối bệnh nhân vào các phòng. |
| **3** | **Thu ngân viện phí** | Phạm Thu Trang | `thungan.demo@clinic-ai.test` | `Demo@12345678` | Quầy thu ngân (`/reception/cashier`), thu tiền mặt, hiện mã VietQR (SePay chạy Sandbox), in biên lai và khóa sổ ca. Lễ tân và thu ngân là một nhóm nghiệp vụ: tài khoản này làm được cả tiếp đón. |
| **4** | **Kỹ thuật viên Cận lâm sàng** | Lê Quốc Bảo | `ktv.demo@clinic-ai.test` | `Demo@12345678` | Nhận mẫu xét nghiệm, nhập kết quả sinh hóa, upload ảnh X-quang/siêu âm lên Cloudinary, duyệt trả kết quả. |

---

## 2. KHỐI BÁC SĨ CÁC CHUYÊN KHOA LÂM SÀNG

| STT | Chuyên khoa | Bác sĩ phụ trách | Buồng khám | Email đăng nhập | Mật khẩu |
| :---: | :--- | :--- | :---: | :--- | :--- |
| **1** | **Khoa Nội tổng quát** | BS.CKI Nguyễn Văn An (Trưởng khoa) | **P101** | `doctor.demo@clinic-ai.test` | `Demo@12345678` |
| **2** | **Khoa Tim mạch & Nội** | BS.CKII Nguyễn Minh Hoàng | **P102** | `hoang.doctor@clinic-ai.test` | `Demo@12345678` |
| **3** | **Khoa Ngoại & Tiểu phẫu** | ThS.BS Trần Mai Phương | **P201** | `phuong.doctor@clinic-ai.test` | `Demo@12345678` |
| **4** | **Khoa Tai Mũi Họng & Nội soi** | BS.CKI Lê Hoàng Long | **P202** | `minh.doctor@clinic-ai.test` | `Demo@12345678` |
| **5** | **Khoa Răng & Nha khoa** | BS. Vũ Anh Dũng | **P301** | `dung.doctor@clinic-ai.test` | `Demo@12345678` |
| **6** | **Khoa Mắt & Đo khúc xạ** | BS.CKI Đỗ Thanh Thảo | **P302** | `thao.doctor@clinic-ai.test` | `Demo@12345678` |

---

## 3. KHỐI BỆNH NHÂN

Bản demo chỉ có **một** tài khoản bệnh nhân đăng nhập được. Đăng ký và quên mật khẩu bằng OTP bị ẩn khi build với `VITE_DEMO_MODE=true`; bệnh nhân dùng tài khoản dưới đây.

| Họ tên | Mã BN | Dữ liệu sẵn có sau mỗi lần nạp seed | Email đăng nhập | Đường dẫn |
| :--- | :---: | :--- | :--- | :--- |
| Đặng Minh Khôi | `BN-DEMO-0001` | Một lượt khám cũ đã khóa (`KCB-P01-HIST`: chẩn đoán I10, xét nghiệm đã duyệt, đơn thuốc đã ký, hóa đơn đã thu) và một lịch hẹn hôm nay với `doctor.demo` chưa tiếp đón (`LK-P01-<ngày>`, buổi chiều) | `patient01@clinic-ai.test` | `/login` |

### Hồ sơ bệnh nhân mẫu trong ngày (không có tài khoản đăng nhập)

Các hồ sơ dưới đây chỉ để lễ tân, bác sĩ, KTV và thu ngân thao tác. Chạy lại bootstrap sẽ đưa chúng về đúng trạng thái này.

| Họ tên | Mã BN | Trạng thái khi nạp seed |
| :--- | :---: | :--- |
| Lê Văn Tiến | `BN-TODAY-001` | Đang khám tại P101 với `doctor.demo` (`KCB-TODAY-001`) |
| Nguyễn Hải Đăng | `BN-TODAY-002` | Chờ khám P101 |
| Trần Thu Hà | `BN-TODAY-003` | Đã có chỉ định: xét nghiệm chờ tiếp nhận, X-quang chờ duyệt (`KCB-TODAY-LAB`, bác sĩ Hoàng) |
| Đỗ Minh Tuấn | `BN-TODAY-004` | Đã khóa bệnh án, hóa đơn `HD-TODAY-SEPAY-001` chờ thu |
| Phạm Quỳnh Chi | `BN-TODAY-005` | Chờ khám Tai Mũi Họng |

Ngoài ra seed tạo 25 bệnh nhân `BN-2026-0001` đến `BN-2026-0025` với lượt khám 7 ngày trước để có số liệu dashboard. Các hồ sơ này cũng không có tài khoản đăng nhập.
