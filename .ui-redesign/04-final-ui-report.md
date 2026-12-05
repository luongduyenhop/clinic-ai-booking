# 04 — Nghiệm thu thị giác trên trình duyệt — Bước 4

Nhánh `ui/redesign-polish`. Soát trực tiếp trên trình duyệt với FE (Vite, cổng 3000) và BE (FastAPI) chạy thật, dữ liệu PostgreSQL cục bộ. Mỗi màn được mở ở **1440px** và **390px**. Một số lỗi bố cục của thanh điều hướng chỉ xuất hiện ở khoảng 1024–1279px, nên khoảng này cũng được đo thêm.

## Cách soát

Mỗi màn chạy một đoạn đo tự động trong trang, rồi đối chiếu bằng ảnh chụp:

- Tràn ngang toàn trang: `scrollWidth - clientWidth`.
- Phần tử vượt mép phải màn hình, trừ các vùng cuộn ngang có chủ đích.
- Chữ bị cắt cụt hoặc bị thay bằng dấu "…".
- Nút bị rớt xuống nhiều dòng.
- Độ tương phản chữ trên nền theo WCAG: 4,5:1 cho chữ thường, 3:1 cho chữ lớn.

Hiệu ứng hover, mở menu và đóng menu được thử bằng thao tác thật trên trình duyệt.

Màn đã soát:

| Nhóm | Màn | 1440px | 390px |
|---|---|---|---|
| Công khai | Trang chủ `/` | Có | Có |
| Công khai | Đặt lịch `/dat-lich`, bước 1–3 và lỗi từ máy chủ | Có | Có |
| Công khai | Đăng nhập `/login`, `/staff/login` | Có | — |
| Bệnh nhân | Tổng quan `/benh-nhan` | Có | Có |
| Quản trị | Khung `/admin`: thanh bên, đầu trang, menu "Cổng nghiệp vụ" | Có (thêm 1024px) | Có |
| Bác sĩ | Khung `/doctor` và bàn khám trống | Có | Có |
| Lễ tân | Khung `/reception/dashboard` | Có | Có |

## Trước và sau

### Trang chủ

| # | Vấn đề | Trước | Sau | Tệp |
|---|---|---|---|---|
| 1 | Tiêu đề hero ở 1440px | Chữ "khoa" rơi một mình xuống dòng cuối | Khung chữ rộng `max-w-2xl`, thêm `text-balance` và `text-pretty`; các dòng dài đều nhau | `HomeHero.jsx` |
| 2 | Chữ hero trên ảnh ở 390px | Nền tối chuyển màu từ trái sang phải, nên nửa phải của chữ nằm trên vùng ảnh sáng | Dưới 768px dùng lớp phủ gần đặc (0,78–0,86). Từ 768px trở lên vẫn chuyển màu như cũ | `index.css` (`.hero-clinic-scrim`) |
| 3 | Hàng chip chuyên khoa ở 390px | Chip xếp thành 3 dòng, đẩy danh sách bác sĩ xuống sâu | Một hàng cuộn ngang, không hiện thanh cuộn. Từ `sm` trở lên vẫn xếp nhiều dòng | `DoctorSection.jsx` |
| 4 | Lệch tiêu đề hai cột "Quy trình khám" | Tiêu đề cột phải cao hơn tiêu đề thẻ bên trái | Cột phải dùng `lg:pt-6`, hai tiêu đề thẳng hàng | `OutpatientCareGuideSection.jsx` |
| 5 | Thanh điều hướng ở 1024–1279px | Menu cần 721px nhưng chỉ còn 548px, nên đè lên nút "Đăng nhập" | Menu ngang chỉ hiện từ `xl` (1280px). Dưới mức đó dùng nút mở menu. Đã đo ở 1024px (nút menu) và 1280px (vừa 721/721px) | `UserHeader.jsx` |

### Đặt lịch khám

| # | Vấn đề | Trước | Sau | Tệp |
|---|---|---|---|---|
| 6 | Chữ "Chưa chọn" ở thẻ tóm tắt | Màu chữ gợi ý, độ tương phản **3,18:1**, không đạt | Màu chữ phụ `text-clinic-text-muted`, đạt mức 4,5:1 | `BookingSummary.jsx` |
| 7 | **Lỗi hồi quy:** máy chủ báo lỗi khi gửi, người dùng quay lại bước 2 | Thông báo lỗi thay luôn lưới giờ, người dùng không chọn lại giờ được | Lỗi gửi hiện thành hộp cảnh báo đỏ có nút "Thử lại", lưới giờ vẫn còn. Màn "Chưa tải được giờ trống" chỉ hiện khi thật sự không tải được giờ. Dòng "Còn N giờ trống" chỉ hiện khi đúng là còn giờ | `DateSlotStep.jsx` |
| 8 | Hàng 7 ngày ở 390px | 7 ô ngày ép trong 7 cột hẹp, chữ "Ngày mai" và "Tháng 12" chen chúc | Mỗi ô rộng 80px trong một hàng cuộn ngang. Từ `md` trở lên vẫn là lưới 7 cột | `DateSlotStep.jsx` |
| 9 | Trang Đặt lịch tràn ngang ở 390px | Hàng cuộn ở mục 8 kéo thẻ chính giãn ra, trang rộng 666px | Thêm `min-w-0` cho thẻ chính, không còn tràn | `BookingPage.jsx` |
| 10 | Nhãn thanh tiến trình ở 390px | "Chọn ngày giờ" và "Thông tin người khám" xuống 2 dòng | Rút gọn thành "Bác sĩ", "Ngày giờ", "Người khám", mỗi nhãn một dòng | `BookingStepper.jsx` |

### Cổng bệnh nhân

| # | Vấn đề | Trước | Sau | Tệp |
|---|---|---|---|---|
| 11 | Nút "+ Thêm người thân" ở 390px | Nút rớt xuống 2 dòng cạnh tiêu đề | Nút không co và không xuống dòng, tiêu đề tự xuống dòng khi hẹp | `PatientDashboardPage.jsx` |

### Khung nhân viên: quản trị, bác sĩ, lễ tân

| # | Vấn đề | Trước | Sau | Tệp |
|---|---|---|---|---|
| 12 | Nhãn thanh bên quản trị bị cắt | "Tuân thủ & Liên thông QG" thiếu 9px, "Đồng bộ Đơn thuốc QG (TT26)" cũng thiếu 9px | Thanh bên rộng 248px → 264px (`w-66`). Đã mở hết mọi nhóm và đo: không còn nhãn nào bị cắt | `navStyles.js` |
| 13 | Menu thả xuống ở đầu trang không đóng bằng phím Esc | Chỉ đóng khi bấm ra ngoài | Phím Esc đóng menu "Cổng nghiệp vụ", thông báo và tài khoản (quản trị), menu tài khoản (bác sĩ), menu tài khoản và ô tìm kiếm (lễ tân). Đã thử: mở là 1 menu, sau Esc còn 0 | `AdminHeader.jsx`, `DoctorHeaderProfile.jsx`, `ReceptionHeader.jsx` |
| 14 | Đầu trang bác sĩ hiện chữ "DOC" | Khi tài khoản không có mã bác sĩ, chữ giữ chỗ "DOC" hiện cạnh tên | Chỉ hiện mã khi có mã thật | `DoctorHeaderProfile.jsx` |
| 15 | Đầu trang lễ tân hiện mã vai trò thô "le_tan" | API trả vai trò `RECEPTIONIST`, nhưng bảng tên vai trò chưa có khóa này | Hiện "Lễ tân tiếp đón". Thêm khóa `RECEPTIONIST` và `CASHIER` vào bảng tên hiển thị | `ReceptionHeader.jsx` |
| 16 | Tiêu đề trang lễ tân ở 390px | "Tổng quan & Bàn làm việc Lễ tân" bị cắt "…" và có ký tự "&" thuộc danh sách CẤM | 11 tiêu đề được rút gọn, bỏ "&", viết hoa kiểu câu (ví dụ "Tổng quan lễ tân", "Thu viện phí"). Nút toàn màn hình ẩn dưới 640px để tiêu đề đủ chỗ | `ReceptionHeader.jsx` |
| 17 | Nút "Hiện thêm 12 buồng kỹ thuật / chưa gán BS" ở 390px | Nút rớt xuống 3 dòng cạnh tiêu đề thẻ | Nhãn đổi thành "Hiện thêm 12 buồng chưa gán bác sĩ". `.medpro-section-title` cho phép xuống hàng, nên nút chuyển xuống dưới tiêu đề và vẫn là một dòng | `ReceptionDashboardPage.jsx`, `index.css` |
| 18 | Tên bệnh nhân bị cắt ở bàn khám, 390px | "Đang khám dở: Lê Văn Tiế…" và "Nguyễn Hải Đ…" | Tên và tiêu đề tự xuống dòng thay vì bị cắt | `WorkstationEmptyState.jsx`, `QueuePanel.jsx` |
| 19 | Lý do khám bị cắt trong thẻ hàng đợi | Không có cách xem đủ câu | Vẫn giữ một dòng để thẻ gọn, thêm `title` để rê chuột xem đủ | `QueuePanel.jsx` |

## Kết quả đo sau khi sửa

Kết quả trên mọi màn ở bảng "Màn đã soát", cả 1440px và 390px:

- Tràn ngang toàn trang: **0px**.
- Phần tử vượt mép phải màn hình: **0**.
- Chữ không đạt tương phản: **0**.
- Chữ bị cắt: **0**, trừ lý do khám trong thẻ hàng đợi. Phần này cố ý giữ một dòng và đã có `title`.

Các nút bị công cụ đánh dấu "rớt dòng" còn lại đã được kiểm tra bằng chiều cao thật. Đây là nút có hai dòng theo thiết kế (tên kèm vai trò trên đầu trang, thẻ bệnh nhân trong hàng đợi, nhãn dưới biểu tượng ở thanh điều hướng dưới) hoặc nút chỉ có biểu tượng. Không nút chữ nào bị rớt dòng ngoài ý muốn.

Hiệu ứng: menu thả xuống mở bằng `clinic-overlay-in` 160ms, hover dùng `transition-colors` 150ms. Khung trình duyệt dùng để soát bật chế độ giảm chuyển động, nên thời lượng ở đó hiện 0,001s. Đây là hành vi đúng theo `prefers-reduced-motion`.

## Kiểm tra mã

| Lệnh | Kết quả |
|---|---|
| `npm --prefix fe test` | 120/120 đạt |
| `npm --prefix fe run lint` | Không có lỗi. Các cảnh báo đều có từ trước, không có cảnh báo mới ở dòng đã sửa |
| `npm --prefix fe run build` | Thành công |

Không đổi API, props, logic nghiệp vụ hay luồng dữ liệu. Các thay đổi là lớp CSS, chữ hiển thị, giá trị giữ chỗ hiển thị và trình nghe phím Esc để đóng menu.

## Chưa sửa ở bước này

Những mục dưới đây nằm ngoài phạm vi "tinh chỉnh vi mô" hoặc ngoài phần FE.

1. **Nội dung trang Tổng quan quản trị vẫn còn "mùi AI".** Còn liên kết kết thúc bằng "→", tiêu đề IN HOA "CỔNG GIÁM SÁT NHANH 4 PHÂN HỆ NGHIỆP VỤ", số tiền "6.850.000 đ" xuống dòng ở 390px. Để cho lượt 3 (màn nhân viên).
2. **Tên menu quản trị có "&" và viết hoa lẫn lộn**, ví dụ "Thu Ngân & VietQR", "Biểu mẫu & Mẫu in", "Nhân sự & Phân quyền", "Khoa phòng & Buồng khám". Các tên này đến từ dữ liệu khởi tạo của backend (`backend/app/core/clinic_bootstrap_seed.py`), không nằm trong mã FE. Cần đổi đồng thời ở seed backend và `fe/src/services/admin/seed/clinicSeed.json`.
3. **Cổng bệnh nhân còn token cũ** (`clinic-navy`, `clinic-cta`, `font-bold`) và 3 chỗ dùng "&" ("Viện phí & Biên lai", ...). Để cho lượt 2.
4. **Câu lỗi từ máy chủ có dấu "!"**, ví dụ "Khung giờ đã chọn không nằm trong lịch làm việc của Bác sĩ! …". Đây là văn bản do backend trả về.
5. **Ô chọn ngày gốc của trình duyệt hiện "mm/dd/yyyy"** khi trình duyệt dùng ngôn ngữ tiếng Anh. Định dạng do trình duyệt quyết định. Muốn cố định "dd/mm/yyyy" cần dùng bộ chọn ngày riêng.
6. **Trang chủ gọi `useMedicalCatalog` 3 lần**, nên khi API lỗi sẽ hiện 3 thông báo giống nhau. Việc này đã ghi từ Bước 3. Sửa cần đổi luồng dữ liệu, không thuộc phạm vi tinh chỉnh giao diện.
7. **Môi trường chạy thử:** nếu PostgreSQL cục bộ không chạy, backend tự chuyển sang SQLite (`backend/clinic_local.db`). Khi đó các tài khoản demo đăng nhập bị lỗi 401 và không có giờ trống. Trước khi soát, cần bảo đảm PostgreSQL đang chạy.
