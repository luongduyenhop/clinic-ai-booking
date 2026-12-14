# BATCH 5 – EMR + PRESCRIPTION · Phase A Audit (Patch 5.0)

- Nhánh kiểm tra: `develop` @ `ac80cbc` (đã gồm Batch 4, PR #123, và PR #122).
- Phạm vi: Bác sĩ khám → Chẩn đoán → Bệnh án → Kê đơn → Ký → Khóa EMR → Đính chính; phía bệnh nhân xem bệnh án/đơn thuốc.
- Cách làm: đọc code backend + frontend (chỉ đọc), tự kiểm chứng lại từng lỗi P0 trên code, chạy baseline test. Chưa sửa dòng code nào.
- PR đang mở cần tránh: #121 (Hoàng) chỉ sửa `PatientBanner`, `QueuePanel`, `WorkstationEmptyState`, `WorkstationHeaderBar`, `examHelpers.js`. Batch 5 không cần đụng các file này.

---

## 1. Baseline

| Hạng mục | Kết quả |
|---|---|
| Backend toàn bộ (DB PostgreSQL mới) | 902 passed, 11 skipped, 1 xfailed |
| Backend nhóm EMR/đơn thuốc/ICD/dị ứng/ký/khóa/đính chính (71 file) | 552 passed, 11 skipped, 1 xfailed |
| FE `npm test` | 179/179 |
| E2E | Chưa có E2E nào cho chẩn đoán, kê đơn, ký, khóa, đính chính hay phía bệnh nhân. Spec 02 chỉ mở trang, spec 07 dừng ở kết quả CLS |

Test hiện có xanh nhưng không bắt được các lỗi dưới đây. Riêng lỗi sửa đơn đã gửi cổng đã có test đánh dấu `xfail(strict=True)` (`test_adversarial_prescription_fsm.py:90`), tức nhóm đã biết nhưng chưa sửa.

---

## 2. Bản đồ luồng thực tế (FE → BE)

| Bước | FE gọi | Backend |
|---|---|---|
| Mở ca | `GET /clinical/workspace-state` (id `ticket-<id>`), `PUT` queue `dang_kham` | `clinical_workspace_service` tạo `LuotKham` |
| Lưu nháp bước 1/3/4 (autosave 800ms) | `PUT /clinical/workspace-state {encounters:{"ticket-<id>":patch}}` | ghi sinh hiệu, ghi chú, khám chuyên khoa, xóa-tạo lại `ChanDoan`, xóa-tạo lại thuốc của đơn DRAFT |
| Tìm ICD / thuốc | `GET /medical/icd10`, `GET /medical/drugs` | dữ liệu DB thật; FE lặng lẽ dùng danh sách cứng nếu API lỗi |
| Ký đơn | PUT workspace → `POST /encounters/{id}/prescriptions` → `/validate` → `/sign` | `prescription_fsm_service` |
| Khóa EMR | PUT workspace → `POST /encounters/{id}/complete` | `complete_encounter` |
| Đính chính | `POST /encounters/{id}/amendments`; duyệt `POST /amendments/{id}/approve` | `clinical_amendment_service` |
| Bệnh nhân | `GET /patient/medical-records`, `GET /patient/prescriptions` | `patient_service` |

FE **không** gọi `POST /clinical/allergy-check` và `POST /encounters/{id}/seal-and-sign`. Bệnh án không có bước "ký" riêng: khóa chỉ ghi người khóa và thời gian khóa.

---

## 3. Kết quả audit

### 3.1 P0 — sai bệnh nhân, lộ dữ liệu, hồ sơ đã khóa vẫn sửa được

| # | Lỗi | Bằng chứng | Tái hiện |
|---|---|---|---|
| P0-1 | `seal-and-sign` và `vitals` lẫn ID giữa bảng `luot_kham` và bảng `encounters`: kiểm quyền trên `LuotKham` nhưng khóa/ghi vào `EncounterProduction` cùng số ID, tức có thể khóa hoặc ghi sinh hiệu vào lượt khám của bệnh nhân khác; nếu không có hàng trùng thì 500 do FK | `clinical_encounter_service.py:730-770`, `clinical_exam_service.py:447`; lễ tân walk-in có tạo hàng `encounters` (`reception_service.py:292`) | Bác sĩ gọi `POST /clinical/encounters/{id}/seal-and-sign`. FE không dùng nhưng endpoint vẫn mở |
| P0-2 | Đơn đã gửi cổng vẫn sửa được thuốc: danh sách "bất biến" chỉ có SIGNED/ISSUED/ACCEPTED/SUPERSEDED, thiếu SUBMISSION_PENDING, SUBMITTED, REJECTED, RETRY_PENDING, UNKNOWN_RESULT, MANUAL_REVIEW. Workspace cũng thiếu như vậy | `prescription_fsm_service.py:81-91`, `clinical_workspace_service.py:1016-1027` | `PUT /clinical/prescriptions/{id}` với đơn UNKNOWN_RESULT → 200. Test `xfail` đã ghi nhận |
| P0-3 | Khóa EMR xong, đơn thuốc vẫn sửa/ký/thay thế được: `PUT`, `/validate`, `/sign`, `/issue`, `/supersede` không kiểm `is_locked`; `supersede` còn tạo đơn DRAFT mới trên hồ sơ đã khóa, đi vòng qua đính chính | `clinical_prescription_service.py:91-97` (chỉ kiểm sở hữu), `prescription_fsm_service.py:252-300` | Khóa ca → `PUT /clinical/prescriptions/{rx}` → 200 |
| P0-4 | Bệnh nhân xem được bệnh án chưa khóa (chẩn đoán, kết luận, bệnh sử thay đổi theo autosave của bác sĩ) và đơn DRAFT qua các API encounter | `patient_service.py:254-366` không lọc `is_locked`; `assert_encounter_access` (`clinical_encounter_service.py:260-263`) cho bệnh nhân xem `/encounters/{id}`, `/my-history`, `/encounters/{id}/prescriptions`, `/prescriptions/{id}`, `/encounters/{id}/amendments` | Đăng nhập bệnh nhân khi bác sĩ đang khám → trang Hồ sơ bệnh án hiện chẩn đoán nháp với nhãn "Đang khám" |
| P0-5 | Bản in đơn thuốc và bệnh án có dữ liệu bịa: ngày sinh `15/05/1990`, SĐT, giới tính, tên bác sĩ `BS.CKI Nguyễn Văn An`, giá 15000, số lượng 10; luôn in dấu "CHỨNG THƯ SỐ Y TẾ HỢP LỆ (TT 04/2022)" và "Ký số hồ sơ bệnh án… lưu trữ bất biến" kể cả khi chưa ký/chưa khóa. Workspace không trả `ngay_sinh`, `ten_bac_si` nên giá trị bịa luôn được dùng | `PrescriptionPrintAndCopyModal.jsx:210-229, 846, 911-923`; `printMedicalDocuments.js:200-212, 346-354` | Mở ca bất kỳ → bước 4 → "In đơn & QR" (F9) |

### 3.2 P1 — sai dữ liệu, báo thành công giả, hỏng luồng chính

| # | Lỗi | Bằng chứng |
|---|---|---|
| P1-1 | Cho khóa EMR khi đơn còn DRAFT; sau khóa nút ký bị tắt nên đơn kẹt DRAFT mãi, bệnh nhân không bao giờ thấy đơn | `useDoctorWorkstationLogic.jsx:749-870`, `complete_encounter` (`clinical_encounter_service.py:655-718`) |
| P1-2 | Khóa được EMR khi CLS còn dở: chỉ chặn `da_chi_dinh`/`dang_thuc_hien`, lọt `CHO_THUC_HIEN` và `da_thanh_toan`; hủy chỉ định CLS sau khi khóa vẫn được | `clinical_encounter_service.py:676-689`, `subclinical_service.py` (`cancel_subclinical_order`) |
| P1-3 | Sau khi khóa/ký, phím tắt F4 (mẫu) và F8 (đơn cũ) vẫn đổi được lưới thuốc trên màn hình và in ra đơn khác với đơn đã lưu; nút ▲▼ đổi thứ tự thuốc của đơn đã ký | `useDoctorWorkstationLogic.jsx:896-906`, `ExamWorkstationPage.jsx:274-291`, `StepPrescription.jsx:493, 503` |
| P1-4 | F5/Ctrl+S hiện "Đã lưu nháp hồ sơ khám thành công!" mà không gửi gì; F5 còn bị chặn tải lại trang | `useDoctorWorkstationLogic.jsx:897-901` |
| P1-5 | Chỉ báo "Đã lưu HH:MM" có thể sai: patch được ghi vào bộ nhớ cục bộ trước khi gửi; lỗi mạng bị nuốt; backend bỏ qua ô bị xóa trắng (chỉ ghi khi có giá trị) nên xóa xong F5 giá trị cũ quay lại | `ClinicalService.js:419-438, 685-690`; `clinical_workspace_service.py:534-545, 584-592` |
| P1-6 | Mất dữ liệu khi lưu: SpO2 không được ghi; `PUT /prescriptions/{id}` và `supersede` bỏ liều sáng/trưa/chiều/tối; `complete` ghi đè `loi_dan_tai_kham` bằng NULL; đường dùng thuốc không có trong schema | `clinical_workspace_service.py:557-574`, `prescription_fsm_service.py:285-294, 342-352`, `clinical_encounter_service.py:694-697` |
| P1-7 | Số lượng thuốc hiển thị (tính từ liều × ngày) khác số lượng lưu, ký và in; thuốc mới thêm in ra "10 Viên" | `StepPrescription.jsx:486, 549`, `useDoctorWorkstationLogic.jsx:115`, `PrescriptionPrintAndCopyModal.jsx:846` |
| P1-8 | Kiểm tra dị ứng: FE không gọi API, chỉ so chuỗi ở client, chỉ hiện banner (vẫn kê và ký được), bỏ sót thuốc phối hợp (dị ứng Amoxicillin, kê Augmentin "Amoxicillin + Acid Clavulanic" → không cảnh báo). API `allergy-check` đọc bảng `patient_allergies` không có code nào ghi vào, và có thể tra nhầm bệnh nhân qua `PatientProduction.id`. Dữ liệu dị ứng thật nằm ở `BenhNhan.di_ung_thuoc` và `LuotKham.tien_su_di_ung` | `fe/src/utils/constants/clinical.js:404-413`, `StepPrescription.jsx:595-607`, `clinical_prescription_service.py:277-299` |
| P1-9 | Sao chép đơn cũ hỏng cả hai đầu: route nhận `int` nên `ticket-<id>` bị 422; nếu truyền số thì 500 do import `PrescriptionItemCreate` không tồn tại và đọc các trường không có. FE nuốt lỗi, tạo đơn giả cục bộ và vẫn báo thành công | `routers/clinical.py:714`, `clinical_prescription_service.py:254-272`, `ClinicalService.js:1165-1192`, `PrescriptionPrintAndCopyModal.jsx:467` |
| P1-10 | Workspace ký đơn thẳng DRAFT → SIGNED, bỏ bước VALIDATED, chữ ký là chuỗi client gửi tùy ý; đơn VALIDATED bị đổi thuốc mà không lùi về DRAFT | `clinical_workspace_service.py:1111-1119` |
| P1-11 | Admin bấm ký đơn nhưng hệ thống ghi người ký là bác sĩ kê đơn | `prescription_fsm_service.py:229` |
| P1-12 | Duyệt đính chính chỉ đổi trạng thái, nội dung mới không được áp dụng hay hiển thị ở đâu; bác sĩ bất kỳ (khác người tạo) đều duyệt được; FE luôn gửi mức `TRUNG_BINH` nên né được yêu cầu số biên bản kiểm thảo của mức CAO; FE không hiển thị trạng thái đính chính | `clinical_amendment_service.py:140, 334-356`, `ClinicalService.js:888, 912` |
| P1-13 | Lời lẽ "ký số" không trung thực: chữ ký đơn là chuỗi `SHA256:SIG:<id>:<thời gian>` do trình duyệt tự sinh, không PIN/OTP/USB token; giao diện ghi "ĐÃ KÝ SỐ ĐIỆN TỬ… TT 04/2022"; `seal-and-sign` bịa `RSA-SHA256-SIG`, số CCHN, serial chứng thư và đường dẫn PDF không tồn tại | `StepPrescription.jsx:103, 277-281`, `ClinicalService.js:1263`, `routers/clinical.py:382`, `clinical_encounter_service.py:749-764` |
| P1-14 | ICD-10 không được kiểm khi lưu qua workspace: nhận mọi chuỗi `ma_icd10`, tên mặc định là chính mã; không chặn hai chẩn đoán chính (chỉ lộ lúc khóa). FE chỉ cho chọn từ danh sách nên đường giao diện an toàn | `clinical_workspace_service.py:917-967` |
| P1-15 | (chưa chắc tái hiện) Khi thiếu `luot_kham_server_id`, khóa chỉ đặt cờ cục bộ mà vẫn báo "Đã hoàn tất khám và khóa bệnh án", mất khi F5 | `ClinicalService.js:830-837` |

### 3.3 P2 — đề xuất chấp nhận giới hạn

- ICD/thuốc lặng lẽ dùng danh sách cứng khi API lỗi; có 3 danh mục ICD rời nhau, `/clinical/icd10/search` tự chèn 8 mã cứng trong request GET và có nhánh 500.
- Không validate liều/số ngày âm hoặc rỗng ở client; workspace không giới hạn giá trị, chuỗi quá dài gây 500.
- `validate`/`sign` không khóa dòng (ký đồng thời thì lần sau ghi đè).
- Ký đơn xong (chưa khóa) thì ô hẹn tái khám bị tắt.
- Poll CLS 5 giây có thể làm mất phần đang gõ trong 800ms chưa lưu.
- Drawer "Lịch sử bệnh án" luôn trống; `ClinicalRail.jsx`, `ClsResultRail.jsx` là code chết.
- Không hủy được chỉ định CLS từ giao diện (prop `onCancelOrder` không được dùng).
- `bac_si_ke_don_id = bs_id or 1`; GET workspace có thao tác ghi.

### 3.4 Điểm đã ổn

- Không thấy IDOR bác sĩ B ↔ bác sĩ A trên workspace, chẩn đoán, chỉ định, đơn thuốc, khóa, đính chính (cả id số và `ticket-<id>`); đã có test.
- Không tạo trùng lượt khám (unique + `FOR UPDATE`).
- Sau khi khóa, workspace-state, chẩn đoán, chỉ định, tạo đơn mới, khám chuyên khoa đều bị chặn 409.
- Bệnh nhân không xem được hồ sơ người khác; `/patient/prescriptions` đã lọc đơn nháp; kết quả CLS phía bệnh nhân chỉ trả kết quả đã duyệt.
- Người tạo đính chính không tự duyệt được.
- ICD và thuốc tìm từ DB thật, giao diện không cho lưu ICD tự do.

---

## 4. Đề xuất Phase B (tối thiểu, không migration, không sửa file của PR #121)

| Patch | Việc sửa | Test kèm |
|---|---|---|
| 5.1 EMR core | (a) Workspace cho phép xóa trắng ô văn bản và lưu SpO2. (b) Bỏ toast lưu giả của F5/Ctrl+S, không chặn F5. (c) Chỉ báo "Đã lưu" chỉ hiện khi server trả thành công, lỗi thì báo. (d) `complete` không ghi đè lời dặn bằng NULL | Lưu → F5 còn đủ trường, xóa trắng → F5 vẫn trắng |
| 5.2 ICD-10 | Workspace kiểm mã theo danh mục `/medical/icd10` (đang dùng), tối đa một chẩn đoán chính | Mã không có trong danh mục → 422 |
| 5.3 Kê đơn | (a) Số lượng tính một chỗ, lưu = hiển thị = in. (b) Sửa sao chép đơn cũ (nhận `ticket-<id>`, sửa import và trường) và bỏ fallback giả. (c) Dị ứng: `allergy-check` đọc `BenhNhan.di_ung_thuoc` + `LuotKham.tien_su_di_ung`, FE gọi khi thêm thuốc, xử lý thuốc phối hợp; mức chặn theo quyết định PO. (d) Giữ liều theo buổi khi PUT/supersede | Augmentin với dị ứng Amoxicillin → có cảnh báo; sao chép đơn → đơn thật trên server |
| 5.4 Ký & khóa | (a) Thêm các trạng thái đã gửi cổng vào danh sách bất biến (bỏ `xfail`). (b) Mọi thao tác đơn thuốc và hủy CLS kiểm `is_locked`. (c) Khóa EMR đòi đơn (nếu có) đã ký, và chặn mọi CLS chưa có kết quả. (d) Workspace không còn ký thẳng DRAFT → SIGNED. (e) Ghi đúng người ký. (f) `seal-and-sign` và `vitals` chỉ làm việc trên `LuotKham`, hoặc tắt theo quyết định PO. (g) FE khóa hẳn F4/F8/▲▼ khi đã ký/khóa. (h) Đổi lời lẽ thành "ký điện tử nội bộ", bỏ "CHỨNG THƯ SỐ", bỏ dữ liệu chứng thư bịa. (i) Bản in lấy ngày sinh, tên bác sĩ thật (bổ sung vào payload workspace), không còn giá trị mặc định bịa, chỉ in dấu "đã ký/đã khóa" khi đúng là đã ký/đã khóa | Khóa → PUT/sign/supersede đơn → 409; đơn UNKNOWN_RESULT → 409; khóa khi đơn DRAFT → 409 |
| 5.4b Đính chính | Theo quyết định PO về người duyệt; FE hiển thị trạng thái đính chính; nội dung đã duyệt hiển thị kèm bệnh án | Người không đủ quyền duyệt → 403 |
| 5.5 Bệnh nhân + E2E | Bệnh nhân chỉ thấy bệnh án đã khóa và đơn đã ký (theo quyết định PO). E2E: khám → chẩn đoán → kê đơn → ký → khóa → thử sửa bị chặn → bệnh nhân xem | Bệnh nhân gọi encounter chưa khóa → không thấy nội dung nháp |

Ngoài phạm vi: gửi đơn ra Cổng Đơn thuốc Quốc gia (Batch 8), kho dược, PKI thật.

---

## 5. Cần Project Owner quyết định

1. **Bệnh nhân thấy gì khi bác sĩ chưa khóa bệnh án?** *Đề xuất*: chỉ thấy lượt khám "đang khám" (ngày, bác sĩ, khoa), không thấy chẩn đoán/kết luận/bệnh sử/đơn thuốc cho tới khi khóa.
2. **Kiểm tra dị ứng chặn hay cảnh báo?** *Đề xuất*: cảnh báo rõ, muốn kê tiếp thì bác sĩ phải bấm xác nhận; không chặn cứng (bác sĩ có thể có lý do chuyên môn).
3. **Khóa bệnh án khi đơn chưa ký?** *Đề xuất*: bắt buộc ký đơn trước khi khóa (nếu ca có kê thuốc).
4. **Ai duyệt đính chính, và duyệt có tự sửa bệnh án không?** Hiện tại: bác sĩ bất kỳ khác người tạo, duyệt không sửa gì. Tài liệu tài khoản demo ghi Admin "duyệt biên bản đính chính bệnh án EMR". *Đề xuất*: chỉ Admin duyệt; duyệt **không** tự sửa bệnh án gốc (bản gốc giữ nguyên làm bằng chứng), nội dung đính chính đã duyệt hiển thị kèm bệnh án và bản in.
5. **Endpoint `seal-and-sign` (FE không dùng)?** *Đề xuất*: tắt hẳn, vì "khóa bệnh án" hiện tại đã là bước chốt hồ sơ, và endpoint này đang bịa dữ liệu chứng thư.
6. **Lời lẽ chữ ký:** *Đề xuất*: đổi toàn bộ "ký số"/"chứng thư số" thành "ký điện tử nội bộ" (xác nhận bằng tài khoản bác sĩ), ghi rõ đây không phải chữ ký số được chứng thực.

Sau khi PO duyệt, Phase B làm trên nhánh mới cắt từ `origin/develop`, 1 PR vào `develop`.

---

## 6. Kết quả Phase B (nhánh `fix/batch5-emr-prescription`, trên `origin/develop` db51aff)

### 6.1 Quyết định của PO đã áp dụng

| # | Quyết định | Cách làm |
|---|---|---|
| 1 | Bệnh nhân chỉ thấy thông tin cơ bản khi chưa khóa | `/patient/medical-records`: lượt khám chưa khóa chỉ còn ngày, bác sĩ, khoa, trạng thái; ẩn lý do khám, triệu chứng, bệnh sử, kết luận, chẩn đoán, sinh hiệu, lời dặn, đơn thuốc. `/patient/prescriptions` chỉ trả đơn của hồ sơ đã khóa. `/clinical/encounters/{id}`, `/encounters/{id}/prescriptions`, `/prescriptions/{id}` trả 403 với bệnh nhân khi chưa khóa; `/my-history` chỉ liệt kê lượt đã khóa. Kết quả CLS đã duyệt vẫn xem được như Batch 4 |
| 2 | Dị ứng: cảnh báo + bác sĩ xác nhận, không chặn cứng | `allergy-check` đọc `BenhNhan.di_ung_thuoc` + `LuotKham.tien_su_di_ung` gần nhất, tách hoạt chất phối hợp và nhóm thuốc (penicillin, NSAID, sulfamid, cephalosporin), trả `has_conflict`, `is_blocked=false`. FE gọi API khi thêm thuốc và trước khi ký; có xung đột thì hiện hộp thoại "Tôi xác nhận vẫn kê / Không kê" |
| 3 | Bắt buộc ký đơn trước khi khóa | `complete` trả 422 nếu đơn có thuốc mà còn DRAFT/VALIDATED. FE chặn trước bằng hộp thoại "Đơn thuốc chưa được ký" và đưa về Bước 4 |
| 4 | Chỉ Admin duyệt đính chính, không sửa bệnh án gốc | `approve`/`reject` chỉ cho ADMIN (403 với bác sĩ). Duyệt không đổi bệnh án. Tab "Đã khám" của bác sĩ hiển thị danh sách đính chính kèm trạng thái; bản in bệnh án in thêm mục "Biên bản đính chính đã duyệt (bổ sung, không sửa bệnh án gốc)" |
| 5 | Bỏ `seal-and-sign` | Gỡ route (404). `vitals` chỉ ghi vào `LuotKham` khi id là lượt khám thật |
| 6 | Giữ lời lẽ "ký số" cho demo | Không đổi chữ. Chỉ sửa dữ liệu bịa và chỉ in dấu "CHỨNG THƯ SỐ" / "Ký số hồ sơ" khi đơn đã ký / hồ sơ đã khóa; chưa ký thì in "BẢN NHÁP" |

### 6.2 Lỗi đã sửa

| Mức | Lỗi | Sửa |
|---|---|---|
| P0-1 | `seal-and-sign`/`vitals` lẫn ID `luot_kham` ↔ `encounters` | Gỡ `seal-and-sign`; `vitals` ưu tiên `LuotKham` |
| P0-2 | Đơn đã gửi cổng vẫn sửa được | `assert_immutable` đổi sang danh sách trắng: chỉ DRAFT/VALIDATED được sửa. Bỏ `xfail` của test đối kháng |
| P0-3 | Khóa EMR xong vẫn sửa/ký/thay thế đơn | `validate`, `sign`, `supersede`, `PUT` đơn kiểm `is_locked` → 409 |
| P0-4 | Bệnh nhân xem bệnh án nháp | Xem quyết định 1 |
| P0-5 | Bản in có dữ liệu bịa, luôn in dấu chứng thư | Workspace trả thêm `ngay_sinh`, `dia_chi`, `ten_bac_si`; bỏ mặc định `15/05/1990`, SĐT, giới tính, địa chỉ "Hà Nội", tên bác sĩ, giá 15000, số lượng 10; dấu chỉ in khi đã ký/đã khóa |
| P1-1 | Khóa khi đơn còn DRAFT | Quyết định 3 |
| P1-2 | Khóa được khi CLS còn dở; hủy CLS sau khóa | `complete` coi mọi trạng thái ngoài `da_co_ket_qua/da_duyet/da_huy/hoan_thanh` là chưa xong; hủy CLS trên hồ sơ đã khóa → 409 |
| P1-3 | F4/F8/▲▼ đổi đơn đã ký | Phím tắt và nút áp mẫu/đơn cũ bị khóa khi đơn đã ký hoặc hồ sơ đã khóa; ▲▼ khóa theo trạng thái chỉ đọc |
| P1-4 | F5/Ctrl+S báo lưu giả, chặn F5 | Ctrl+S gửi thật lên server và chỉ báo thành công khi server trả OK; F5 trả lại cho trình duyệt |
| P1-5 | Chỉ báo "Đã lưu" sai, không xóa trắng được | Lưu nháp báo lỗi khi server lỗi/không gửi được; backend cho xóa trắng lý do khám, bệnh sử, khám bộ phận |
| P1-6 | Mất SpO2, liều theo buổi, lời dặn bị ghi NULL | Lưu SpO2; `PUT`/`supersede` giữ liều sáng/trưa/chiều/tối; `complete` chỉ ghi trường được gửi |
| P1-7 | Số lượng hiển thị ≠ lưu ≠ in | Một công thức: liều/ngày × số ngày (làm tròn), dùng cho lưới, autosave, ký, bản in và backend |
| P1-8 | Dị ứng không gọi API, bỏ sót thuốc phối hợp | Quyết định 2 |
| P1-9 | Sao chép đơn cũ hỏng hai đầu, báo thành công giả | Backend sửa import và map đúng trường; FE sao chép cục bộ vào đơn nháp (autosave lưu thật), bỏ đơn giả và toast giả |
| P1-10 | Workspace ký thẳng DRAFT → SIGNED | Workspace không còn ký; đơn VALIDATED bị đổi thuốc lùi về DRAFT; ký chỉ qua `validate` → `sign` |
| P1-11 | Admin ký đơn nhưng ghi tên bác sĩ | `sign` chỉ cho bác sĩ, ghi đúng bác sĩ ký |
| P1-12 | Đính chính: ai cũng duyệt, không hiển thị | Quyết định 4 |
| P1-13 | Lời lẽ "ký số" | Giữ nguyên theo quyết định 6; dữ liệu chứng thư bịa đã gỡ cùng `seal-and-sign` |
| P1-14 | ICD-10 không kiểm qua workspace | Kiểm định dạng mã, tối đa một chẩn đoán chính, mã ngoài danh mục phải có tên bệnh (422) |
| P1-15 | Thiếu id server vẫn báo đã khóa | FE báo lỗi thay vì khóa giả cục bộ |

### 6.3 Bằng chứng kiểm thử

| Hạng mục | Kết quả |
|---|---|
| Backend pytest toàn bộ (DB PostgreSQL mới, nhánh đã cập nhật lên develop db51aff) | **918 passed**, 11 skipped, 0 failed (develop trước Batch 5: 902 passed ở ac80cbc) |
| Test mới `test_batch5_emr_prescription.py` (12 test) | 12/12 pass. Chạy trên code chưa sửa: **11/12 fail**. Test còn lại (đơn đã ký không bị workspace ghi đè) là test chống hồi quy |
| Test cũ được cập nhật theo quyết định PO | Ký đơn trước khi khóa: `test_p0_auto_invoice_on_complete`, `test_prescription_flow`, `test_tclinic_aligned_encounter`, `test_walk_in_full_clinical_lifecycle`. Chỉ Admin duyệt đính chính: `test_compliance_audit_trail`, `test_medical_record_immutability_and_amendment`. Bệnh nhân chỉ thấy hồ sơ đã khóa: `test_patient_online_results`, `test_pj2026_326_patient_e2e`, `test_batch4_doctor_ktv` (bệnh nhân nay bị chặn hẳn chi tiết lượt khám chưa khóa; kiểm tra "kết quả CLS chưa duyệt bị ẩn" giữ nguyên qua API danh sách chỉ định). Bỏ `xfail` của `test_adversarial_prescription_fsm` |
| Ruff | All checks passed |
| FE `npm test` | 179/179 pass |
| FE oxlint | 0 lỗi, 167 cảnh báo (trước: 168) |
| FE build | OK |
| E2E `08-emr-prescription-lifecycle` (mới) | **PASS**: mở vé → gọi vào khám → khám → chọn ICD → kê thuốc → Ctrl+S lưu thật lên server → bấm khóa khi đơn chưa ký bị chặn → ký đơn (ô thêm thuốc bị khóa) → khóa bệnh án → mở lại: không còn nút khóa, ô ICD bị khóa. Không có lỗi trang hay HTTP 5xx |
| E2E 01, 02, 04, 05, 06, 07 | PASS (chạy cả bộ trên DB demo vừa reset) |
| E2E 03 (thu ngân) | FAIL, **có từ trước, ngoài phạm vi**: spec vẫn tìm nút "Hôm nay" đã bị bỏ khỏi `/reception/cashier` ở Batch 1–3 (giống lúc nghiệm thu Batch 4) |

### 6.4 Giới hạn chấp nhận (P2)

- Lời lẽ "ký số"/"chứng thư số" giữ nguyên cho demo (quyết định PO). Chữ ký vẫn là chuỗi xác nhận nội bộ, không phải chữ ký số được chứng thực.
- `allergy-check` cho mọi nhân viên lâm sàng tra theo `patient_id`, chưa giới hạn bác sĩ đang khám bệnh nhân đó.
- Số lượng thuốc làm tròn khi liều có số lẻ (0,5 viên × 5 ngày = 3 viên).
- Bệnh nhân chưa xem được nội dung đính chính trên cổng bệnh nhân; nội dung đã duyệt hiển thị cho bác sĩ và trên bản in bệnh án.
- Các mục ở 3.3 giữ nguyên.
- Spec E2E 03 thu ngân cần cập nhật theo giao diện mới, ngoài phạm vi Batch 5.
