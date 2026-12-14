# BATCH 6 – CASHIER + PATIENT RECORDS · Phase A Audit (Patch 6.0)

- Nhánh kiểm tra: `develop` @ `d21fcb2` (đã gồm Batch 4, PR #123, và Batch 5, PR #124).
- Phạm vi: khóa bệnh án → hóa đơn → thu ngân thu tiền (tiền mặt, VietQR, SePay) → biên lai → ca thu ngân → cổng bệnh nhân (hồ sơ, hóa đơn, biên lai).
- Cách làm: đọc code FE → API → service → DB (chỉ đọc), đối chiếu từng điểm thanh toán với code và test Batch 1 (`test_batch1_*`). Tái hiện các lỗi chính bằng pytest chọn lọc trên DB riêng `clinic_b6`; file test để ngoài repo. Chưa sửa dòng code nào.
- PR đang mở cần tránh: #121 chỉ sửa `PatientBanner`, `QueuePanel`, `WorkstationEmptyState`, `WorkstationHeaderBar`, `examHelpers.js`. Batch 6 không cần đụng các file này.
- Batch 7 (Admin + RBAC) đang audit song song. Các điểm giao nhau ghi ở mục 4.3.

---

## 1. Baseline

Số liệu đo trên đúng commit `d21fcb2` sau khi merge Batch 5 (dùng lại, không chạy lại):

| Hạng mục | Kết quả |
|---|---|
| Backend toàn bộ (PostgreSQL mới, Python 3.11) | 918 passed, 11 skipped, 0 failed (9m29s) |
| Ruff | pass |
| FE `npm test` | 179/179 |
| FE `npm run lint` | 0 lỗi, 168 cảnh báo |
| FE `npm run build` | pass |
| E2E 01–08 | 7/8. Chỉ spec 03 (thu ngân) fail vì tìm nút "Hôm nay" |
| CI + deploy VPS của `d21fcb2` | xanh |

Test hiện có cho thanh toán khá đầy đủ ở tầng webhook (14 hàm test trong `test_batch1_vietqr_sepay.py`, 4 test đồng thời trong `test_batch1_postgres_concurrency.py`) và tự tạo hóa đơn khi khóa bệnh án (6 test trong `test_p0_auto_invoice_on_complete.py`). Chưa có test hay E2E nào cho: hủy CLS sau khi đã lập hóa đơn, người thu của giao dịch SePay, biên lai, cổng bệnh nhân sau khi thanh toán, và luồng EMR → hóa đơn → thu tiền → cổng bệnh nhân.

Tái hiện trong Phase A (pytest chọn lọc, 3 test tạm để ngoài repo, DB `clinic_b6`): cả 3 đều fail trên code hiện tại, đúng như mô tả ở P0-1, P1-1, P1-3.

---

## 2. Bản đồ luồng thực tế (FE → BE)

| Bước | FE gọi | Backend |
|---|---|---|
| Khóa bệnh án | `POST /clinical/encounters/{id}/complete` | `complete_encounter` → `cashier_service.ensure_invoice_for_completed_encounter` (savepoint): tạo hóa đơn `chua_thu` (công khám + CLS chưa lập) hoặc bổ sung vào hóa đơn chờ thu. `nguoi_lap_id` = bác sĩ khóa |
| Thêm CLS khi đang có hóa đơn chờ thu | `POST /clinical/encounters/{id}/orders`, workspace | `sync_pending_invoice_if_exists` thêm dòng CLS vào hóa đơn chờ thu |
| Hủy CLS | `POST /subclinical/orders/{id}/cancel` (bác sĩ, KTV, Admin) | `cancel_subclinical_order` chỉ đổi trạng thái chỉ định, **không** đụng hóa đơn |
| Danh sách thu ngân (`/reception/cashier`, poll 15s) | `GET /cashier/unbilled-encounters`, `GET /cashier/invoices` | `cashier_query_service` |
| Lập hóa đơn tại quầy | `GET /cashier/encounters/{id}/invoice-preview`, `POST /cashier/invoices` | `estimate_encounter` (giá từ `BacSi.gia_kham_mac_dinh` hoặc dịch vụ `KHAM_LAM_SANG_CO_BAN`, CLS theo `don_gia_tai_thoi_diem`). Không tính thuốc |
| Thu tiền mặt | `POST /cashier/invoices/{id}/pay` (`tien_mat`) | `pay_invoice`: khóa dòng, kiểm số tiền ≥ phải thu, ghi `PhieuThuChi` + `GiaoDichThanhToan`, đổi CLS sang `da_thanh_toan`, ghi audit `COLLECT_FEE` |
| VietQR | `VietQrModal` tự dựng QR từ cấu hình ngân hàng (bootstrap), nội dung `CLINIC <mã HĐ> <mã BN>`; poll `GET /cashier/invoices/{id}` | Không gọi API sinh QR |
| SePay | (ngân hàng) `POST /cashier/webhook/sepay` | `cashier_webhook_service`: token, chỉ tiền vào, đúng số tiền, chống trùng, khóa dòng, gọi `pay_invoice` với nguồn `CONG_SEPAY` |
| Xác nhận chuyển khoản thủ công | Nút "Xác nhận đã thu" trong `VietQrModal` (có hộp xác nhận "đã kiểm tra sao kê"), trang "Đối soát VietQR" | `POST /cashier/invoices/{id}/pay` (`chuyen_khoan`, nguồn `TAI_QUAY`) |
| Thu gộp / Thu nhanh | Nút trong nhóm bệnh nhân | Lập hóa đơn còn thiếu rồi gọi `/pay` lần lượt từng hóa đơn |
| Biên lai thu ngân | `ReceiptModal` dựng từ dữ liệu form | Không có API biên lai riêng |
| Ca thu ngân | `GET /cashier/shift-summary`, `POST /cashier/close-shift` | Tổng hợp `PhieuThuChi` chưa khóa sổ **của người đang đăng nhập**; ghi `KhoaSoCaTruc` |
| Bệnh nhân | `GET /patient/medical-records`, `/patient/prescriptions`, `/patient/lab-results`, `/patient/invoices` | `patient_service`: chỉ bệnh nhân, chỉ dữ liệu của mình; đơn và bệnh án theo quy tắc khóa của Batch 5; CLS chỉ trạng thái đã duyệt |

**Vai trò lễ tân và thu ngân.** Theo nghiệp vụ người dùng xác nhận, lễ tân và thu ngân là một người. Code đang mô hình hóa như sau:

- Hai enum riêng `LE_TAN` và `THU_NGAN` (`models/user.py:10,12`), hai tài khoản demo `letan.demo` (Nguyễn Thảo Vy) và `thungan.demo` (Phạm Thu Trang) (`scripts/seed_demo.py:27,29`).
- **Lễ tân là tập cha.** Lễ tân gọi được mọi API thu ngân (`cashier_role_guard`, `routers/cashier.py:40`, kể cả `/refund` và `/close-shift`) và mọi API tiếp đón (`routers/reception.py:57-59`).
- FE: lễ tân vào toàn bộ `/reception/*`, có mục "Thu viện phí" ở menu. Thu ngân chỉ vào `dashboard`, `cashier`, `billing-audit`, `administration`, `reports` (`portalAccess.js:36-53`), không vào được tiếp nhận hay hàng đợi.
- Thông tin ngân hàng cho VietQR được trả cho mọi vai trò nhân viên qua `/staff/bootstrap`.
- Ca thu ngân tính theo người đăng nhập, nên lễ tân tự chốt ca của mình được.

Kết luận: luồng "một người lễ tân vừa tiếp đón vừa thu tiền, xem hóa đơn, in biên lai" **không bị chặn ở đâu**, cả backend lẫn FE. Chiều ngược lại, tài khoản thu ngân không tiếp đón được. Chỗ lệch duy nhất là ma trận phân quyền hiển thị ở trang Admin: `LE_TAN` không có module `CASHIER_BILLING` (`admin_rbac_service.py:30-35`), trái với guard thật. Mục này thuộc Batch 7 (ma trận không được tạo cảm giác đã áp dụng).

Không dùng ở FE: `/billing/*`, `/payments/webhook`, `/cashier/encounters/{id}/fee-sheet`, `/cashier/encounters/{id}/create-invoice`, `/cashier/invoices/{id}/generate-vietqr` (luồng hóa đơn song song trên các bảng `*_production`), và `services/billing/sepay_service.py`.

---

## 3. Kết quả audit

### 3.1 P0 — sai bệnh nhân, lộ dữ liệu, ghi sai tiền, hồ sơ đã khóa vẫn sửa được

| # | Lỗi | Bằng chứng | Tái hiện |
|---|---|---|---|
| P0-1 | **Hủy chỉ định CLS sau khi đã lập hóa đơn thì hóa đơn vẫn tính tiền CLS đó.** Hủy chỉ đổi `ChiDinh.trang_thai`; dòng hóa đơn và tổng tiền giữ nguyên. Đồng bộ hóa đơn chỉ biết **thêm** dòng, không bao giờ bớt. Nếu hóa đơn đã thu thì CLS vẫn hủy được (trạng thái `da_thanh_toan` không bị chặn) và không có cảnh báo cần hoàn tiền | `subclinical_service.py:337-366` (đặt `da_huy` ở dòng 362, không gọi billing); `cashier_service.py:342-356` (`_add_lines_to_pending_invoice` chỉ cộng), `385-407` | Đã tái hiện: bác sĩ chỉ định X-quang 200.000đ → thu ngân lập hóa đơn 350.000đ (công khám 150.000đ + X-quang) → bác sĩ hủy X-quang (200) → hóa đơn vẫn 350.000đ, vẫn có dòng "X-quang", `/pay` thu đủ 350.000đ |

Không tìm thấy lỗi P0 nào khác: không lộ hóa đơn chéo bệnh nhân, không thu nhầm bệnh nhân, webhook không tự xác nhận sai số tiền (xem 3.4).

### 3.2 P1 — sai dữ liệu, báo thành công giả, hỏng luồng chính

| # | Lỗi | Bằng chứng |
|---|---|---|
| P1-1 | **Giao dịch SePay của hóa đơn tự tạo (khi khóa bệnh án) bị ghi người thu là bác sĩ.** Webhook lấy người thu = `thu_ngan_id` hoặc `nguoi_lap_id` (bác sĩ khóa hồ sơ), nếu không có thì lấy người dùng có id nhỏ nhất. Hệ quả: hóa đơn có `thu_ngan_id` = bác sĩ; phiếu thu nằm trong "ca" của bác sĩ nên báo cáo ca và khóa sổ của thu ngân thiếu khoản chuyển khoản này, còn phiếu thu thì không bao giờ được khóa sổ. Đã tái hiện: khóa bệnh án → hóa đơn `thu_ngan_id=None`, `nguoi_lap_id`=bác sĩ → webhook SePay hợp lệ → `thu_ngan_id` và `PhieuThuChi.nhan_vien_id` đều = bác sĩ. Test Batch 1 không bắt được vì hóa đơn mẫu đã gán sẵn thu ngân | `cashier_webhook_service.py:197-202`, `cashier_service.py:454, 528`, `cashier_shift_service.py:72` (`_open_slips_query` lọc theo `nhan_vien_id`) |
| P1-2 | **Nút "Thu nhanh" / "Thu gộp (n)" ghi nhận thanh toán ngay bằng một cú bấm, không hộp xác nhận, phương thức lấy từ phiếu đang mở ở khung bên phải** (có thể là phiếu của bệnh nhân khác). Nếu phiếu đang mở để "Chuyển khoản", mọi hóa đơn của bệnh nhân được ghi `chuyen_khoan` thành công mà không qua QR, không qua bước "đã kiểm tra sao kê" của Batch 1, rồi hiện "Đã thu toàn bộ … đ" | `PatientVoucherGroups.jsx:103-110`, `useCashierPageLogic.js:551-592` (dòng 558: `form?.hinhThuc`) |
| P1-3 | **Biên lai phía bệnh nhân không đúng nghĩa biên lai.** Nút "In / Tải biên lai" hiện với mọi hóa đơn, kể cả chưa thu và đã hủy, và in tiêu đề "BIÊN LAI VIỆN PHÍ ĐIỆN TỬ". API `/patient/invoices` không trả số biên lai (`so_hoa_don_in`), phương thức thanh toán, giờ thanh toán (chỉ in ngày), mã giao dịch. Hóa đơn hoàn tiền một phần hiện "Đã thu 0đ". Đã tái hiện: sau khi thu tiền, bản ghi trả cho bệnh nhân không có `so_hoa_don_in` và `phuong_thuc_thanh_toan` | `PatientBillingPage.jsx:129-136`, `patientInvoiceReceipt.js:87-113`, `patient_service.py:590-627` (dòng 610: `thuc_thu` chỉ khi `da_thu`) |
| P1-4 | **Biên lai thu ngân sai người thu và thiếu số biên lai.** "Người thu" luôn là người đang đăng nhập (không phải người đã thu); nếu thiếu tên thì in cứng "Phạm Thu Trang" (tên tài khoản `thungan.demo`), nên sai khi người thu thật là lễ tân. Số chứng từ in mã hóa đơn, không phải số biên lai `BL-…` hay mã phiếu thu `PT-…`. Không API nào trả lịch sử giao dịch (`GiaoDichThanhToan`: mã giao dịch, nguồn tại quầy/SePay, mã tham chiếu ngân hàng, trạng thái), nên thu ngân không tra được giao dịch SePay | `ReceiptModal.jsx:31, 40`, `cashierVoucherMappers.js:77`, `cashier_query_service.py:101-117` (không có tên thu ngân hay giao dịch) |
| P1-5 | (chưa tái hiện, suy từ code) **Thêm CLS hoặc khóa bệnh án đúng lúc thu ngân đang thu tiền có thể gắn dòng mới vào hóa đơn vừa thu.** `sync_pending_invoice_if_exists` và `ensure_invoice_for_completed_encounter` đọc hóa đơn chờ thu không khóa dòng, rồi cộng tiền và thêm dòng. Nếu `/pay` (đang giữ `FOR UPDATE`) commit trước, lệnh cập nhật vẫn chạy trên hóa đơn đã `da_thu`: tổng tiền tăng nhưng phiếu thu giữ số cũ, CLS mới bị coi là "đã lập hóa đơn" nên không bao giờ được thu. Nếu tái hiện được thì nâng lên P0 (ghi sai tiền) | `cashier_service.py:229-248, 385-432` |
| P1-6 | **E2E thu ngân hỏng và chưa có E2E luồng chính.** Spec 03 bấm "Hôm nay" trong khi nút này nằm trong khung "Bộ lọc ngày và ca" chỉ hiện sau khi bấm mở; các bước sau (In biên lai, nút QR) cần có hóa đơn, nhưng `seed_demo` không tạo hóa đơn nào (chỉ dọn hóa đơn demo cũ) và spec 03 chạy trước 07/08, nên DB vừa reset không có hóa đơn nào. Chưa có E2E EMR → hóa đơn → thu tiền → cổng bệnh nhân (một mục trong Definition of Done) | `fe/e2e/03-cashier-payment.spec.mjs:28-45`, `CashierManagementPage.jsx:210-250`, `scripts/seed_demo.py:108-118` |

### 3.3 P2 — đề xuất chấp nhận giới hạn

- Không thanh toán một phần: hóa đơn chỉ có "chưa thu" hoặc "đã thu"; "còn nợ" = phải thu − đã thu, không có trạng thái riêng.
- Lịch sử khóa sổ ca chỉ nằm trong state FE, mất khi F5: không có API đọc `KhoaSoCaTruc` (`useCashierPageLogic.js:98, 790`). Không có thao tác "mở ca"; ca = các phiếu chưa khóa sổ của người đang đăng nhập. Tùy câu hỏi 5.
- Hoàn tiền chỉ có ở trang Quản trị lễ tân, không cần người duyệt, không đổi trạng thái CLS; ngoài Golden Path.
- Khi thiếu cấu hình giá công khám, hóa đơn tự tạo bị bỏ qua (chỉ ghi log), lượt khám vẫn khóa; thu ngân thấy cảnh báo giá trong danh sách chờ lập hóa đơn.
- Trạng thái CLS `da_thanh_toan` bị ghi đè khi KTV tiếp nhận; tính tiền dựa vào dòng hóa đơn nên không sai tiền.
- Code chết: `services/billing/sepay_service.py` (chỉ test dùng), `UnbilledEncounterList.jsx`, `handleSelectUnbilledEncounter` và `buildPreviewVoucher` (đặt nhầm `daThu: true`, nhưng không còn nơi nào gọi), `pendingBillRegistrations`.
- Luồng hóa đơn song song `/billing/*`, `/payments/webhook`, `/cashier/encounters/{id}/fee-sheet|create-invoice`, `/cashier/invoices/{id}/generate-vietqr` trên bảng `*_production`: giá công khám cứng 150.000đ (`production_cashier_service.py:89`), FE không dùng, `fee-sheet`/`create-invoice` không bị chặn trên bản deploy. Đề xuất chuyển sang Batch 8 (dọn tính năng giả lập).
- Mô tả API `POST /cashier/invoices` ghi "công khám, cận lâm sàng, thuốc" nhưng không tính thuốc (`routers/cashier.py:133`). Tùy câu hỏi 1.
- `maKCB` của hóa đơn trên FE là `KCB-<id>`, khác `ma_kcb` thật của lượt khám (`cashierVoucherMappers.js:64`), chỉ ảnh hưởng ô tìm nhanh.
- Biên lai bệnh nhân in cứng tên "Phòng khám Đa khoa MediClinic".

### 3.4 Điểm đã ổn (không cần làm lại)

- **Payment Service của Batch 1 đáp ứng đủ yêu cầu 6.2, không cần viết lại:**
  - webhook SePay kiểm token bằng `hmac.compare_digest`; bản deploy bắt buộc có token;
  - chỉ nhận tiền vào;
  - đúng số tiền: thiếu hoặc thừa đều không tự xác nhận;
  - chống trùng theo id SePay, mã tham chiếu hoặc vân tay giao dịch, kèm unique index một phần trên `ma_tham_chieu_cong_thanh_toan`;
  - khóa dòng hóa đơn và kiểm lại trùng sau khi khóa;
  - hóa đơn đã hủy hoặc đã thu không bị ghi thêm giao dịch;
  - QR thu gộp không bao giờ tự khớp.

  Tất cả đã có test, kể cả test đồng thời trên PostgreSQL.
- Không xác nhận chuyển khoản chỉ dựa trên FE ở luồng chính: `VietQrModal` chỉ báo "đã nhận" khi server trả `da_thu`; xác nhận tay phải qua hộp "đã kiểm tra sao kê" và được ghi audit `COLLECT_FEE`. Ngoại lệ là nút "Thu nhanh" (P1-2).
- Không tạo hóa đơn trùng: unique index một phần (một hóa đơn chờ thu cho mỗi lượt khám) + `FOR UPDATE NOWAIT` → 409.
- Giá lấy từ DB (giá khám của bác sĩ hoặc dịch vụ khám cơ bản, giá CLS tại thời điểm chỉ định), không hardcode trong luồng đang dùng. CLS đã hủy trước khi lập hóa đơn không bị tính.
- Hóa đơn sau Batch 5 vẫn đúng: thuốc không nằm trong hóa đơn nên yêu cầu "ký đơn trước khi khóa" không làm đổi số tiền. Các test tự tạo hóa đơn đã được cập nhật để ký đơn và vẫn xanh (918 pass).
- `/pay` chặn thu thiếu tiền, chặn thu hóa đơn đã hủy hoặc đã thu (409); hủy hóa đơn đã thu → 409; tiền mặt lệch khi khóa sổ bắt buộc ghi giải trình; không hoàn tiền phiếu thuộc ca đã khóa sổ.
- FE chặn lưu khoản thu nhập tay chưa có trên server.
- Lễ tân làm trọn luồng thu ngân (lập, thu tiền mặt, mở QR, xác nhận, hủy hóa đơn chưa thu, in biên lai, chốt ca), không bị chặn ở backend hay FE (xem mục 2).
- Cổng bệnh nhân: chỉ xem hóa đơn của mình (đã tái hiện: bệnh nhân B không thấy hóa đơn của A; bác sĩ gọi `/patient/invoices` → 403). Đơn thuốc chỉ hiện khi hồ sơ đã khóa và đơn đã ký; bệnh án theo quy tắc Batch 5; kết quả CLS chỉ hiện ở trạng thái đã duyệt (`da_co_ket_qua` chỉ được đặt khi `/approve`).

---

## 4. Đề xuất Phase B (tối thiểu, không migration, không sửa Payment Service lõi của Batch 1, không đụng file PR #121)

### 4.1 Các patch

| Patch | Việc sửa | Test kèm (`backend/tests/test_batch6_cashier_patient_records.py`) |
|---|---|---|
| 6.1 Hóa đơn | (a) Hủy CLS: nếu dòng CLS nằm trong hóa đơn chờ thu thì bỏ dòng và tính lại tổng, phải thu, thực thu. Nếu đã thu thì xử lý theo quyết định PO (câu 2). (b) `sync_pending_invoice_if_exists` và `ensure_invoice_for_completed_encounter` khóa dòng hóa đơn chờ thu (`FOR UPDATE`) và kiểm lại trạng thái sau khi khóa; nếu đã thu thì để CLS mới vào danh sách chờ lập hóa đơn. (c) Sửa mô tả API, bảng kê theo quyết định về thuốc (câu 1) | Hủy CLS sau khi lập hóa đơn → tổng giảm đúng; hủy CLS đã thu → theo câu 2; thêm CLS lên hóa đơn đã thu → không đổi hóa đơn đã thu, CLS xuất hiện ở danh sách chờ lập |
| 6.2 Thu ngân | (a) Người thu của giao dịch SePay theo câu 3, không còn gán bác sĩ hay "người dùng đầu tiên". (b) "Thu nhanh"/"Thu gộp" theo câu 6 (có hộp xác nhận số tiền; chuyển khoản phải qua QR). Không đổi cách khớp nội dung, chống trùng, kiểm số tiền của webhook | Hóa đơn tự tạo trả qua SePay → phiếu thu không gán bác sĩ, báo cáo ca thể hiện đúng khoản chuyển khoản; các test `test_batch1_*` vẫn xanh |
| 6.3 Biên lai và trạng thái | (a) `GET /cashier/invoices/{id}` và danh sách trả thêm: tên người thu, số biên lai, danh sách giao dịch (mã giao dịch, nguồn, mã tham chiếu, phương thức, thời gian, trạng thái). Chỉ thêm trường vào schema, không migration. (b) `ReceiptModal` dùng người thu và số biên lai thật, bỏ tên bịa. (c) Chưa thu chỉ cho "Xem bảng kê", không in chữ "biên lai" | Thu tiền mặt → chi tiết có số `BL-…`, tên thu ngân, 1 giao dịch `TAI_QUAY`; SePay → giao dịch `CONG_SEPAY` có mã tham chiếu |
| 6.4 Ca thu ngân (chỉ khi PO chọn có, câu 5) | Thêm `GET /cashier/shift-closings` (đọc `KhoaSoCaTruc`, có `require_roles`), FE nạp khi mở tab Khóa sổ để F5 không mất. Không thêm bảng, không làm "mở ca" | Khóa sổ → gọi lại API → thấy bản ghi |
| 6.5 Cổng bệnh nhân | `/patient/invoices` trả thêm số biên lai, phương thức, giờ thanh toán, số đã thu đúng với hóa đơn hoàn tiền. `PatientBillingPage`: đã thu → "In biên lai" (có số BL, phương thức, giờ); chưa thu → "Xem bảng kê"; đã hủy → không in. Không viết lại các trang Batch 2; giữ nguyên quy tắc Batch 4/5 | Bệnh nhân A thấy số biên lai và phương thức của mình; B không thấy của A; hóa đơn chưa thu không có số biên lai |
| E2E | (a) Sửa spec 03: bấm "Bộ lọc ngày và ca" trước khi bấm "Hôm nay"/"Tháng này"/"Tất cả"; để spec không phụ thuộc dữ liệu (nếu chưa có hóa đơn thì kiểm trạng thái trống và bỏ qua bước biên lai/QR), dùng nhãn hiện tại (`Mở mã QR cho …`, tab "Khóa sổ và đối soát cuối ngày", nút "Khóa sổ ca hôm nay"). (b) Thêm spec `09-cashier-patient-billing.spec.mjs` chạy sau 08: lấy hóa đơn tự tạo từ hồ sơ vừa khóa → thu tiền mặt → mở biên lai (có số BL) → bệnh nhân đăng nhập thấy hóa đơn "Đã thanh toán" và in được biên lai. Nếu hồ sơ của spec 08 không thuộc tài khoản `E2E_PATIENT_EMAIL` thì spec 09 tự tạo một ca cho bệnh nhân đó qua giao diện bác sĩ. Spec 09 thu tiền bằng tài khoản **lễ tân** (`E2E_RECEPTION_EMAIL`) để chứng minh một người làm cả tiếp đón và thu ngân; spec 03 giữ tài khoản thu ngân | 03 và 09 pass trên DB demo vừa reset; 01–08 không đổi |

### 4.2 File dự kiến sửa

- Backend:
  - `services/billing/cashier_service.py`, `cashier_webhook_service.py`, `cashier_query_service.py`, `cashier_shift_service.py` (nếu làm 6.4);
  - `services/subclinical/subclinical_service.py` (chỉ hàm `cancel_subclinical_order`);
  - `services/patient/patient_service.py` (chỉ `get_my_invoices`);
  - `schemas/cashier.py`;
  - `routers/cashier.py`: chỉ thêm route 6.4, không đổi `cashier_role_guard`.
- FE:
  - `hooks/useCashierPageLogic.js`, `utils/helpers/cashierVoucherMappers.js`, `components/common/ReceiptModal.jsx`, `components/cashier/PatientVoucherGroups.jsx`, `components/cashier/CashierClosingTab.jsx`;
  - `pages/user/PatientBillingPage.jsx`, `utils/helpers/patientInvoiceReceipt.js`, `services/cashierService.js`;
  - `e2e/03-cashier-payment.spec.mjs`, `e2e/09-cashier-patient-billing.spec.mjs` (mới).
- Không sửa `routers/patient.py`, `routers/billing.py`, `production_cashier_service.py`, `sepay_service.py`, và các file của PR #121.

### 4.3 Phụ thuộc và giao nhau với Batch 7 (để xếp thứ tự Phase B)

- **Lễ tân và thu ngân là một người** (người dùng xác nhận). `routers/cashier.py:40`, `cashier_role_guard` gồm Thu ngân, Admin, Lễ tân: lễ tân lập, thu, hủy hóa đơn, khóa sổ và hoàn tiền (`/refund`, dòng 357-361). FE cho cả ba vai trò vào `/reception/cashier`. Hiện trạng này **đúng với nghiệp vụ**:
  - Batch 7 **không được** bỏ `LE_TAN` khỏi các guard thu ngân hay khỏi menu "Thu viện phí";
  - ma trận phân quyền ở trang Admin cần thêm `CASHIER_BILLING` cho `LE_TAN` (`admin_rbac_service.py:30-35`) hoặc ghi rõ chỉ là tham khảo;
  - gộp hẳn hay giữ hai enum là câu hỏi 4.

  Batch 6 giữ nguyên guard. Batch 6 chỉ thêm route mới vào cùng file, nên Batch 7 rebase sau khi Batch 6 merge.
- Hoàn tiền không cần người duyệt: thuộc Batch 7 (quyền) hoặc để P2.
- Các route chỉ cần đăng nhập ở tầng router, kiểm vai trò ở service: `/patient/*` (trừ `find-lost-code`), `/clinical/encounters/{id}/orders`. Batch 6 không đổi; Batch 7 quyết định có chuyển sang `require_roles` không (chịu trần của `test_architecture_guardrails.py`).
- Nếu làm 6.4, route mới dùng `require_roles` nên không tăng trần "chỉ cần đăng nhập".
- Dọn luồng hóa đơn `*_production`, `/billing/*`, `/payments/webhook`, `sepay_service.py`: đề xuất để Batch 8.

Ngoài phạm vi: hóa đơn điện tử thuế (hóa đơn đỏ), kho dược và bán thuốc, thanh toán một phần, đối soát sao kê tự động cho QR gộp.

---

## 5. Cần Project Owner quyết định

1. **Thuốc có tính vào hóa đơn phòng khám không?** Hiện tại hóa đơn chỉ gồm công khám và CLS; đơn thuốc không có giá, hệ thống không có kho dược. *Đề xuất*: không tính (bệnh nhân mua thuốc ngoài theo đơn). Bảng kê và biên lai ghi rõ "Chưa bao gồm tiền thuốc"; sửa mô tả API cho khớp.
2. **Hủy CLS khi đã có hóa đơn?** *Đề xuất*:
   - hóa đơn **chờ thu**: tự bỏ dòng CLS và tính lại tổng;
   - hóa đơn **đã thu**: chặn hủy (409, "Chỉ định đã thu tiền, cần hoàn tiền trước"). Hoàn tiền ngoài Golden Path, nên chặn là cách an toàn và đơn giản nhất.
3. **Giao dịch SePay ghi người thu là ai?** Bảng phiếu thu bắt buộc có nhân viên. *Đề xuất*:
   - nếu hóa đơn do lễ tân/thu ngân lập tại quầy thì ghi người đó;
   - nếu hóa đơn tự tạo khi khóa bệnh án thì ghi một tài khoản hệ thống "Cổng SePay" (tạo bằng seed, không migration), không bao giờ ghi bác sĩ.

   Màn tổng kết ca hiện thêm dòng "Chuyển khoản tự động (SePay)" trong ngày để đối soát, không cộng vào tiền mặt của thu ngân.
4. **Lễ tân và thu ngân là một: gộp hẳn hai vai trò hay giữ hai enum?** (giao với Batch 7) Người dùng xác nhận đây là một người. Code đang có hai vai trò, nhưng lễ tân đã có toàn quyền thu ngân, nên luồng không bị chặn. *Đề xuất*: **giữ enum `THU_NGAN` để tương thích** (dữ liệu, tài khoản, test hiện có), coi `LE_TAN` là vai trò chính có đủ quyền thu ngân như hiện tại, không gộp trong MVP (gộp sẽ đụng guard, FE, seed và nhiều test). Cụ thể:
   - **Batch 6** giữ nguyên guard, thêm E2E thu tiền bằng tài khoản lễ tân;
   - **Batch 7** không bỏ quyền thu ngân của lễ tân và sửa ma trận phân quyền hiển thị cho khớp;
   - tài liệu demo ghi `letan.demo` là tài khoản chính cho tiếp đón và thu tiền, còn `thungan.demo` là tài khoản "chỉ thu ngân" (giữ hoặc bỏ khỏi tài liệu tùy PO);
   - hoàn tiền (ngoài Golden Path) giữ cho lễ tân/thu ngân như hiện tại, bắt buộc lý do; Batch 7 xem lại nếu cần người duyệt.
5. **Ca thu ngân có cần cho demo không?** *Đề xuất*: giữ cơ chế chốt ca hiện tại (không làm "mở ca"), chỉ thêm API đọc lịch sử khóa sổ để F5 không mất (6.4). Nếu PO thấy không cần thì để P2.
6. **"Thu nhanh" / "Thu gộp" một cú bấm?** *Đề xuất*: giữ nút nhưng chỉ thu tiền mặt, có hộp xác nhận ghi rõ bệnh nhân, số hóa đơn, tổng tiền. Chuyển khoản bắt buộc đi qua mã QR (tự đối soát SePay hoặc xác nhận tay có kiểm sao kê như Batch 1).
7. **Bệnh nhân in gì với hóa đơn chưa thu hoặc đã hủy?** *Đề xuất*:
   - chưa thu: chỉ "Xem bảng kê" (tiêu đề "BẢNG KÊ CHI PHÍ", ghi "Chưa thanh toán");
   - đã hủy: không in;
   - đã thu: "Biên lai" có số BL, phương thức, giờ thanh toán, người thu.

Sau khi PO duyệt, Phase B làm trên nhánh mới cắt từ `origin/develop` (`fix/batch6-cashier-patient-records`), 1 PR vào `develop`, làm trước Batch 7 theo thứ tự đã thống nhất.

---

## 6. Kết quả Phase B (nhánh `fix/batch6-cashier-patient-records`, cắt từ `origin/develop` `d21fcb2`)

PO duyệt nguyên văn mục 4 và cả 7 câu ở mục 5 ("Duyệt theo đề xuất"). Chưa commit, chưa push, chưa mở PR: chờ PO nghiệm thu.

**Đính chính Phase A:**
- P1-5 (tranh chấp khi đang thu tiền) đã **tái hiện được** trên code cũ: hóa đơn đã thu 150.000đ bị gắn thêm dòng CLS và đội lên 240.000đ, trong khi phiếu thu vẫn ghi 150.000đ. Theo tiêu chí đã ghi ở Phase A, lỗi này được nâng lên **P0 (ghi sai tiền)** và đã sửa.
- P1-6 ghi sai một ý: `seed_demo` có gọi `seed_one_week_realistic`, hàm này **có** tạo hóa đơn chờ thu và đã thu. Spec 03 chỉ hỏng vì nút "Hôm nay" nằm trong khung lọc bị ẩn và vì nút "Mã QR" đã đổi nhãn.

### 6.1 Quyết định PO đã áp dụng

| # | Quyết định | Cách làm |
|---|---|---|
| 1 | Không tính thuốc vào hóa đơn | Giữ nguyên cách tính (công khám + CLS). Mô tả API `POST /cashier/invoices` đổi thành "công khám và cận lâm sàng, chưa bao gồm tiền thuốc". Biên lai/bảng kê của thu ngân và bệnh nhân ghi "Chưa bao gồm tiền thuốc (người bệnh mua thuốc theo đơn)" |
| 2 | Hủy CLS: hóa đơn chờ thu bỏ dòng, đã thu thì chặn | `cancel_subclinical_order` gọi `cashier_service.release_cancelled_cls_order` trước khi hủy: khóa dòng hóa đơn chứa CLS. Nếu hóa đơn đã thu thì trả 409 "cần hoàn tiền trước khi hủy chỉ định" và CLS giữ nguyên. Nếu chờ thu thì bỏ dòng và tính lại tổng tiền, phải thu, thực thu. Nếu hóa đơn không còn dòng nào thì tự hủy hóa đơn (ghi lý do), để không còn hóa đơn 0đ chờ thu |
| 3 | SePay của hóa đơn tự tạo ghi tài khoản hệ thống "Cổng SePay" | Thêm `services/billing/system_accounts.py`: tạo hoặc lấy người dùng "Cổng SePay" (`cong.sepay@system.clinic-ai.local`, không có tài khoản đăng nhập). `seed_demo` tạo sẵn; webhook cũng tự tạo nếu chưa có, nên bản deploy không phụ thuộc seed. Webhook ghi người thu = người lập hóa đơn tại quầy (`thu_ngan_id`), nếu không có thì "Cổng SePay"; bỏ hẳn cách lấy bác sĩ hoặc "người dùng đầu tiên". Tổng kết ca có thêm dòng "Chuyển khoản tự động (SePay) hôm nay" (toàn phòng khám, chỉ để đối soát, không cộng vào tiền mặt) |
| 4 | Giữ enum `THU_NGAN`, lễ tân giữ đủ quyền thu ngân | Không đổi `cashier_role_guard` hay menu. Test backend và E2E 09 thu tiền bằng tài khoản **lễ tân** |
| 5 | Ca thu ngân: chỉ thêm API đọc lịch sử khóa sổ | `GET /cashier/shift-closings` (dùng `cashier_role_guard`; Admin xem tất cả, nhân viên xem của mình). Tab "Khóa sổ" nạp lịch sử từ API, F5 không mất. Không thêm bảng, không làm "mở ca" |
| 6 | Thu nhanh / Thu gộp chỉ tiền mặt + hộp xác nhận | `handlePayAllForPatient` luôn gửi `tien_mat` (không lấy phương thức của phiếu đang mở) và hỏi xác nhận "Thu … đ tiền mặt cho n hóa đơn của BN …" trước khi gọi API |
| 7 | Biên lai bệnh nhân theo trạng thái | Đã thu (kể cả hoàn tiền một phần/toàn bộ): "In / Tải biên lai" với số biên lai, thời điểm thanh toán, phương thức, người thu, số đã hoàn. Chưa thu: "Xem bảng kê", in tiêu đề "BẢNG KÊ CHI PHÍ" và ghi "chưa phải biên lai". Đã hủy: không có nút in |

**Nghiệm thu:** PO đã nghiệm thu Batch 6 ("Nghiệm thu, mở PR"). PO được báo và chấp nhận thêm hai điểm:
- hành vi ngoài đề xuất ban đầu: hóa đơn chờ thu không còn dòng nào sau khi hủy CLS thì tự hủy (có ghi lý do);
- toàn bộ các giới hạn ở mục 6.4.

### 6.2 Lỗi đã sửa

| Mức | Lỗi | Sửa |
|---|---|---|
| P0-1 | Hủy CLS sau khi lập hóa đơn vẫn thu tiền CLS | Quyết định 2 (`cashier_service.py`: `release_cancelled_cls_order`, `_drop_cls_line`; `subclinical_service.py`: gọi trước khi hủy) |
| P0 (P1-5 cũ) | Thêm CLS / khóa bệnh án đúng lúc đang thu tiền thì dòng mới gắn vào hóa đơn đã thu | `sync_pending_invoice_if_exists` và `ensure_invoice_for_completed_encounter` đọc hóa đơn bằng `SELECT … FOR UPDATE` (`populate_existing`). Thu ngân commit trước thì hóa đơn được đọc lại ở trạng thái `da_thu`, CLS mới đi vào danh sách chờ lập hóa đơn. Không migration, không đổi luồng thu tiền |
| P1-1 | SePay của hóa đơn tự tạo ghi người thu là bác sĩ | Quyết định 3 (`cashier_webhook_service.py: _resolve_cashier_id`) |
| P1-2 | Thu nhanh/Thu gộp ghi chuyển khoản không qua QR, không xác nhận | Quyết định 6 (`useCashierPageLogic.js`) |
| P1-3 | Biên lai bệnh nhân in cho hóa đơn chưa thu/đã hủy, thiếu số biên lai, phương thức, giờ; hoàn tiền một phần hiện "Đã thu 0đ" | `patient_service.get_my_invoices` trả thêm `so_hoa_don_in`, `phuong_thuc_thanh_toan`, `nguoi_thu` (chỉ khi đã thu), `so_tien_da_hoan`; `thuc_thu` đúng cả với hóa đơn hoàn tiền. FE theo quyết định 7 (`PatientBillingPage.jsx`, `patientInvoiceReceipt.js`) |
| P1-4 | Biên lai thu ngân ghi người thu = người đang đăng nhập, tên cứng "Phạm Thu Trang", không có số biên lai, không tra được giao dịch | API chi tiết và danh sách hóa đơn trả thêm `ten_thu_ngan` và `giao_dich` (mã giao dịch, nguồn tại quầy/SePay, mã tham chiếu, phương thức, thời gian, trạng thái); `HoaDon` thêm quan hệ `thu_ngan` (không đổi bảng). `ReceiptModal`: người thu thật, số biên lai `BL-…` kèm mã hóa đơn, danh sách giao dịch; chưa thu thì là "Bảng kê chi phí" và nút "In bảng kê"; bỏ tên cứng |
| P1-6 | E2E 03 hỏng, chưa có E2E luồng chính | Spec 03: mở "Bộ lọc ngày và ca" trước khi bấm "Hôm nay"; lọc "Đã thu" và chọn một phiếu trước khi "In biên lai"; lọc "Chờ thu" và bấm nút `Mở mã QR cho …`. Thêm spec 09 (xem 6.3) |
| P2 (theo quyết định 5) | Lịch sử khóa sổ mất khi F5 | `GET /cashier/shift-closings` + FE nạp từ API |

Ngoài ra `find_invoice_by_ref` luôn dùng `populate_existing`, để chi tiết hóa đơn trả về ngay sau `/pay` có đủ giao dịch và người thu mới.

### 6.3 Bằng chứng kiểm thử

| Hạng mục | Kết quả |
|---|---|
| Backend pytest toàn bộ (DB PostgreSQL mới `clinic_b6full`, Python 3.11, env như CI) | **927 passed**, 11 skipped, 0 failed (10m07s). Baseline `d21fcb2`: 918 passed, 11 skipped; chênh lệch +9 đúng bằng số test mới |
| Test mới `backend/tests/test_batch6_cashier_patient_records.py` (9 test) | 9/9 pass. Chạy trên code cũ `d21fcb2` (worktree tạm): **8/9 fail** đúng lý do (350.000 ≠ 150.000; hóa đơn không tự hủy; hủy CLS đã thu trả 200; không có tài khoản "Cổng SePay"; thiếu `giao_dich`, `so_hoa_don_in`; không có `/shift-closings`; race 240.000 ≠ 150.000). Test còn lại (SePay của hóa đơn do lễ tân lập giữ đúng người thu) là test chống hồi quy |
| Test tranh chấp (race) | Chạy trên PostgreSQL thật với hai phiên và commit thật, tự dọn dữ liệu; tự bỏ qua nếu DB không phải PostgreSQL |
| Test cũ phải sửa vì quyết định PO | **Không có.** Các nhóm test thu ngân, webhook Batch 1, tự tạo hóa đơn, cổng bệnh nhân, CLS, Batch 4, 5 không đổi và vẫn xanh |
| Test đồng thời PostgreSQL của Batch 1 (`test_batch1_postgres_concurrency.py`, mặc định bị bỏ qua) | Chạy riêng với `BATCH1_POSTGRES_TEST_URL` trỏ tới DB mới `clinic_b6_isolated_test`, kèm file test Batch 6: **13/13 pass** (4 test đồng thời webhook của Batch 1 + 9 test Batch 6) |
| Ruff `check app tests` | All checks passed |
| FE `npm test` | **185/185** (179 cũ + 6 test mới trong `fe/tests/batch6-cashier-receipt.test.mjs`; file mới fail trên code cũ vì thiếu export) |
| FE `npm run lint` | 0 lỗi, **168** cảnh báo (bằng mốc, không tăng) |
| FE `npm run build` | OK |
| E2E 01 → 09 (DB demo vừa reset, `--workers=1`) | **9/9 pass** (2,6 phút). Trước Batch 6: 7/8 (spec 03 fail) |
| E2E 03 (thu ngân, tài khoản `thungan.demo`) | Pass: lọc Hôm nay/Tháng này/Tất cả, tìm mã, chọn phiếu đã thu → biên lai, chọn phiếu chờ thu → mã QR, tab khóa sổ |
| E2E 09 (mới, thu tiền bằng tài khoản **lễ tân** `letan.demo`) | Pass: dựng lượt khám vãng lai cho `patient01` và khóa bệnh án qua API (giao diện khóa bệnh án đã có ở spec 08) → hóa đơn tự tạo chờ thu, chưa có số biên lai → lễ tân tìm hóa đơn, "Xác nhận thu" tiền mặt → mở biên lai: có số `BL-…`, mã hóa đơn, giao dịch "Tại quầy", ghi chú không gồm thuốc, không có tên cứng → bệnh nhân đăng nhập cổng thấy đúng số biên lai, "Phương thức: Tiền mặt", nút "In / Tải biên lai". Không lỗi trang, không HTTP 5xx |

### 6.4 Giới hạn chấp nhận (P2)

- Hủy hóa đơn và hoàn tiền vẫn cho Lễ tân/Thu ngân như cũ; yêu cầu lý do bắt buộc và ghi nhật ký làm ở **Batch 7** (quyết định câu 8 của Batch 7).
- Hóa đơn đã thu do seed demo tạo không có số biên lai (`so_hoa_don_in` trống), nên biên lai của các hóa đơn này hiện mã hóa đơn. Hóa đơn thu thật qua hệ thống luôn có số `BL-…`.
- Tổng thu trong lịch sử khóa sổ là tổng hệ thống (tiền mặt + chuyển khoản + POS) lưu trong bảng khóa sổ, chưa trừ hoàn tiền, vì bảng không lưu tổng hoàn. Thông báo ngay sau khi chốt ca vẫn dùng doanh thu ròng.
- Dòng "SePay hôm nay" là tổng toàn phòng khám, không chia theo người.
- Tài khoản "Cổng SePay" là một người dùng không có tài khoản đăng nhập. Nếu màn quản trị liệt kê người dùng thô thì có thể thấy tên này.
- Không thanh toán một phần; không làm "mở ca".
- Giữ nguyên các mục P2 khác ở 3.3: luồng hóa đơn `*_production` và `sepay_service.py` (để Batch 8), code chết của trang thu ngân, `maKCB` hiển thị, tên phòng khám in cứng trên biên lai bệnh nhân, hóa đơn tự tạo bị bỏ qua khi thiếu giá công khám.
- E2E 09 dựng lượt khám bằng API để có đúng bệnh nhân `patient01` (tài khoản đăng nhập cổng); phần khóa bệnh án bằng giao diện đã được spec 08 kiểm.
