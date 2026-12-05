# 02 — Nhật ký nền móng giao diện (Bước 2)

Nhánh: `ui/redesign-polish` · Ngày: 2026-12-04 · Đầu vào: `.ui-redesign/01-design-system.md`

Nguyên tắc đã giữ: **không đổi logic nghiệp vụ, API, props hay state.** Mọi thay đổi chỉ nằm ở className, token CSS, theme antd và cấu trúc hiển thị. Có ba ngoại lệ nhỏ, đều chỉ là thuộc tính trình bày:

- Thêm `aria-current`, `aria-expanded`, `aria-busy`, `aria-label`.
- Badge sự cố ở sidebar Lễ tân đổi khóa từ `badgeColor` sang `tone`. Đây là dữ liệu nội bộ của component, không đi qua props.
- Tiêu đề nhóm menu Admin hiển thị qua `formatSectionTitle()`. Dữ liệu seed giữ nguyên.

## 1. Kiểm tra

| Lệnh | Kết quả |
|---|---|
| `npm --prefix fe test` | 119/119 đạt (117 cũ + 2 test mới) |
| `npm --prefix fe run lint` | exit 0. Chỉ còn cảnh báo có sẵn từ trước, không có cảnh báo mới |
| `npm --prefix fe run build` | build thành công (~2,3 s). Cảnh báo chunk > 500 kB có sẵn từ trước |
| Trình duyệt (1280×800 và 375×812) | Đã soát `/admin`, `/admin/danh-muc/dich-vu`, `/admin/lich-hen` (mở modal), `/reception/dashboard`, `/doctor`, `/`. Không có lỗi console mới |

Đo lại màn `/admin` sau Bước 2 (cách đo như §0.1 của tài liệu 01):

| Vùng | Chữ đậm ≥ 600 | Chữ < 12px |
|---|---|---|
| Sidebar | 2,1% | 0% |
| Header | 19,6% | 0% |
| Nội dung trang (`main`) | 45,3% | 33,1% |

Phần nội dung trang vẫn cao vì 682 chỗ `text-[Npx]` và các lớp `font-bold` nằm trong từng trang. Phần này thuộc bước quét trang (xem §5).

## 2. Cấu hình gốc

| File | Thay đổi |
|---|---|
| `fe/src/index.css` — `@theme` | **Màu.** Token mới: `canvas`, `surface-subtle`, `chrome`, `on-chrome*`, `text-placeholder`, `accent*`, `info*`, `danger-hover`. Token cũ `clinic-*` giữ tên nhưng trỏ sang giá trị mới: navy → chrome `#00405F`, bg → `#F7F7F4`, text → `#1B1F23`, các màu trạng thái theo §1.4. Đã xóa toàn bộ `--color-medpro-*` (không còn chỗ nào dùng). 5 bộ màu avatar gộp về `surface-subtle` cộng `text-secondary`. |
| | **Font.** Thêm `--font-numeric` (Inter, chỉ cho chữ số) và `--font-mono`. `--font-weight-extrabold` và `--font-weight-black` hạ về 700 để bỏ nét đậm giả. |
| | **Thang chữ.** 9 bậc: `text-display`, `text-title`, `text-heading`, `text-subheading`, `text-body-lg`, `text-body`, `text-label`, `text-caption`, `text-metric`. Mỗi bậc kèm line-height và weight. |
| | **Bo góc.** `rounded-sm` = 4, `rounded-md` = 6, `rounded-lg` = 8. `rounded-xl`, `2xl`, `3xl` bị chặn lại ở 8px. |
| | **Bóng và blur.** `shadow-2xs`, `xs`, `sm` = không bóng. `md` trở lên và token mới `shadow-overlay` = `0 4px 16px rgba(16,24,32,.08)`. `blur-xs` và `blur-sm` = 0, nên 7 chỗ `backdrop-blur-xs` không còn làm mờ. |
| `fe/src/index.css` — `:root` / `[data-density="clinical"]` | Biến mật độ: `--clinic-control-py`, `--clinic-btn-py`, `--clinic-card-padding`, `--clinic-cell-py/px`. Cổng bệnh nhân: ô cao 44px, ô bảng 12×16. Màn nhân viên: ô cao 36px, ô bảng 8×12. Khối `clinical` **chỉ còn đổi khoảng cách**: bỏ Inter và bỏ bộ màu slate lạnh. Focus ring đổi thành viền accent 1px liền kề, cộng với viền ô thành 2px; bỏ quầng sáng 3px. Thêm token chuyển động (`--clinic-motion-fast/base`, `--clinic-ease-out/in`) và keyframes `clinic-spin`, `clinic-overlay-in/out`, `clinic-fade-in`. |
| `fe/src/index.css` — base | Nền trang dùng `canvas`. Thêm `:focus-visible` toàn cục (outline 2px accent, cách 1px). Thanh cuộn mảnh hơn. Tôn trọng `prefers-reduced-motion`. |
| `fe/src/theme/clinicTheme.js` | Xuất `CLINIC_COLORS`, `CLINIC_FONT_FAMILY`, `CLINIC_OVERLAY_SHADOW`. **Một font Be Vietnam Pro cho cả hai cổng.** Token antd: chữ `#1B1F23`, nền `#F7F7F4`, viền `#E3E3DE`/`#CBCBC4`, radius 4/6/8, `fontWeightStrong` 600, thời lượng chuyển động 120/180/240 ms. Theme bệnh nhân và theme nhân viên giờ chỉ khác `controlHeight` (44 so với 36) và padding bảng. Token cho Button, Table, Modal, Drawer, Tabs, Tag, Select, Input, InputNumber, DatePicker, Menu, Message. |
| `fe/src/App.jsx` | `ToastContainer` dùng `transition={Slide}`, `hideProgressBar`, `newestOnTop`, `theme="light"` thay cho kiểu Bounce. |

**Quyết định mới (bổ sung §5 của tài liệu 01):**

- **Chữ số dùng Inter.** Be Vietnam Pro không có `tnum`. Đo được chuỗi "1111111111" rộng 61,6px còn "0000000000" rộng 108,2px, kể cả khi bật `tabular-nums`. Vì vậy `.tabular-nums`, `.clinic-num`, ô bảng căn phải và ô sinh hiệu dùng `--font-numeric` (Inter). Đây là ngoại lệ duy nhất mà §2.1 đã dự trù.
- **Không đổi màu chữ tiêu đề ở bước này.** `text-clinic-navy` (850 chỗ) giờ ra màu chrome `#00405F`. Việc đổi tiêu đề sang màu `text` (C-09) làm khi quét từng trang, vì cùng token đó đang tô nền sidebar.
- **`clinic-amber` trỏ về màu chữ cảnh báo** `#9A5B00`. Các chấm trạng thái và thanh màu đang dùng nó vẫn đọc ra nghĩa "cảnh báo". Amber không còn dùng làm nền nút.

## 3. Component dùng chung đã nâng cấp

### 3.1. Điều hướng — Sidebar và Header

| Component | Nâng cấp |
|---|---|
| `layouts/navStyles.js` *(mới)* | Một bộ class dùng chung cho mọi khung. Phần sidebar: `sidebarAsideClass`, `sidebarItemClass`, `sidebarGroupClass`, `sidebarSubItemClass`, `SIDEBAR_*`. Phần header: `WORKBENCH_HEADER/TITLE/MAIN`, `HEADER_*`, `headerToggleClass`, `headerIconToggleClass`. Cổng bệnh nhân: `lightNavItemClass`, `bottomNavItemClass`. Thêm `formatSectionTitle`: bỏ số thứ tự "1." và đổi tiêu đề IN HOA thành chữ thường, giữ nguyên viết tắt như BI, IAM, ICD-10. |
| `layouts/AdminTemplate.jsx` | **Mục đang chọn:** trước là khối accent đặc với chữ đậm; nay là nền trắng 12% cộng vạch trái 2px, chữ 500. Icon đổi từ duotone/fill sang `regular` 18px. Bỏ chấm tròn trước mục con. Nhóm con thụt lề bằng đường kẻ mảnh. Tiêu đề nhóm thành câu thường. Thêm `aria-current` và `aria-expanded`. Sidebar rộng 248px. |
| `layouts/staff/StaffSidebar.jsx`, `components/reception/ReceptionSidebar.jsx`, `layouts/DoctorTemplate.jsx` | Cùng kiểu với Admin, nên ba cổng nhân viên giờ có chung một sidebar. Cyan chỉ còn ở logo. Badge sự cố dùng màu danger đặc, các badge khác dùng nền trong mờ. Chân sidebar gồm nút "Thu gọn menu" dạng ghost và dòng trạng thái kèm chấm xanh. |
| `layouts/staff/StaffLayout.jsx`, header trong `DoctorTemplate.jsx` | Header cao 56px. Tiêu đề trang `text-heading` màu `text`. Chip vai trò/phòng khám trung tính. Avatar tròn trung tính. Nút đăng xuất là icon button có hover màu danger. |
| `components/admin/AdminHeader.jsx` | **Các nút:** "Cổng nghiệp vụ" có trạng thái mở bằng `accent-subtle`; các icon button không viền, 36px; badge đếm dùng radius 4px. **Ba menu thả xuống** dùng chung panel (viền, `shadow-overlay`, hiệu ứng `clinic-overlay-in` 160ms); bỏ tiêu đề IN HOA. Thông báo chưa đọc dùng nền `accent-subtle`. |
| `components/reception/ReceptionHeader.jsx` | Ô tra nhanh dùng `.medpro-input` (36px, focus accent). Kết quả tìm hiện trong panel nổi, mã BN dùng font mono. Badge sự cố: danger. Badge việc chờ: warning, thay cho amber với chữ navy. Menu người dùng dùng chung panel. |
| `components/doctor/DoctorHeaderProfile.jsx` | Nút hồ sơ dạng ghost; mã bác sĩ hiển thị bằng font mono thay cho badge. Panel dùng `<dl>` cho ca trực và số ca đã khám. Nút bật/tắt nhận bệnh là `status-badge` success/warning có `aria-pressed`. Bỏ hover màu cảnh báo ở mục "Chứng chỉ". |
| `components/user/UserHeader.jsx` | **Thanh trên cùng và logo:** thanh thông tin dùng `chrome` với chữ 12px; logo bỏ `tracking-tight`. **Menu:** link có vùng bấm 40px và hover `surface-subtle`, không xuống dòng ở 1280px. **Nút:** "Hồ sơ bệnh nhân" dùng `medpro-btn-primary`, "Đăng nhập" và "Đăng xuất" dùng `medpro-btn-ghost`. **Mobile:** menu có vùng bấm 44px. |
| `layouts/PatientPortalLayout.jsx` | **Menu trái:** mục đang chọn là nền `accent-subtle` cộng vạch trái 2px, thay cho khối navy đặc. **Thanh dưới trên mobile:** chữ 12px (trước là 11px). **Sheet "Thêm":** bo 8px, trượt lên khi mở, nút đóng 44px. |

### 3.2. Buttons và Inputs (`index.css`)

| Lớp | Trạng thái |
|---|---|
| `.medpro-btn-primary` | Accent, hover `accent-hover`, active `accent-active`, không bóng |
| `.medpro-btn-secondary` *(mới)* và `.medpro-btn-outline` (giữ tên cũ) | Nền trắng, viền `border-strong`, hover `surface-subtle` |
| `.medpro-btn-ghost` *(mới)* | Nền trong suốt, chữ `text-secondary`, hover `surface-subtle` |
| `.medpro-btn-danger` | Nền trắng, viền và chữ danger, hover `danger-bg`. Bỏ kiểu hover đổi sang đỏ đặc |
| `.medpro-btn-amber` | Hiển thị như nút chính, vì amber bị cấm làm nút (C-08). Giữ tên để 11 chỗ đang dùng không bị gãy |
| Cả 6 biến thể | `:focus-visible` outline 2px accent cách 1px. `:disabled` dùng nền `surface-subtle` và chữ placeholder, thay cho kiểu opacity. Đang tải (`aria-busy="true"` hoặc `.is-loading`) hiện vòng quay 14px và khóa bấm. Cao 36px ở màn nhân viên, 44px ở cổng bệnh nhân |
| `.medpro-input`, `.custom-admin-input` | Bo 6px. Hover viền đậm hơn. Focus: viền accent cộng ring 1px. Disabled/readonly dùng `surface-subtle`. Lỗi qua `[aria-invalid="true"]` hoặc `.custom-admin-input-error`. Placeholder `#8C9196` |
| `.medpro-label`, `.auth-label` | 13/18, weight 500, cách ô nhập 8px |
| antd `Button` | **Primary, default, danger:** cùng phân cấp với nhóm `.medpro-btn-*` ở trên. **Focus-visible:** outline. **Disabled:** thống nhất kiểu `surface-subtle`. |
| antd `Input`, `Select`, `DatePicker`, `InputNumber` | Viền `border-strong`, bo 6px. Focus: accent cộng ring 1px. Trạng thái lỗi và disabled dùng token. Nhãn `Form.Item` 13px/500 |

### 3.3. Cards, Tables và Badges

| Lớp | Nâng cấp |
|---|---|
| `.medpro-card`, antd `Card` | Viền 1px `border`, bo 8px, bỏ bóng |
| `.medpro-section-title` | Cỡ 15/22, weight 600, màu `text` (trước là 12,5px đậm màu navy) |
| `.medpro-table` | **Header cột:** 13px/500 màu `text-secondary` trên nền `surface-subtle`, bỏ IN HOA. **Ô:** 14px; padding theo mật độ (8×12 ở màn nhân viên, 12×16 ở cổng bệnh nhân). **Kẻ ngang:** chỉ giữa các dòng, dòng cuối không kẻ. **Căn chỉnh:** ô `.text-right`, `.clinic-num` căn phải và dùng chữ số Inter. |
| antd `Table` | **Header và ô:** như `.medpro-table`; bỏ vạch chia dọc giữa các cột ở header. **Dòng:** hàng chọn dùng `accent-subtle`. **Căn chỉnh:** cột khai báo `align: 'right'` tự dùng chữ số Inter tabular. |
| `.medpro-badge*`, `.status-badge*` | Bo 4px thay cho dạng viên thuốc. Cỡ 12px/500 (trước là 11px/700). Năm tông: `info`, `success`, `warning`, `danger`, `neutral`. `.status-dot` lấy theo `currentColor`. |
| `components/common/StatusBadge.jsx` | Bỏ palette Tailwind thô (`emerald`, `amber`, `red`, `sky`, `slate`). Ánh xạ trạng thái sang `status-badge-{tone}`. Props giữ nguyên. |
| `components/common/DoctorAvatar.jsx` | Avatar tròn, nền `surface-subtle`, chữ `text-secondary`, weight 600, cỡ theo thang chữ. Props giữ nguyên. |
| antd `Tag`, `Descriptions`, `Segmented`, `Tabs` | **Tag:** bo 4px, 12px/500. **Descriptions:** nhãn `text-secondary` 13px/500. **Segmented:** mục chọn có viền 1px thay cho bóng. **Tabs:** gạch dưới và chữ mục chọn dùng accent. |
| `.admin-action-btn*` | Nút sửa đổi sang dạng secondary trung tính (trước là nền amber). Nút xóa dùng viền danger. Thêm focus-visible và disabled. |

### 3.4. Modals, Drawers và Toasts

| Thành phần | Nâng cấp |
|---|---|
| antd `Modal` | **Hiệu ứng:** mở bằng `clinic-overlay-in` (180ms, mờ dần cộng trượt 8px, phóng 0,98→1) thay cho zoom antd; đóng bằng `clinic-overlay-out` (120ms). Đã xác nhận trên trình duyệt rằng `animation-name` được thay. **Lớp phủ:** mask `rgba(16,24,32,.4)`, tắt `backdrop-filter` (antd v6 mặc định làm mờ). **Khung:** `.ant-modal-container` (cấu trúc mới của antd v6) bo 8px, có viền và `shadow-overlay`. Tiêu đề 17px/600 màu `text`. |
| antd `Drawer` | Tắt blur ở mask, dùng `shadow-overlay`. Header kẻ 1px, tiêu đề 17px/600. Chuyển động trượt của antd giữ nguyên nhưng thời lượng lấy từ token 180ms. |
| Dropdown, Select, DatePicker, Popover, Message, Notification | Panel nổi dùng chung một kiểu: viền 1px, bo 8px, `shadow-overlay`. Mục chọn trong Select dùng `accent-subtle`. |
| `.clinic-overlay` và `.clinic-dialog` *(mới)* | Lớp phủ và hộp thoại tự dựng có hiệu ứng mờ dần/trượt lên. Đã áp dụng cho `ReceiptModal` và `VietQrModal`. |
| Toast (`react-toastify`) | Hiệu ứng Slide. Bỏ thanh tiến trình. Nền trắng, viền 1px, vạch trái 3px theo loại, `shadow-overlay`, chữ 14px. Icon dùng màu token. |
| `components/loading/Loading.jsx` | Bỏ `backdrop-blur`, `slate`, `shadow-2xl` và `rounded-2xl`. Lớp phủ `canvas` 60% hiện sau 120ms để tránh nháy khi tải nhanh. Hộp nhỏ chứa spinner cỡ nhỏ và chữ 14px. Thêm `role="status"`. Logic `loadingCount`/`forceVisible` giữ nguyên. |
| `components/error/ApiErrorModal.jsx` | Đổi palette thô (`red-600`, `slate-700`) sang token `danger` và `text-secondary`. |

## 4. Test thêm hoặc sửa (`fe/tests/designLockFoundation.test.mjs`)

- **Test theme cũ "dual-personality fonts"** được thay bằng test "một font, một họ trung tính, một accent; chỉ khác mật độ" (quyết định §5 của tài liệu 01).
- **Test `index.css` bổ sung các khóa:**
  - token `canvas`, `text` và `shadow-overlay`
  - trần weight 700
  - `--font-numeric`
  - không còn `--color-medpro-`
  - không có `text-transform: uppercase` và không có cỡ chữ dưới 12px
  - khối `clinical` không được đổi font hay màu
- **Test mới "Foundation shell components…"** áp các quy tắc C-03 → C-07 và C-11 lên 15 file khung. Các quy tắc gồm: không comment, không `text-[Npx]`, không extrabold/black, không IN HOA hay giãn chữ, không blur hay bóng tự chế, không icon duotone, không palette thô, không `rounded-[…]`.
- **Test mới "Sidebars share one navigation style…"** khóa trạng thái active nhẹ (nền trong mờ cộng vạch 2px) cho cả 4 sidebar.

## 5. Chưa làm ở bước này (để bước quét trang)

- **Quét trang:**
  - 682 chỗ `text-[Npx]`, 205 chỗ `font-extrabold/black` (token đã hạ về 700) và 100 chỗ `uppercase` trong các trang
  - tiêu đề `text-clinic-navy` → `text-clinic-text` (C-09)
  - 25 lớp phủ modal tự dựng còn lại trong các trang
- **Câu chữ (C-14 → C-16):** dấu "&", "HIS", "RBAC", "ĐTQG" trong nhãn menu. Bước này chỉ đổi cách hiển thị, chưa đổi câu chữ.
- **Gộp hai sidebar Admin (`/admin` và `/staff`) thành một cấu hình menu (C-12, C-22).** Hai sidebar đã cùng giao diện nhưng vẫn là hai danh sách menu.
