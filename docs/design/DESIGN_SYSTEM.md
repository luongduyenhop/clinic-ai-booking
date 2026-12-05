# 01 — Design System & quy tắc chống "AI slop" — Bước 1

> Nhánh `ui/redesign-polish`, ngày 2026-12-04. **Chưa sửa code.**
> Đầu vào: giao diện đang chạy (1280×800), token hiện có (`fe/src/index.css`, `fe/src/theme/clinicTheme.js`), tài liệu tham chiếu `medpro.vn-DESIGN.md`, kế hoạch cũ `docs/plans/KE_HOACH_SUA_GIAO_DIEN_DESIGN_LOCK.md`, và `.ui-redesign/00-ux-audit.md`.

> ⚠️ **Thiếu ảnh tham khảo.** Tin nhắn yêu cầu không kèm ảnh nào. Bản này dựa trên hệ token đã "khóa" của dự án, tài liệu Medpro và số đo thực tế trên app. Khi có ảnh, phần **Color Tokens** và **Typography** sẽ được hiệu chỉnh lại. Các giá trị dễ thay đổi theo ảnh được đánh dấu *(hiệu chỉnh theo ảnh)*.

---

## 0. Chẩn đoán: giao diện đang "bị AI" ở đâu

Trang công khai (trang chủ, đăng nhập, đặt lịch) đã khá tiết chế: viền mảnh, ít bóng, không gradient, không emoji. **"Mùi AI" nằm chủ yếu ở các màn nhân viên** (Admin, Lễ tân, Thu ngân, Bác sĩ). Ở đó chữ quá nhỏ, chữ đậm tràn lan, hộp màu chồng hộp màu, và hai hệ token chạy song song.

### 0.1. Số đo trên trình duyệt (chữ hiển thị trong vùng `main`)

| Màn | Số cỡ chữ khác nhau | Chữ ≤ 11px | Chữ đậm (600–900) | Chữ IN HOA | Số màu nền khác nhau |
|---|---|---|---|---|---|
| Bàn khám bác sĩ | 8 (10 · 11 · 12 · 12.5 · 13 · 13.5 · 14 · 15) | 41/93 | 60/93 | — | — |
| Admin — Tổng quan | 7 | 65/141 (46%) | 101/141 (72%) | 11 | 11 |
| Admin — Danh mục dịch vụ | 5 | 107/283 (38%) | 224/283 (79%) | 7 | 9 |
| Admin — Thu chi | 5 | 81/208 (39%) | 116/208 (56%) | 5 | 14 |
| Phân quyền RBAC | 4 | 13/77 | 69/77 (90%) | 8 | 5 |

Gần **¾ số chữ trên màn admin là chữ đậm**, nên chữ đậm không còn giúp phân cấp. Khoảng 40% số chữ nhỏ hơn hoặc bằng 11px, quá nhỏ cho người dùng cả ngày trên màn hình phòng khám.

### 0.2. Số đo trong mã nguồn (`fe/src/**/*.jsx`, 156 file)

| Dấu hiệu | Số lần | Ghi chú |
|---|---|---|
| Cỡ chữ "tự chế" `text-[Npx]` | **682** (103 file) | `text-[11px]` 408, `text-[10px]` 121, `text-[10.5px]` 21, `text-[9.5px]` 5… |
| `font-extrabold` / `font-black` | **205** | `index.html` chỉ tải font **400–700** → trình duyệt **tự giả nét đậm** (faux bold), chữ bị nhòe |
| `font-bold` | 872 | Đậm là mặc định chứ không phải ngoại lệ |
| Nền hộp màu nhạt (`*-bg`, `surface-alt`, `surface-tint`) | **348** | Hộp xanh, hộp xanh lá, hộp vàng xếp chồng trên cùng một màn |
| Màu Tailwind thô ngoài token (`slate-*`, `teal-*`, `indigo-*`…) | 222 (13 file) | Lệch khỏi bảng màu đã khóa |
| Mã hex viết thẳng trong JSX | 81 (8 file) | |
| Token cũ `medpro-*` | **264** | Một họ token thứ hai, trùng nghĩa với `clinic-*` |
| `uppercase` | 100 | Tiêu đề kiểu "CỔNG GIÁM SÁT NHANH 4 PHÂN HỆ NGHIỆP VỤ" |
| Dấu "&" trong nhãn / tiêu đề | ~200 | "Thu viện phí & VietQR", "Nhân sự, Bác sĩ & CCHN" |
| Icon `weight="fill"` / `"duotone"` | 100 | Icon tô đặc dùng để trang trí |
| Bo góc | 6 giá trị (2 · 4 · 6 · 8 · 28px · full) | |
| Gradient / emoji | 0 / 0 | Đã bị test `designLockFoundation` chặn — giữ nguyên |

### 0.3. Quan sát bằng mắt

| # | Dấu hiệu "AI" | Ở đâu |
|---|---|---|
| S-01 | **Hai hệ điều hướng cho cùng một người.** Cùng tài khoản Admin: `/admin` dùng tiêu đề nhóm đánh số IN HOA ("1. ĐIỀU HÀNH & THỐNG KÊ BI") kèm mục con có chấm tròn, còn `/staff/*` dùng chữ thường với nhãn khác ("Tổng quan" và "Trung tâm Điều hành BI") | Sidebar Admin và Staff |
| S-02 | **Chữ quá nhỏ, đậm khắp nơi**, không có cấp chữ rõ: tiêu đề khối, nhãn và giá trị cùng 11–12px đậm | Bàn khám, Thu ngân, Danh mục |
| S-03 | **Hộp màu chồng hộp màu.** Ví dụ bước đặt lịch: thẻ tóm tắt chứa một hộp xanh nhạt, ngay dưới lại có hộp xanh lá | Đặt lịch, Bàn khám ("Đang khám dở"), Lễ tân |
| S-04 | **Màu được dùng để trang trí.** Một con số KPI tô cam ("1 lượt") dù không phải cảnh báo; nhãn trạng thái có tới 5–6 màu trên một màn | Bàn khám, Lễ tân |
| S-05 | **Bộ ba "eyebrow + tiêu đề + phụ đề" ở mọi khối.** Ví dụ "CLINIC-AI / Lịch hẹn và hồ sơ khám của bạn / Đăng nhập / Đăng nhập để…" | Đăng nhập, Đăng ký, Cổng bệnh nhân |
| S-06 | **Mũi tên "→" và link "Xem…" ở mọi ô KPI** ("Xem lưu lượng →", "Đồng bộ ĐTQG →", "Kiểm soát CCHN →") | Admin — Tổng quan |
| S-07 | **Văn phong hệ thống, thuật ngữ nội bộ.** "Tra cứu hồ sơ hành chính trực tiếp từ CSDL", "cập nhật từ hệ thống điều phối", "kích hoạt tiếp nhận ưu tiên", HIS / BI / RBAC / CCHN / ĐTQG xuất hiện trong nhãn cho người dùng | Toàn app |
| S-08 | **Mã thô và số 0 ở đầu**: `#01`, `#02`, `TICKET-02`, `le_tan` | Hàng đợi bác sĩ, header nhân viên |
| S-09 | **Thanh tab trùng sidebar**: Danh mục có 7 tab có icon, lặp lại đúng 7 mục con của sidebar | Admin — Danh mục |
| S-10 | **Ảnh minh họa dàn dựng/AI** (bác sĩ đi hành lang, buổi tư vấn) không phải ảnh phòng khám thật | Trang chủ |
| S-11 | **Lớp phủ tải dữ liệu làm mờ cả trang** (`backdrop-blur`) | Mọi lần gọi API |
| S-12 | **Tiêu đề màu navy** cho mọi heading → giống template, làm loãng màu thương hiệu | Toàn app |

---

## 1. Color Tokens

**Nguyên tắc:** một họ trung tính ấm (không dùng trắng tinh làm nền trang), **một** màu nhấn, bốn màu trạng thái. Navy chỉ dùng cho khung (sidebar, footer), không dùng cho chữ.

### 1.1. Nền, bề mặt, viền

| Token | Hex | Dùng cho | Thay cho token cũ |
|---|---|---|---|
| `canvas` | `#F7F7F4` | Nền trang (cả cổng bệnh nhân lẫn màn nhân viên) — trắng ngà rất nhạt *(hiệu chỉnh theo ảnh)* | `clinic-bg` `#FAF9F5` / clinical `#F8FAFC` |
| `surface` | `#FFFFFF` | Thẻ, bảng, form, modal | `clinic-surface` |
| `surface-subtle` | `#F0F0EC` | Header bảng, ô chỉ đọc, hàng đang hover, nền nhóm trong form | `clinic-bg-muted`, `surface-tint` |
| `border` | `#E3E3DE` | Viền thẻ, đường kẻ chia, viền bảng | `clinic-border` `#E7E5E0` / `#E2E8F0` |
| `border-strong` | `#CBCBC4` | Viền ô nhập, checkbox; đường chia khi cần nhấn mạnh | `clinic-border-strong` |
| `chrome` | `#00405F` | Nền sidebar nhân viên, footer công khai (màu thương hiệu duy nhất ngoài accent) | `clinic-navy` / `navy-dark` |
| `on-chrome` / `on-chrome-muted` | `#FFFFFF` / `#C9D3DA` | Chữ trên sidebar/footer (11.1 : 1 / 7.3 : 1) | `on-navy-muted` |

### 1.2. Chữ

| Token | Hex | Tương phản trên `surface` / `canvas` | Dùng cho |
|---|---|---|---|
| `text` | `#1B1F23` | 16.6 / 15.4 | Tiêu đề, giá trị, nội dung chính. **Tiêu đề không tô navy** |
| `text-secondary` | `#4B5259` | 7.9 / 7.4 | Nhãn ô nhập, mô tả, cột phụ trong bảng |
| `text-muted` | `#62686E` | 5.6 / 5.3 (4.9 trên `surface-subtle`) | Meta: giờ tạo, mã phụ, chú thích. Vẫn đạt AA |
| `text-placeholder` | `#8C9196` | 3.2 | **Chỉ** dùng cho placeholder và icon phụ, không dùng cho thông tin |

### 1.3. Màu nhấn — duy nhất một màu

| Token | Hex | Dùng cho |
|---|---|---|
| `accent` | `#0077AA` | Nút chính, link, ô đang focus, tab/mục đang chọn (chữ trắng trên nền accent đạt 5.0 : 1) |
| `accent-hover` | `#005F8A` | Hover/active của nút chính; **chữ accent đặt trên nền accent-subtle** (6.3 : 1) |
| `accent-subtle` | `#EAF4F9` | Nền hàng/thẻ đang được chọn, mục menu đang mở trên nền sáng |

**Bỏ khỏi giao diện:** cyan `#00B5F1` (logo vẫn dùng được), amber `#FFB54A` làm nút, mọi màu "trang trí" khác. Avatar chữ cái đầu chỉ dùng `surface-subtle` + `text-secondary`, bỏ 5 bộ màu avatar.

### 1.4. Màu trạng thái

Mỗi trạng thái gồm 3 sắc: chữ/icon, nền nhạt, viền. Chỉ dùng cho **trạng thái thật** (đã thu / chờ thu / lỗi / cờ đỏ…), không dùng để trang trí con số hay khối.

| Trạng thái | Chữ | Nền | Viền | Ví dụ dùng |
|---|---|---|---|---|
| `success` | `#0E7A4E` | `#EBF6F0` | `#BFE3CF` | Đã thu tiền, đã trả kết quả, đã khám |
| `warning` | `#9A5B00` | `#FDF5E6` | `#F1D9A8` | Chờ thanh toán, chờ lâu > 30 phút, giấy phép sắp hết hạn |
| `danger` | `#B42318` | `#FDF0EE` | `#F4C7C0` | Lỗi, đã hủy, **cờ đỏ / nguy kịch**, nút xóa |
| `info` | dùng `accent-hover` | `accent-subtle` | `#CDE4EF` | Thông báo trung tính (không lập thêm màu xanh thứ hai) |
| `neutral` | `text-secondary` | `surface-subtle` | `border` | Nháp, chưa bắt đầu, không áp dụng |

Tối đa **4 màu trạng thái trên một màn**. Trạng thái nào không cần người dùng hành động thì dùng `neutral`.

---

## 2. Typography & Spacing

### 2.1. Font

| Vai trò | Font | Lý do |
|---|---|---|
| Toàn bộ giao diện (bệnh nhân **và** nhân viên) | **Be Vietnam Pro** 400 · 500 · 600 · 700 | Thiết kế cho dấu tiếng Việt, đã là font thương hiệu ở cổng bệnh nhân. Dùng một font cho cả hai cổng giúp sản phẩm trông như một hệ thống, không phải hai app ghép lại. Bỏ Inter ở màn nhân viên (font mặc định của mọi app "AI") |
| Mã hồ sơ, mã hóa đơn, mã ICD | `ui-monospace, SFMono-Regular, Consolas, monospace` — 13px, weight 500 | Phân biệt mã với chữ thường mà không cần tô màu hay in đậm |
| Số tiền, chỉ số sinh hiệu, cột số trong bảng | Be Vietnam Pro + `font-variant-numeric: tabular-nums` | Chữ số thẳng cột. **Bước 2 phải kiểm tra font có `tnum`**; nếu không có, chỉ cột số dùng Inter (ngoại lệ duy nhất) |

### 2.2. Thang cỡ chữ (cố định, không dùng `text-[Npx]`)

| Token | Cỡ / dòng | Weight | Dùng cho |
|---|---|---|---|
| `display` | 32 / 40 | 600 | Chỉ tiêu đề hero trang chủ |
| `title` | 22 / 30 | 600 | Tiêu đề trang (mỗi trang đúng 1) |
| `heading` | 17 / 24 | 600 | Tiêu đề khối/section |
| `subheading` | 15 / 22 | 600 | Tiêu đề thẻ, tên bệnh nhân trong danh sách |
| `body-lg` | 16 / 26 | 400 | Đoạn văn dài ở trang công khai và cổng bệnh nhân |
| `body` | 14 / 22 | 400 | Mặc định ở màn nhân viên: ô bảng, giá trị form |
| `label` | 13 / 18 | 500 | Nhãn ô nhập, header bảng, tab, nút nhỏ (viết thường, **không IN HOA**) |
| `caption` | 12 / 16 | 400 | Chú thích, thời gian, helper text. **12px là cỡ nhỏ nhất** |
| `metric` | 28 / 32 | 600 · tabular | Số KPI |

- **Weight:** 400 cho nội dung, 500 cho nhãn và nhấn nhẹ, 600 cho tiêu đề và nút. 700 chỉ dùng cho `display` và số tiền tổng trên hóa đơn. **Cấm 800/900.**
- **Nhấn mạnh bằng màu chữ** (`text` so với `text-secondary`), không bằng in đậm. Mục tiêu sau Bước 2: chữ đậm (≥ 600) ≤ 25% số chữ trên một màn.
- **Độ dài dòng** của đoạn văn tối đa ~72 ký tự.
- **Viết hoa:** chỉ chữ đầu câu và tên riêng.

### 2.3. Khoảng cách — lưới 4px

Thang: `4 · 8 · 12 · 16 · 20 · 24 · 32 · 40 · 48 · 64`. Không dùng giá trị ngoài thang.

| Ngữ cảnh | Màn nhân viên (dày) | Cổng bệnh nhân / công khai (thoáng) |
|---|---|---|
| Padding trong thẻ | 16 | 24 |
| Khoảng cách giữa các khối | 24 | 32 – 48 (giữa các section trang chủ: 64) |
| Nhãn → ô nhập | 8 | 8 |
| Giữa các ô trong form | 16 | 20 |
| Chiều cao ô nhập / nút | 36 | 44 (vùng chạm trên điện thoại) |
| Ô bảng | dòng cao 40, padding 8 × 12 | dòng cao 48, padding 12 × 16 |
| Lề nội dung trang | 24 | 24 (mobile 16) |

Quy tắc gần–xa: khoảng cách **trong** một nhóm luôn nhỏ hơn khoảng cách **giữa** các nhóm. Dùng khoảng trắng để chia nhóm trước, rồi mới dùng viền, cuối cùng mới dùng nền màu.

---

## 3. Surface & Borders

### 3.1. Bo góc — 3 giá trị

| Token | Giá trị | Dùng cho |
|---|---|---|
| `radius-sm` | 4px | Badge trạng thái, tag, checkbox, phím tắt (`F2`) |
| `radius-md` | 6px | Nút, ô nhập, select, ô ngày, tab, mục sidebar |
| `radius-lg` | 8px | Thẻ, bảng, modal, drawer, popover |
| `full` | 9999px | **Chỉ** avatar và công tắc (switch) |

Bỏ `rounded-xl`, `rounded-2xl`, `rounded-3xl`, `rounded-[28px]`, `rounded-[2px]`. Badge trạng thái dùng `radius-sm` thay vì dạng viên thuốc, trông bình tĩnh và giống hồ sơ bệnh án hơn.

### 3.2. Viền và độ nổi

- **Viền 1px `border` là cách duy nhất để tách bề mặt tĩnh.** Thẻ, bảng, khung form không đổ bóng.
- **Bóng chỉ dành cho lớp nổi** (dropdown, popover, modal, toast, drawer): một token duy nhất `shadow-overlay: 0 4px 16px rgba(16, 24, 32, 0.08)` kèm viền 1px.
- **Không lồng thẻ trong thẻ.** Bên trong thẻ chia nhóm bằng đường kẻ 1px hoặc khoảng trắng.
- **Hộp màu (callout):** tối đa 1 trên mỗi màn, chỉ cho thông tin cần hành động (cảnh báo, lỗi). Ghi chú thường viết thành dòng chữ `caption` có icon nhỏ, không đóng hộp.
- **Focus:** viền 2px `accent`, cách 1px (outline), không dùng quầng sáng mờ.
- **Phân tách bảng:** chỉ kẻ ngang giữa các dòng; header nền `surface-subtle`; không kẻ dọc, không tô xen kẽ (zebra).
- **Trạng thái đang chọn:** nền `accent-subtle` cộng vạch trái 2px `accent`, không dùng viền dày hay đổ bóng.

---

## 4. Danh sách CẤM (Anti-AI-Slop Rules)

Mỗi quy tắc có cách kiểm tra để đưa vào `fe/tests/designLockFoundation.test.mjs` ở Bước 2.

| # | Cấm | Thay bằng | Kiểm tra |
|---|---|---|---|
| C-01 | Gradient trong UI (nút, nền, chữ, viền); scrim chỉ được phép trên ảnh hero | Màu đặc từ token | `bg-gradient\|linear-gradient\|from-` (đang có test) |
| C-02 | Emoji trong nút, menu, tiêu đề, toast | Icon Phosphor `regular` hoặc không icon | Regex emoji (đang có test) |
| C-03 | Glow, neon, bóng có màu, `backdrop-blur`, bóng trên thẻ tĩnh | Viền 1px; `shadow-overlay` cho lớp nổi | `shadow-(md\|lg\|xl\|2xl)\|backdrop-blur\|shadow-\[` |
| C-04 | `font-extrabold`, `font-black` (không có file font → nét đậm giả) | 600 | `font-(extrabold\|black)` = 0 |
| C-05 | Cỡ chữ tự chế `text-[Npx]` và mọi cỡ < 12px | Token thang chữ §2.2 | `text-\[[0-9.]+px\]` = 0 |
| C-06 | Nhãn IN HOA + giãn chữ làm tiêu đề ("CỔNG GIÁM SÁT…", "DANH SÁCH BẢN GHI…") | Viết thường, `heading` | `uppercase\|tracking-(wide\|wider\|widest)` = 0 |
| C-07 | Màu Tailwind thô (`slate-*`, `teal-*`, `indigo-*`…), hex trong JSX, token cũ `medpro-*` | Token `clinic-*` mới | Regex palette + `#[0-9a-f]{6}` + `medpro-` trong `.jsx` = 0 |
| C-08 | Hơn một màu nhấn; cyan/amber làm nút; tô màu con số để "cho đẹp" | `accent` duy nhất; màu trạng thái chỉ cho trạng thái | Review |
| C-09 | Tiêu đề tô màu navy/accent | `text` | `text-clinic-navy` trên thẻ heading = 0 |
| C-10 | Hộp màu chồng hộp màu; hơn 1 callout trên màn; thẻ lồng thẻ | Khoảng trắng → viền → (cuối cùng) nền | Review |
| C-11 | Icon tô đặc/duotone để trang trí; icon trước mọi nhãn và tiêu đề | Icon chỉ cho hành động, điều hướng, trạng thái; `weight="regular"` | `weight="(fill\|duotone)"` ≤ chỗ thật sự cần |
| C-12 | Tiêu đề nhóm menu đánh số ("1. ĐIỀU HÀNH…"), chấm tròn trước mục con | Một sidebar chung cho Admin và Staff, nhãn viết thường | Review |
| C-13 | Bộ ba eyebrow + tiêu đề + phụ đề ở mọi khối; phụ đề nhắc lại tiêu đề | Chỉ tiêu đề; phụ đề khi thật sự thêm thông tin | Review |
| C-14 | Văn phong marketing/hệ thống: "khép kín", "hợp nhất", "trọn vẹn", "thời gian thực", "chuẩn hóa", "kích hoạt", "hệ thống điều phối", "CSDL" | Câu ngắn, nói việc người dùng làm được | Danh sách từ cấm (mở rộng test copy hiện có) |
| C-15 | Viết tắt nội bộ trong nhãn cho người dùng: HIS, BI, RBAC, ĐTQG; mã enum thô (`le_tan`, `DANG_KHAM`); mã có số 0 đầu (`#01`, `TICKET-02`) | "Hệ thống nhân viên", "Tổng quan", "Phân quyền", "Lễ tân", "Đang khám", "STT 2" | Regex + review |
| C-16 | Dấu "&" trong tiêu đề, nhãn, menu | "và" hoặc dấu phẩy | `' & '` trong chuỗi hiển thị = 0 |
| C-17 | Dấu chấm than trong toast; câu chào dài | Câu trần thuật ngắn | Đang có test |
| C-18 | Mũi tên "→" và link "Xem…" trong mọi ô KPI | Cả ô bấm được (nếu cần), không có mũi tên | `→` trong JSX = 0 |
| C-19 | Lớp phủ tải dữ liệu che toàn trang; skeleton nhấp nháy gradient | Spinner/skeleton tĩnh cục bộ trong khối đang tải | Review `Loading.jsx` |
| C-20 | Ảnh stock dàn dựng/AI về bác sĩ; ảnh dùng chung cho nhiều bác sĩ | Ảnh thật của phòng khám, hoặc không ảnh (avatar chữ cái đầu) | Review |
| C-21 | Dữ liệu bịa để giao diện "đầy" (nhóm máu `O+` mặc định, số liệu giả) | "Chưa xác định" / "—" | `'O+'` làm giá trị mặc định = 0 |
| C-22 | Thanh tab lặp lại mục sidebar; hai đường dẫn tới cùng một trang trên một màn | Một hệ điều hướng | Review |
| C-23 | Hơn 1 nút chính (nền `accent`) trong một vùng thao tác | 1 nút chính + nút viền/nút chữ | Review |

---

## 5. Nhật ký quyết định

| Ngày | Quyết định | Lý do |
|---|---|---|
| 2026-12-04 | **Một font Be Vietnam Pro cho cả hai cổng**, bỏ Inter ở màn nhân viên | Inter là font mặc định của mọi app sinh bởi AI. Be Vietnam Pro thiết kế cho dấu tiếng Việt và đã là font thương hiệu. Thay thế quy tắc "dual-personality fonts" trong `clinicTheme.js` và test của nó |
| 2026-12-04 | **Một họ trung tính ấm** cho cả hai mật độ (bỏ bộ `slate` lạnh ở `[data-density="clinical"]`) | Hiện cổng bệnh nhân ấm, màn nhân viên lạnh → hai sản phẩm. Mật độ khác nhau chỉ ở spacing, không ở màu |
| 2026-12-04 | **Accent duy nhất `#0077AA`**, cyan chỉ còn trong logo, bỏ amber khỏi nút | `#0077AA` đã là CTA khóa từ trước và đạt AA với chữ trắng; cyan `#00B5F1` không đạt AA |
| 2026-12-04 | **Cỡ chữ tối thiểu 12px**, thang 9 bậc cố định | 40% chữ ở màn admin đang ≤ 11px; nhân viên đọc màn hình cả ngày |
| 2026-12-04 | **Tiêu đề màu `text`, không tô navy** | Navy dành cho khung (sidebar/footer). Tô màu mọi tiêu đề làm loãng màu thương hiệu |

## 6. Việc của Bước 2 (sau khi duyệt)

1. Thay khối `@theme` trong `fe/src/index.css` và `LOCKED_BASE_TOKENS` trong `fe/src/theme/clinicTheme.js` theo §1–§3. Giữ tên `clinic-*` để giảm số file phải sửa; ánh xạ `medpro-*` → `clinic-*` rồi xóa `medpro-*`.
2. Thêm token thang chữ vào `@theme` (`--text-title`, `--text-heading`…), rồi thay 682 chỗ `text-[Npx]` và 205 chỗ `font-extrabold/black`.
3. Mở rộng `designLockFoundation.test.mjs` với các quy tắc C-03 → C-07, C-16, C-18, C-21.
4. Thống nhất sidebar Admin/Staff (C-12), bỏ thanh tab danh mục (C-22).
5. Soát lại bằng trình duyệt: lặp lại bảng đo §0.1 và so sánh trước/sau.
