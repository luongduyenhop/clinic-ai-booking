# BATCH 4 – DOCTOR + KTV · Phase A Audit (Patch 4.0)

- Ngày audit: 2026-12-13
- Code được audit: `develop` @ `034684e` (đã đồng bộ với `origin/develop`, gồm PR #118 batch1-3 và PR #120 PJ2026-340)
- Loại công việc: chỉ đọc, không sửa code
- Trạng thái: **CHỜ PROJECT OWNER DUYỆT** trước khi sang Phase B

---

## 0. Kiểm chứng `Plan_fix_bug.md` với dự án thực tế

| Giả định trong kế hoạch | Thực tế trong code | Kết luận |
|---|---|---|
| Batch 1–3 đã xong (Payment, Patient Portal/Booking, Reception) | Có trên `origin/develop` qua PR #118 `feature/batch1-3-clean-integration`: `test_batch1_vietqr_sepay.py`, `test_batch1_postgres_concurrency.py`, `test_batch2_auth_email_otp.py`, `test_batch2_patient_booking_mvp.py`, `test_batch3_reception_mvp.py`, migration 020 | Đúng. Lưu ý: bản `develop` ở máy từng chậm 19 commit nên đã fast-forward trước khi audit |
| 6 vai trò PATIENT/RECEPTIONIST/DOCTOR/TECHNICIAN/CASHIER/ADMIN | `VaiTroEnum`: `benh_nhan, le_tan, bac_si, ky_thuat_vien, thu_ngan, admin` | Đúng (tên tiếng Việt) |
| Mô hình `LuotKham` | `backend/app/models/medical.py:79` | Đúng |
| API `clinical/allergy-check` (Batch 5) | `backend/app/routers/clinical.py:807` | Có sẵn, tái sử dụng được |
| ICD-10 từ dữ liệu thật (Batch 5) | `GET /api/v1/medical/icd10` (`routers/medical.py:163`) | Có sẵn |
| Ký và khóa bệnh án (Batch 5) | `sign_prescription` (`clinical.py:384`), `seal_and_sign_encounter_endpoint` (`clinical.py:828`), `clinical_amendment_service.py` | Có sẵn |
| Ca thu ngân, SePay webhook, VietQR (Batch 6) | `cashier_shift_service.py`, `POST /webhook/sepay`, `paymentConfig.js` | Có sẵn |
| `require_roles` là nguồn quyết định quyền (Batch 7) | 26 route dùng `require_roles`. `require_permission` (đọc bảng `vai_tro_quyen`) chỉ dùng cho 9 route quản lý chính ma trận (`ROLE_RBAC.view/create/update`) | Đúng. Ma trận phân quyền trên UI lưu được xuống DB nhưng **không** ảnh hưởng các API nghiệp vụ, nên lo ngại ở Patch 7.3 là có cơ sở |
| Cổng Đơn thuốc Quốc gia/HSSK chỉ là mô phỏng (Batch 8) | `national_gateway_service.py` sinh biên nhận `RECEIPT-BYT-…` trong bộ nhớ, nhưng API trả thông báo "Liên thông … thành công" | Đúng, Patch 8.2 cần làm |
| Cloudinary hoặc file storage (Batch 4/8) | Cloudinary là tùy chọn (`config.py:119-121`, mặc định rỗng trong `docker-compose.vps.yml`); không cấu hình thì lưu đĩa cục bộ, đọc file phải có token và kiểm tra quyền | Đúng |
| Seed demo không trùng (Batch 9) | Có `seed_demo.py`, `seed_one_week_realistic.py`, test `test_seed_one_week_idempotent.py` | Có nền tảng sẵn |

### Đánh giá độ phù hợp của kế hoạch

1. **Thứ tự và phạm vi hợp lý**: đi theo đúng chuỗi nghiệp vụ, các năng lực mà Batch 5–8 định "tái sử dụng" đều có thật trong code.
2. **Cần bổ sung 3 điểm**:
   - Mỗi batch phải cắt nhánh từ `origin/develop` mới nhất (đã xảy ra lệch 19 commit).
   - Có PR đang mở của thành viên khác chạm cùng khu vực: PR #121 (Hoàng, PJ2026-341) sửa `fe/src/components/doctor/exam/{PatientBanner,QueuePanel,WorkstationEmptyState,WorkstationHeaderBar}.jsx`, `examHelpers.js`. Batch 4 **không** sửa các file này để tránh xung đột. Không phát hiện lỗi nào nằm trong các file đó.
   - Kế hoạch ghi "Upload file ảnh/PDF" nhưng hệ thống hiện **chỉ nhận JPG/PNG** và **chỉ nhóm CĐHA** được đính kèm file. Cần PO quyết (mục 5).
3. **Rủi ro khối lượng**: 6 batch, khoảng 33 patch, mỗi batch đều phải dừng chờ PO duyệt. Nên làm và nghiệm thu từng batch một, không gộp.

---

## 1. Baseline kiểm thử

| Hạng mục | Kết quả |
|---|---|
| FE `npm test` | 179/179 pass (trên `034684e`) |
| FE lint (`oxlint`) | 0 lỗi, khoảng 160 cảnh báo có sẵn |
| FE build | Pass |
| Backend pytest (PostgreSQL 16 cục bộ) | Xem mục 1.1 |
| E2E `02-doctor-exam.spec.mjs` | Chỉ đăng nhập, mở trang, kiểm tra tiêu đề. **Không** mở bệnh nhân, không bắt đầu khám, không chỉ định CLS, không dùng route thật `/doctor` |
| E2E `05-subclinical-ktv.spec.mjs` | Chỉ đổi tab và gõ tìm kiếm. Kỳ vọng tiêu đề `Điều phối & Trả kết quả Cận lâm sàng`, nhưng trang hiện hiển thị `Điều phối cận lâm sàng (LIS và PACS)` (`ParaclinicalWorkPage.jsx:169`), nên spec này gần như chắc chắn **fail** |

### 1.1 Backend pytest

- Toàn bộ suite trên PostgreSQL 16 cục bộ (`CI=true`): **893 passed, 11 skipped, 1 xfailed** (9 phút 11 giây).
- 11 test bị skip vì cần biến môi trường riêng (`BATCH1_POSTGRES_TEST_URL`, `BATCH1_STAGING_POSTGRES_URL`) hoặc điều kiện khóa dòng riêng (`test_appointment_locking.py`, `test_auth_logout.py`). Các test này không thuộc Batch 4.
- Nhóm test Doctor/KTV (`test_subclinical_technician_flow`, `test_cls_lab_result`, `test_cls_imaging_upload`, `test_cls_approval_report`, `test_workspace_queue_call`, `test_clinical_workspace_state_hotfix`): **46/46 pass**.
- Như vậy toàn bộ suite xanh nhưng vẫn **không bắt được** các lỗi P0 ở mục 3, vì chưa có test cho các tình huống đó.

---

## 2. Bản đồ luồng thực tế (FE → BE)

| Bước | FE | Backend | Guard |
|---|---|---|---|
| Danh sách chờ của bác sĩ | `getMyQueue` → `GET /clinical/workspace-state` (poll 15 giây) | `get_or_sync_workspace_state` (`clinical_workspace_service.py:225`) | `require_roles([BAC_SI, ADMIN])`; bác sĩ bị ép về `bac_si_id` của mình |
| Bắt đầu khám | `startSpecificPatient`/`callNext` → `PUT /clinical/workspace-state` `{queue:[{ticket_id, trang_thai:'dang_kham'}]}` | `_sync_queue_tickets` (`:457-512`): khóa vé `FOR UPDATE`, tạo `LuotKham` nếu chưa có | Kiểm tra vé thuộc bác sĩ (`:471`, `:525`) |
| Mở hồ sơ | `/doctor?encounterId=ticket-<id>` → nạp lại workspace-state | (như trên) | Không thấy vé của bác sĩ khác |
| Chỉ định CLS | `createOrders` → `POST /subclinical/workspace-orders` | `create_orders_from_workspace` (`subclinical_service.py:375-567`) | `require_roles([BAC_SI, ADMIN])`, **không kiểm tra sở hữu** |
| Danh mục CLS | `getServices` → `GET /medical/services` | Bảng `DichVu` thật | Không yêu cầu đăng nhập |
| Hàng đợi KTV | `getClsWorklist` → `GET /subclinical/queue` | `get_subclinical_queue` (`:57-178`) | KTV/BAC_SI/ADMIN |
| Tiếp nhận | `startOrder` → `POST /subclinical/orders/{id}/start` | `start_subclinical_order` (`:180-210`) | KTV/BAC_SI/ADMIN |
| Kết quả XN | `submitLabResult` → `POST /orders/{id}/lab-results` rồi **tự gọi** `/approve` | `cls_lab_result_service.py:224-305` | KTV/BAC_SI/ADMIN |
| Kết quả CĐHA + ảnh | `saveImagingResult`, `uploadClsImage` → `/imaging-result`, `POST /files` | `cls_file_service.py` | KTV/BAC_SI/ADMIN, kiểm tra magic bytes |
| Kết quả TDCN/Nội soi | `submitOrderResult` → `POST /orders/{id}/results` (endpoint cũ) | `subclinical_service.py:262-295` → **`DA_DUYET` ngay** | KTV/BAC_SI/ADMIN |
| Bác sĩ nhận kết quả | `pollReturnedResults` → `GET /subclinical/returned-results` + workspace-state | `cls_approval_service.py:290-302` | BAC_SI/ADMIN, theo bác sĩ |

---

## 3. Kết quả audit theo Patch

Ký hiệu: ✅ hoạt động · 🐞 lỗi · ⚠️ rủi ro · ❔ chưa xác định

### Patch 4.1 – Doctor Workstation

- ✅ Bác sĩ chỉ thấy vé của mình. Truyền `doctor_id` khác sẽ bị 403 (`clinical_workspace_service.py:232-236`).
- ✅ Loại trừ vé `bo_kham` (đã hủy/rời hàng) và `da_dong_ve`. Hủy lịch hẹn sẽ chuyển vé sang `bo_kham` (`booking_service.py:140-153`).
- ✅ Không mở được lượt khám của bác sĩ khác (`:265-266`; REST dùng `assert_encounter_access`).
- ✅ F5: dữ liệu nạp lại từ backend. localStorage chỉ ghi, không đọc lại (`ClinicalService.js:40-53`).
- ✅ Bắt đầu khám hai lần không tạo hai lượt khám: có khóa vé và ràng buộc `LuotKham.hang_doi_kham_id unique` (`models/medical.py:85`).
- ⚠️ Vé `cho_kham/dang_kham/tam_hoan` của **ngày trước** vẫn hiện mãi và vẫn bắt đầu khám được (`_build_hang_doi_query :103-128`).
- ⚠️ Quy tắc "mỗi lúc chỉ một bệnh nhân đang khám" chỉ chặn ở FE. Mở hai tab thì backend vẫn chấp nhận nhiều vé `dang_kham`.
- ⚠️ Bác sĩ tiếp quản (`tiep_quan_boi_id`) không thấy được vé tiếp quản trong workstation.
- ⚠️ `persistToPostgres` nuốt lỗi mạng (`ClinicalService.js:434-438`), nên UI có thể báo "Đang khám" dù chưa lưu được.
- ⚠️ GET workspace-state có thể commit ghi (`:331-332`) và chạy một truy vấn cho mỗi vé, mỗi 15 giây.

### Patch 4.2 – Chỉ định CLS

- ✅ Danh mục lấy từ DB (`GET /medical/services`). Có khóa `FOR UPDATE` và chống chỉ định trùng theo dịch vụ (`:506-511`).
- ✅ Chỉ định được gắn đúng `luot_kham_id`, `dich_vu_id`, giá tại thời điểm, `bac_si_chi_dinh_id`, `phong_thuc_hien_id`, `trang_thai='da_chi_dinh'`. KTV thấy được.
- 🐞 **P0 – IDOR**: không kiểm tra `ticket.bac_si_id == bác sĩ đang gọi` (`subclinical_service.py:404-411`). Bác sĩ A tạo được chỉ định và **ghi đè `chan_doan_so_bo`** trên lượt khám của bác sĩ B (`:495-505`).
- 🐞 **P0 – IDOR**: `workspace_encounter_id` dạng số sẽ nạp **bất kỳ** `LuotKham` nào theo id, không kiểm tra sở hữu (`:465-472`).
- 🐞 **P1**: endpoint tự tạo `LuotKham` khi chưa có (`:477-492`), tức là bỏ qua bước "bắt đầu khám". Nó cũng đặt `tam_hoan` cho mọi vé chưa `da_kham`, nên **mở lại vé `bo_kham`/`da_dong_ve`** (`:530-533`).
- 🐞 **P1 – báo thành công giả**: FE bỏ qua các id không có trong danh mục mà không báo (`ClinicalService.js:714-718`), nhưng toast vẫn báo đã gửi `dichVuIds.length` chỉ định (`useDoctorWorkstationLogic.jsx:564-566`). Vé vẫn chuyển "Chờ CLS" dù không có chỉ định nào.
- 🐞 **P1**: hủy chỉ định (`/subclinical/orders/{id}/cancel`) không kiểm tra sở hữu với BAC_SI, và cho hủy cả chỉ định `dang_thuc_hien` (`subclinical_service.py:354-373`).
- ⚠️ `FALLBACK_SERVICES` hardcode ở FE dùng mã nhóm viết thường nên không bao giờ hiển thị. Đây là code chết, không phải dữ liệu giả hiển thị cho người dùng.
- ⚠️ Nhánh không có vé có thể tạo `NguoiDung/BenhNhan` mới từ dữ liệu client (`:413-437`). FE hiện luôn gửi `ticket-…`.

### Patch 4.3 – KTV Worklist & tiếp nhận

- ✅ Worklist lấy từ DB, lọc theo phòng, nhóm, ngày, từ khóa, trạng thái. Thông tin bệnh nhân lấy từ `luot_kham.benh_nhan`.
- 🐞 **P1**: tiếp nhận hai lần. `/start` chỉ chặn `da_co_ket_qua/da_huy`, nên KTV thứ hai (hoặc bấm lại) **ghi đè `ky_thuat_vien_id`** và đặt lại giờ thực hiện (`:180-210`). Khi nhập kết quả cũng không kiểm tra người nhập có phải KTV đã nhận.
- 🐞 **P1**: BAC_SI dùng được mọi endpoint của KTV (start, nhập kết quả, hủy) trên **mọi** chỉ định. Chỉ endpoint kết quả và file có kiểm tra phạm vi.
- ⚠️ Cột "bác sĩ chỉ định" lấy bác sĩ của lượt khám, không lấy `ChiDinh.bac_si_chi_dinh_id` (`:140`).
- ⚠️ `generate-barcode` có thể đẩy chỉ định `da_co_ket_qua` quay về `dang_thuc_hien` (`:578-589`).

### Patch 4.4 – Kết quả & file đính kèm

- ✅ XN: kiểm tra chỉ số phía server, có trạng thái nháp và hoàn thành, lưu người thực hiện. Duyệt (`/approve`) ghi người duyệt và audit log.
- ✅ Upload: kiểm tra magic bytes, phần mở rộng và content-type; giới hạn 10 MB, 10 file mỗi chỉ định; chặn path traversal. File cục bộ phải có token và qua `check_cls_file_scope`.
- ✅ Thiếu cấu hình Cloudinary thì **không** báo thành công giả mà lưu cục bộ.
- 🐞 **P0 – bỏ qua bước duyệt**: kết quả cuối của TDCN/Nội soi đi qua endpoint cũ `/orders/{id}/results`, endpoint này đặt **`DA_DUYET` ngay** (`subclinical_service.py:290`). Ngoài ra `PUT /clinical/orders/{id}/result` nhận trạng thái tự do từ client, và `/verify` đặt `da_co_ket_qua` dù chưa có kết quả.
- 🐞 **P0 – bệnh nhân xem kết quả chưa duyệt**: `assert_encounter_access` cho phép BENH_NHAN gọi `GET /clinical/encounters/{id}`, `/orders`, `/clinical/my-history`. Các API này trả `ket_luan`, `ket_qua_chi_tiet` và file của chỉ định **chưa duyệt** (`clinical_encounter_service.py:317-328`, `clinical_order_service.py:91-109`). Portal hiện không gọi các API này, nhưng chúng vẫn mở.
- 🐞 **P1**: workspace của bác sĩ coi phiếu `DA_CO_KET_QUA` (đang chờ duyệt) là đã xong (`clinical_workspace_service.py:131-139`), trái với hợp đồng trong `cls_result_state.py`.
- 🐞 **P1 – báo thành công giả**: lưu nháp TDCN/Nội soi **không gọi server** (`ClinicalService.js:1020`) nhưng toast báo "Đã lưu nháp kết quả" (`ParaclinicalWorkPage.jsx:126`), nên nháp bị mất. Nháp Nội soi còn upload ảnh ghép mỗi lần lưu, dồn đủ 10 file thì bị 409.
- 🐞 **P1 (chỉ khi bật Cloudinary)**: không gửi `public_id`, nên regex `_CLOUDINARY_FILE_RE` không nhận ra file. Hậu quả: file không hiện trong danh sách, không xóa được, không bị tính vào giới hạn 10 file. MIME bị gán cứng `image/png`. URL Cloudinary là công khai, ai có link cũng xem được.
- ⚠️ FE tự duyệt ngay sau khi KTV hoàn thành XN, do chính KTV đó, kể cả kết quả nguy kịch (`ParaclinicalWorkPage.jsx:142-147`).
- ⚠️ **Không hỗ trợ PDF**; nhóm XN không đính kèm được file.

### Patch 4.5 – E2E

- ❔ Chưa có E2E nào chạy trọn Doctor → KTV → Doctor. Hai spec hiện có chỉ là smoke mở trang, và spec 05 lệch tiêu đề.
- Backend chưa có test cho: IDOR của `workspace-orders` với `ticket-…`, mở lại vé đã đóng, tiếp nhận trùng, bệnh nhân bị chặn xem kết quả chưa duyệt.

---

## 4. Đề xuất Phase B (tối thiểu, không migration, không sửa file của PR #121)

| Patch | Việc sửa | File chính | Test kèm theo |
|---|---|---|---|
| 4.1 | Không sửa code. Ghi nhận các ⚠️ là giới hạn chấp nhận (P2) | — | Thêm test: bác sĩ B không thấy/không mở được vé của bác sĩ A |
| 4.2 | (a) `workspace-orders`: bắt buộc vé/lượt khám thuộc bác sĩ đang gọi (hoặc người tiếp quản); ADMIN giữ nguyên. (b) Từ chối vé `bo_kham/da_dong_ve/da_kham` và vé chưa bắt đầu khám, không tự tạo `LuotKham` khi có vé. (c) Hủy chỉ định: kiểm tra sở hữu và không cho hủy khi `dang_thuc_hien`. (d) FE: báo lỗi khi có id không hợp lệ và toast đúng số chỉ định thực tế | `subclinical_service.py`, `ClinicalService.js`, `useDoctorWorkstationLogic.jsx` | IDOR ticket/số → 403; vé đã đóng → 409; hủy của bác sĩ khác → 403 |
| 4.3 | (a) `/start`: chỉ định đã có KTV khác nhận thì trả 409. (b) Nhập kết quả chỉ KTV đã nhận hoặc ADMIN. (c) Bác sĩ không được dùng start/nhập kết quả trên chỉ định ngoài lượt khám của mình. (d) Sửa tiêu đề kỳ vọng trong `05-subclinical-ktv.spec.mjs` | `subclinical_service.py`, `cls_lab_result_service.py`, `cls_file_service.py`, `fe/e2e/05-…` | Hai KTV tiếp nhận → lần 2 bị 409; bác sĩ khác → 403 |
| 4.4 | (a) Endpoint cũ `/results` chuyển về `DA_CO_KET_QUA` (chờ duyệt), FE gọi `/approve` như XN. (b) Chặn trạng thái tự do ở `PUT /clinical/orders/{id}/result`; `/verify` yêu cầu đã có kết quả. (c) Với BENH_NHAN, ẩn kết luận và file của chỉ định chưa duyệt trong encounter/history. (d) Workspace bác sĩ chỉ coi `DA_DUYET` là xong, còn `DA_CO_KET_QUA` hiển thị "chờ duyệt". (e) Nháp TDCN/Nội soi lưu thật lên server, hoặc bỏ nút nháp | `subclinical_service.py`, `clinical_order_service.py`, `clinical_encounter_service.py`, `clinical_workspace_service.py`, `ClinicalService.js`, `ParaclinicalWorkPage.jsx` | Bệnh nhân không thấy kết quả chưa duyệt; TDCN phải qua duyệt; nháp còn sau F5 |
| 4.5 | E2E Playwright thật: bác sĩ mở vé → chỉ định CLS → KTV tiếp nhận → nhập kết quả, upload ảnh → duyệt → bác sĩ xem → F5. Kèm một test tích hợp backend tương ứng | `fe/e2e/07-doctor-ktv-roundtrip.spec.mjs`, `backend/tests/test_batch4_doctor_ktv.py` | Chính là DoD |

Các mục ⚠️ còn lại (vé ngày cũ, nhiều `dang_kham`, tiếp quản, polling, barcode, tên bác sĩ chỉ định, `/medical/*` không yêu cầu đăng nhập) đề xuất xếp **P2, chấp nhận giới hạn**. `copy-prescription` lệch kiểu id (`ticket-N` so với `int`) thuộc Batch 5.

---

## 5. Cần Project Owner quyết định

1. **Chính sách duyệt kết quả CLS**: cho phép KTV tự duyệt kết quả của chính mình (giữ như hiện tại nhưng bắt buộc qua bước duyệt cho mọi nhóm), hay bắt buộc người khác duyệt (KTV trưởng/bác sĩ)? *Đề xuất*: MVP cho KTV tự duyệt nhưng phải là thao tác riêng, có ghi người duyệt.
2. **PDF**: bổ sung upload PDF (kiểm tra magic `%PDF`, cho cả nhóm XN), hay chấp nhận giới hạn "chỉ ảnh JPG/PNG cho CĐHA"? *Đề xuất*: chấp nhận giới hạn cho demo, ghi vào danh sách giới hạn.
3. **Cloudinary trong demo**: tắt Cloudinary và dùng lưu trữ cục bộ có kiểm tra quyền (an toàn, không cần sửa), hay sửa Cloudinary sang chế độ private? *Đề xuất*: tắt cho demo, chỉ sửa lỗi nhận diện `public_id` nếu sau này bật.
4. **Bác sĩ thao tác trên bàn KTV**: chặn hẳn bác sĩ khỏi start/nhập kết quả, hay chỉ giới hạn trong lượt khám của mình? *Đề xuất*: giới hạn trong lượt khám của mình.

Sau khi PO duyệt danh sách trên, Phase B được làm trên nhánh `fix/batch4-doctor-ktv` cắt từ `origin/develop`, gồm 1 PR vào `develop`.

---

## 6. Kết quả Phase B (nhánh `fix/batch4-doctor-ktv`, cắt từ `origin/develop` 034684e)

### 6.1 Quyết định của PO đã áp dụng

| # | Quyết định | Cách làm |
|---|---|---|
| 1 | KTV tự duyệt, nhưng phải là thao tác riêng | Mọi nhóm (XN, CĐHA, TDCN, Nội soi) nhập xong chỉ ở trạng thái **chờ duyệt**. Chỉ `/approve` mới đưa chỉ định sang `da_co_ket_qua` và ghi người duyệt. FE bỏ đoạn tự gọi duyệt sau khi lưu XN |
| 2 | Chỉ ảnh, không PDF | Giữ nguyên JPG/PNG, ghi vào giới hạn chấp nhận |
| 3 | Giữ Cloudinary | Sửa lỗi Cloudinary: gửi `public_id` để liệt kê/xóa đúng file, gửi đúng MIME (JPG không còn bị gắn `image/png`), ghi log khi upload lỗi thay vì bỏ qua im lặng |
| 4 | Bác sĩ không thao tác gì trên bàn KTV, ẩn đi | Backend: bỏ `BAC_SI` khỏi mọi endpoint thao tác của KTV (tiếp nhận, nhập kết quả, upload/xóa ảnh, barcode, duyệt, mẫu XN), bác sĩ chỉ còn quyền đọc kết quả/ảnh của chỉ định thuộc lượt khám của mình. FE: bỏ menu "Cận lâm sàng & Kết quả" của bác sĩ, `/doctor/can-lam-sang` chuyển về `/doctor`, `paraclinical-work` không còn quyền `DOCTOR` |

### 6.2 Lỗi đã sửa

| Mức | Lỗi | Sửa |
|---|---|---|
| P0 | Bác sĩ A chỉ định CLS / ghi đè chẩn đoán trên lượt khám của bác sĩ B | `workspace-orders` kiểm tra vé và lượt khám thuộc bác sĩ đang gọi (hoặc người tiếp quản), sai thì 403 |
| P0 | TDCN/Nội soi ghi thẳng "đã duyệt" | `/results` để ở trạng thái chờ duyệt, `PUT /clinical/orders/{id}/result` không cho đặt trạng thái tự do, `/verify` đòi kết quả đã duyệt |
| P0 | Bệnh nhân xem được kết luận/ảnh chưa duyệt | Ẩn kết luận, ảnh, phân loại, thời gian trả trong encounter, lịch sử, danh sách chỉ định và workspace của bác sĩ khi chưa duyệt |
| P1 | Mở lại vé đã đóng / chỉ định khi chưa bắt đầu khám | Vé `da_kham`, `bo_kham`, `da_dong_ve` → 409; vé chưa có lượt khám → 409 |
| P1 | Hai KTV cùng tiếp nhận, người sau ghi đè | Lần tiếp nhận thứ hai của KTV khác → 409; chỉ KTV đã nhận (hoặc ADMIN) được nhập kết quả, upload/xóa ảnh |
| P1 | Hủy chỉ định của bác sĩ khác, hủy khi KTV đang làm | Kiểm tra sở hữu (403) và chặn hủy khi `dang_thuc_hien` (409) |
| P1 | "Đã lưu nháp" nhưng không gửi lên server (TDCN/Nội soi) | Bỏ nút nháp giả. Kết quả hoàn tất vẫn sửa được cho tới khi duyệt |
| P1 | Toast đếm sai số chỉ định, gửi lại dịch vụ đã chỉ định vẫn báo thành công | Đếm đúng số chỉ định mới, báo lỗi khi không có gì mới hoặc dịch vụ không có trong danh mục, chỉ chuyển vé sang "Chờ CLS" khi server lưu thành công |
| P1 | Duyệt làm mất thông số TDCN | `approve` giữ lại `tri_so_chi_tiet` đã nhập |
| P1 | Upload ảnh mới thay mất ảnh cũ (endpoint cũ `/results`) | Gộp file thay vì ghi đè |
| P1 | E2E 05 lệch tiêu đề trang | Sửa kỳ vọng tiêu đề |

### 6.3 Bằng chứng kiểm thử

| Hạng mục | Kết quả |
|---|---|
| Backend pytest toàn bộ (DB PostgreSQL mới) | **900 passed**, 11 skipped, 1 xfailed, 0 failed (baseline 893 passed) |
| Test mới `test_batch4_doctor_ktv.py` (7 test) | 7/7 pass. Chạy trên code chưa sửa: **7/7 fail**, tức là test bắt đúng lỗi |
| Ruff | All checks passed |
| FE `npm test` | 179/179 pass |
| FE oxlint | 0 lỗi, 168 cảnh báo (giữ nguyên như trước khi sửa) |
| FE build | OK |
| E2E `07-doctor-ktv-roundtrip` (mới) | **PASS**: bác sĩ mở vé → khám chuyên khoa → chỉ định siêu âm → KTV tiếp nhận → upload ảnh → nhập kết quả → bác sĩ F5 **chưa thấy** kết quả → KTV duyệt → bác sĩ F5 **thấy** kết quả. Không có lỗi trang hay HTTP 5xx ở cả hai phía |
| E2E 01, 02, 04, 05, 06 | PASS (02 kiểm tra bác sĩ bị chuyển khỏi bàn KTV và không còn link "Bàn làm việc CLS") |
| E2E 03 (thu ngân) | FAIL, **có từ trước, ngoài phạm vi Batch 4**: spec tìm nút "Hôm nay" không còn trên `/reception/cashier` sau đợt đổi giao diện thu ngân ở Batch 1–3. Batch 4 không sửa file thu ngân nào |

Cách chạy E2E: DB demo riêng (`run_migrations` + `seed_demo`), backend `ENVIRONMENT=demo`, FE dev server, Chrome cài sẵn qua `E2E_BROWSER_CHANNEL=chrome`, tắt quay video bằng `E2E_VIDEO=off` (mặc định vẫn quay như cũ).

### 6.4 Giới hạn chấp nhận (P2)

- Chỉ nhận ảnh JPG/PNG, không nhận PDF (quyết định PO).
- Link ảnh Cloudinary vẫn là link công khai. `public_id` là uuid ngẫu nhiên nên khó đoán, nhưng ai có link vẫn mở được. E2E ở máy local chạy nhánh lưu trữ cục bộ vì không cấu hình khóa Cloudinary; nhánh Cloudinary được kiểm bằng test giả lập, **cần thử lại trên môi trường đã deploy**.
- Các mục ⚠️ ở mục 4 (vé ngày cũ, nhiều `dang_kham`, polling, tên bác sĩ chỉ định, `/medical/*` không yêu cầu đăng nhập) giữ nguyên.
- `copy-prescription` lệch kiểu id chuyển sang Batch 5.
- Spec E2E 03 thu ngân cần cập nhật theo giao diện mới, ngoài phạm vi Batch 4.
