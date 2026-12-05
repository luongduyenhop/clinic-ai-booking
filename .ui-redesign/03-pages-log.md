# 03 — Nâng cấp từng nhóm màn hình — Bước 3

Nhánh `ui/redesign-polish`. Mỗi lượt làm một nhóm 2–3 màn hình, dựa trên `01-design-system.md` và các thành phần lõi ở `02-foundation-log.md`.

## Tiến độ

| Lượt | Nhóm màn hình | Trạng thái |
|---|---|---|
| 1 | Trang chủ (`/`) và Đặt lịch khám (`/dat-lich`, gồm 3 bước và màn đặt thành công) | Xong |
| 2 | Cổng bệnh nhân: lịch hẹn, bệnh án, đơn thuốc, hóa đơn | Chưa làm |
| 3 | Màn nhân viên: tổng quan, tiếp đón, bàn khám | Chưa làm |

---

## Lượt 1 — Trang chủ và Đặt lịch khám

Lời nhắc của Bước 3 để trống tên nhóm màn hình. Lượt này chọn Trang chủ và Đặt lịch khám theo gợi ý "lượt 1 làm Trang chủ & Danh sách", vì đây là luồng người bệnh gặp đầu tiên.

### Số đo trên trình duyệt (vùng `main`, 1280px)

| Màn | Chỉ số | Trước | Sau |
|---|---|---|---|
| Trang chủ | Chữ đậm (≥ 600) | 46,6% | 14,6% |
| Trang chủ | Chữ dưới 12px | 0% | 0% |
| Trang chủ | Chữ IN HOA | 0 | 0 |
| Chân trang | Chữ đậm | 20,0% | 5,3% |
| Đặt lịch, bước 1 | Chữ đậm | chưa đo | 29,0% |

Ở bước 1 của trang Đặt lịch chỉ có 31 dòng chữ. Phần đậm là tiêu đề và tên chuyên khoa, cũng là những thứ người dùng cần chọn.

### Thành phần dùng chung mới

| Thành phần | Vị trí | Dùng cho |
|---|---|---|
| `Skeleton`, `LoadingRegion` | `components/common/ClinicStates.jsx` | Khung chờ tĩnh, không nhấp nháy. Hiện sau 200ms để tránh chớp khi tải nhanh. Có `role="status"` và nhãn cho trình đọc màn hình |
| `EmptyState` | như trên | Khối rỗng có icon, tiêu đề, một câu hướng dẫn và nút hành động |
| `ErrorState` | như trên | Khối lỗi có tiêu đề, lý do lấy từ API và nút "Thử lại" |
| `reloadPage` | `utils/helpers/reloadPage.js` | Nút "Thử lại" khi không tải được danh mục. Hook `useMedicalCatalog` chưa có hàm tải lại nên không sửa logic của hook |
| `.clinic-chip` | `index.css` | Chip lọc (ngày, chuyên khoa). Trạng thái chọn theo `aria-pressed` |
| `.clinic-choice` | `index.css` | Thẻ lựa chọn (chuyên khoa, bác sĩ, ngày). Khi chọn: nền accent nhạt và vạch trái 2px |
| `.clinic-callout` (`-danger`, `-warning`, `-info`) | `index.css` | Hộp thông báo cần hành động, tối đa 1 hộp trên màn |
| `.clinical-slot-btn[aria-pressed]`, `:disabled` | `index.css` | Ô giờ khám: trạng thái đang chọn, hết chỗ và viền focus |

### Trang chủ

| Khối | Thay đổi |
|---|---|
| `HomeHero` | Tiêu đề dùng `text-display`. Đoạn mô tả gọn lại còn 2 câu. Ô nhập dùng chiều cao chuẩn 44px, bỏ các giá trị tự chế (`min-h-[42px]`). Lỗi tải danh mục là một dòng `caption`, không còn hộp đỏ |
| `DoctorSection` | Tiêu đề `text-title`, dòng phụ hiện ngày đang xem. Chip ngày và chuyên khoa dùng `.clinic-chip`, có `aria-pressed`. Khi tải: 4 thẻ skeleton. Khi lỗi: `ErrorState` có nút thử lại. Khi không có bác sĩ: `EmptyState` có hai nút. Trong thẻ bác sĩ, tên là chữ to nhất; chuyên khoa, dịch vụ và phòng nhạt dần. Bỏ chữ lặp "Phòng Phòng 202" và "Kinh nghiệm 10 năm kinh nghiệm" (nhãn chuyển sang `sr-only`). Ô giờ đang tải dùng skeleton |
| `SpecialtySection` | Bảng dùng `.medpro-table`: header viết thường, chỉ kẻ ngang. Bỏ huy hiệu phòng. Thêm skeleton 5 dòng và `ErrorState` |
| `ClinicIntroSection` | Viết lại 4 điểm mạnh và 2 đoạn giới thiệu theo hướng nói việc người bệnh làm được. Ảnh có `figure`/`figcaption` và `loading="lazy"` |
| `OutpatientCareGuideSection` | Tiêu đề dùng thang chữ. Số bước nền xám nhạt, không đậm. Tổng đài là link `tel:` |
| `UserTemplate` (chân trang) | Bỏ "CLINIC-AI" in đậm giả, "HIS" và dòng viện dẫn thông tư. Tiêu đề cột dùng `text-label` |

### Đặt lịch khám

| Màn / bước | Thay đổi |
|---|---|
| `BookingPage` | Khi tải danh mục: skeleton theo đúng bố cục trang, không còn một dòng chữ trơn. Khi lỗi: `ErrorState` "Chưa mở được trang đặt lịch" có nút thử lại. Gợi ý từ triệu chứng hiện bằng `clinic-callout-info`. Ghi chú bảo mật là một dòng `caption`, không còn hộp xanh lá |
| `BookingStepper` | Thanh 3 bước mảnh, vạch trên màu accent cho bước đã qua và bước hiện tại, có `aria-current="step"`. Nhãn rút gọn: Bác sĩ, Ngày giờ, Thông tin người khám |
| `SpecialtyDoctorStep` | Thẻ chuyên khoa và bác sĩ dùng `.clinic-choice` và `DoctorAvatar`. Khi chuyên khoa chưa có bác sĩ: `EmptyState` gợi ý gọi tổng đài |
| `DateSlotStep` | Ô ngày dùng `.clinic-choice`, không còn khối navy đặc. Khi tải giờ: skeleton 2 buổi. Khi lỗi: `ErrorState` có nút "Tải lại khung giờ" (chuyển từ `BookingPage` vào, lỗi không còn hiện hai lần). Khi hết giờ: `EmptyState`. Bỏ chú giải "Đã kín / Quá giờ" vì danh sách chỉ hiện giờ còn trống |
| `PatientInfoStep` | Nhãn tách khỏi ô nhập (`htmlFor`/`id`) và dùng `.medpro-label`. Lỗi gắn vào ô qua `aria-invalid` và `aria-describedby`. Thêm `autoComplete` và `inputMode`. Ô lý do khám có ví dụ và dòng gợi ý. Nút gửi có `aria-busy` |
| `BookingSummary` | Danh sách `dl` gọn, mục chưa chọn hiện màu chữ gợi ý. Bỏ 4 ô icon duotone |
| `BookingSuccess` | Mã hẹn dùng font mono cỡ `metric`. Thông tin dạng `dl` kẻ ngang. Hướng dẫn là một câu thường, không còn hộp vàng |

### Câu chữ trước và sau (một số ví dụ)

| Trước | Sau |
|---|---|
| Đặt lịch khám chuyên khoa, kiểm tra triệu chứng trước khi đến | Đặt lịch khám với bác sĩ chuyên khoa |
| Sàng lọc triệu chứng AI để định hướng đúng chuyên khoa, giữ trước khung giờ bác sĩ 30 phút thực tế… | Chọn bác sĩ và giờ khám còn trống, nhận mã hẹn ngay sau khi đặt… |
| Bác sĩ có lịch trống phù hợp | Bác sĩ nào cũng được |
| Đặt lịch khám trong 3 bước | Đặt lịch khám |
| Đã áp dụng kết quả gợi ý AI: … | Theo triệu chứng bạn mô tả, nên khám … Chuyên khoa này đã được chọn sẵn. |
| Tiếp tục chọn ngày giờ / Tiếp tục xác nhận | Chọn ngày giờ / Nhập thông tin |
| Khung giờ khám khả dụng (30 phút/ca) | Chọn giờ khám |
| Bạn đã có lịch hẹn khác vào … Khung giờ đó đã được loại trừ tự động để tránh trùng lịch. | Giờ … không đặt được vì trùng với một lịch hẹn khác. Bạn chọn giờ khác bên dưới. |
| Phiếu tiếp nhận hẹn khám đã ghi nhận / Đặt lịch thành công | Đã đặt lịch |
| Phòng khám sẽ giữ khung giờ và kích hoạt tiếp nhận ưu tiên… | Bạn đến trước giờ hẹn 15 phút để lễ tân kịp xác nhận. |
| Phần mềm điều phối lâm sàng giúp rút ngắn thủ tục tại Tầng 1… | Bác sĩ đọc trước phần mô tả triệu chứng bạn gửi khi đặt lịch… |

### Giữ nguyên

- Toàn bộ state, effect, Formik, schema Yup, Redux action, lời gọi API và `buildQuickBookingPath` giữ như cũ.
- Props cũ giữ nguyên. `DateSlotStep` có thêm hai prop không bắt buộc: `onRetry` và `retryLabel`.
- Các chuỗi mà test bảo vệ vẫn còn: `aiRecommendation`, `Tải lại khung giờ`, `ShieldCheck`, `name="guestFullName"`, `Giá khám niêm yết`, `Khám tại Clinic-AI gồm 4 bước`, `115`.

### Kiểm tra

- `npm --prefix fe test`: 120/120 qua. Có thêm test "Home and booking pages use the type scale, shared states and calm copy" cho 14 file. Test kiểm tra không có `text-[Npx]`, chữ đậm hay IN HOA, token cũ, `animate-pulse`/`spin` hay dấu "&", và có đủ skeleton cùng khối lỗi.
- `npm --prefix fe run lint`: không có cảnh báo mới (`set-state-in-effect` và `purity` là cảnh báo có từ trước).
- `npm --prefix fe run build`: qua.
- Kiểm tra trên trình duyệt ở 1280px và 375px (không tràn ngang):
  - Cả 3 bước đặt lịch.
  - Lỗi trường nhập khi để trống.
  - Khối rỗng khi bác sĩ kín lịch.
  - Lỗi danh mục trên cả hai trang, giả lập mất kết nối trong trình duyệt.
- Dữ liệu demo chưa có lịch trực cho tuần này nên API trả về danh sách giờ rỗng. Lưới giờ và trạng thái đang chọn được kiểm tra bằng phản hồi giả lập trong trình duyệt. Chưa gửi lịch thật, nên màn "Đã đặt lịch" mới chỉ được kiểm tra qua build và test.

### Để lượt sau

- `UserHeader` vỡ dòng menu ở khoảng 800px: "Phân luồng triệu chứng" chồng lên "Đặt lịch khám". Lỗi này thuộc lớp nền (Bước 2).
- Trang chủ gọi `useMedicalCatalog` 3 lần, nên khi lỗi hiện 3 thông báo giống nhau. Muốn gộp thì phải chuyển hook lên `HomePage`, tức là đổi cấu trúc dữ liệu, nên chờ duyệt.
- Trang `/khao-sat-trieu-chung` (gợi ý chuyên khoa) chưa làm.
