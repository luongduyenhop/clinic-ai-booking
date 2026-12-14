# BATCH 8 – INTEGRATION + CLEANUP · Phase A Audit (Patch 8.0)

- Nhánh kiểm tra: `develop` @ `e3a4e75` (đã gồm Batch 4–7, PR #123–#126).
- Phạm vi: kiểm kê tích hợp (AI Triage, SMTP OTP, SePay, VietQR, Cloudinary, Cổng Đơn thuốc Quốc gia, HSSK), độ tin cậy tích hợp trên Golden Path, contract chéo module (Lịch hẹn → … → Cổng bệnh nhân), và danh sách dọn dẹp có bằng chứng không còn caller.
- Cách làm: đọc code backend + frontend (chỉ đọc), chia 4 nhánh đọc song song, tự kiểm chứng lại các lỗi P0/P1 trên code. Chưa sửa dòng code nào, chưa chạy lại suite.
- Nhắc lại: **Lễ tân và Thu ngân là một** nhóm nghiệp vụ (Batch 7 đã cấp quyền tiếp đón cho `thu_ngan`). Không đề xuất làm ngược hành vi đã chốt ở Batch 4–7. Không đụng file của PR #121 (`PatientBanner`, `QueuePanel`, `WorkstationEmptyState`, `WorkstationHeaderBar`, `examHelpers.js`); mục P2-4 bên dưới chạm `QueuePanel.jsx` nên để sau khi PR #121 xong.

---

## 1. Baseline

Số liệu sau Batch 7 (đo ở Phase B Batch 7 trên cùng mã nguồn đã merge thành `e3a4e75`), dùng lại, không chạy lại:

| Hạng mục | Kết quả |
|---|---|
| Backend pytest toàn bộ (DB PostgreSQL mới, Python 3.11) | 944 passed, 11 skipped, 0 failed |
| Ruff | pass |
| FE `npm test` | 185/185 |
| FE `npm run lint` | 0 lỗi, 167 cảnh báo |
| FE `npm run build` | pass |
| E2E 01–10 | 10/10 |

Lưu ý: `fe/package.json:11` liệt kê hai file `tests/test_paraclinical_challenger.mjs` và `tests/test_reception_admin_sync_challenger.mjs` **không tồn tại**; `npm test` vẫn báo 185/185 nên hai file này đang không chạy (P2-15).

Test hiện có xanh nhưng **khóa cứng hành vi giả lập** của cổng đơn thuốc: `test_p2_prescription_gateway_and_compliance.py:89-159`, `test_compliance_prescription_fsm.py`, `test_challenger_m2_gateway_adversarial.py`, `test_adversarial_prescription_fsm.py:78-80,142-144`, `fe/tests/prRegressionGuard.test.mjs:171-178` khẳng định ACCEPTED, biên nhận `RECEIPT-BYT-`, ping `code == 200`. Không có test nào cho TypeSafe; test duyệt CLS có thể đang gọi mạng thật.

---

## 2. Bản đồ tích hợp

### 2.1 Bảng phân loại

| Tích hợp | Phân loại | Cấu hình / URL | Khi thiếu cấu hình | Bằng chứng |
|---|---|---|---|---|
| AI Symptom Triage (bệnh nhân) | **REAL – mô hình cục bộ** (sklearn, file `ai_disease_model_v2.joblib`) | `AI_CONFIDENCE_THRESHOLD`; không gọi LLM | Lỗi nạp mô hình → gợi ý "Nội tổng quát" kèm lý do "Model AI hiện không sẵn sàng" (trung thực) | `app/ml/triage_model.py:16-34`, `services/ai_service.py:223-285`; FE `AiTriageService.js:31` ← `SymptomSurveyPage.jsx:102` |
| TypeSafe "judge" (chấm ưu tiên khi duyệt CLS) | **REAL – gọi ra ngoài, bật mặc định** | `https://api.typesafe.ai/v1/judge` mặc định qua `os.getenv` (không nằm trong `config.py`), timeout 2 s | Không cần khóa API vẫn gọi; lỗi → lặng lẽ dùng điểm tất định | `services/ai_triage/typesafe_triage_service.py:91-149, 562-616`; gọi từ `services/subclinical/cls_approval_service.py:233-244` |
| SMTP Email OTP | **REAL**; **DISABLED** trên bản demo (`ENABLE_OUTBOUND_NOTIFICATIONS=false` bắt buộc khi `ENVIRONMENT=demo`) | `SMTP_*`, timeout 10 s | 503, rollback OTP và tài khoản đăng ký; không báo thành công giả | `config.py:82-104,155-156`, `services/integrations/email_service.py:34-94`, `auth_service.py:89-99` |
| SePay | **REAL – chỉ webhook vào**; không gọi API SePay ra ngoài | `SEPAY_WEBHOOK_TOKEN`/`SEPAY_API_KEY`, `/api/v1/cashier/webhook/sepay` + alias `/api/v1/webhook/sepay` | Hosted không có token → 403; không hosted + `DEBUG` + không token → **mở** | `services/billing/cashier_webhook_service.py:35-77,132-256`, `routers/cashier.py:494-512`, `routers/api_v1.py:40-46` |
| `services/billing/sepay_service.py` | **DISABLED (code chết)** | — | Không route nào gọi; chỉ test dùng | mục 3.4 |
| VietQR (mã QR quầy) | **REAL – ảnh QR bên thứ ba dựng ở FE** (`img.vietqr.io`, `qr.sepay.vn`) | Tài khoản lấy từ `SEPAY_*` (Batch 7); FE `VITE_SEPAY_*` | Tài khoản mẫu bị chặn, giao diện mời chuyển tiền mặt | `fe/src/utils/constants/paymentConfig.js:3-156`, `VietQrModal.jsx:66-391` |
| `generate-vietqr` backend | **DISABLED trên hosted**, BROKEN ở dev (`None-0901234567` khi thiếu BIN) | — | FE không gọi | `routers/cashier.py:453-456`, `production_cashier_service.py:205-223` |
| "VietQR" trang Quản lý thu chi lễ tân | **MOCK** – biểu tượng, không phải mã quét được | — | Một lần bấm ghi nhận VIETQR | `pages/reception/AdministrationPage.jsx:61-77,371-382` |
| Cloudinary | **REAL khi cấu hình, DISABLED mặc định** (compose để trống) | `CLOUDINARY_*`, timeout 30 s | Lưu file cục bộ `CLS_UPLOAD_DIR` (tải về có kiểm quyền) | `services/integrations/cloudinary_service.py:29-62`, `cls_file_service.py:37-109` |
| Cổng Đơn thuốc Quốc gia | **MOCK trong tiến trình, luôn thành công**; không có HTTP, không có biến cấu hình | Không có | Vẫn "ACCEPTED"; mã cơ sở/CCHN mặc định `CS-79-0123`, `BS-CCHN-0987` | `services/compliance/national_gateway_service.py:59-235`; guard demo `require_live_clinical_integration` là no-op (`routers/clinical.py:66-67`) |
| Ping cổng (`/compliance/gateway-ping`) | **MOCK** – `SELECT 1` vào DB cục bộ | — | Luôn `connected`, `code 200`, phiên bản "DonThuocQG-BYT v2.4 (Live FSM)" | `compliance_gateway_service.py:334-350` |
| HSSK (`/compliance/hssk-records`) | **MOCK** ở backend, **BROKEN** ở FE | — | Gắn nhãn "Đã đồng bộ HSSK" cho mọi lượt đã khóa, không gửi đi đâu; FE luôn rỗng | `compliance_gateway_service.py:281-332`; FE `ComplianceAndAuditPage.jsx:275-289` đọc `.items` của một mảng |
| Bảng lịch sử đồng bộ `LichSuDongBoDonThuoc` | **DISABLED** – không code nào ghi | — | Lịch sử dựng lại từ trường của đơn | `prescription_fsm_service.py:485-515` |
| Luồng hóa đơn `*_production` (`/billing/*`, `/cashier/encounters/{id}/fee-sheet|create-invoice`, `/payments/webhook`) | **DISABLED với FE nhưng vẫn mở API**; giá công khám cứng 150.000đ | `fee-sheet`, `create-invoice` **không** bị chặn trên hosted | — | `routers/cashier.py:404-450`, `routers/billing.py`, `production_cashier_service.py:89` |

### 2.2 Golden Path dùng tích hợp nào

| Bước | Tích hợp |
|---|---|
| Bệnh nhân khảo sát triệu chứng | AI cục bộ |
| Đăng ký/OTP | SMTP (tắt trên demo; FE demo chuyển `/register` về `/login`) |
| KTV duyệt kết quả CLS | **TypeSafe (gọi ra ngoài)** |
| Bác sĩ ký đơn → "Gửi cổng" | Cổng đơn thuốc (mô phỏng) |
| Thu ngân thu tiền | VietQR (ảnh) + SePay webhook |
| KTV đính kèm ảnh | Cloudinary nếu bật, mặc định lưu cục bộ |

---

## 3. Kết quả audit

### 3.1 P0 — lộ dữ liệu, ghi sai dữ liệu pháp lý

| # | Lỗi | Bằng chứng | Tái hiện |
|---|---|---|---|
| P0-1 | **Duyệt kết quả CLS gửi dữ liệu y tế ra bên thứ ba theo mặc định.** Mỗi lần KTV duyệt kết quả của lượt khám còn vé chờ, backend POST tên dịch vụ, nhóm dịch vụ, kết luận, **chỉ số chi tiết** (`tri_so_chi_tiet`) kèm **thông tin người duyệt** tới `https://api.typesafe.ai/v1/judge`. URL có giá trị mặc định cứng, đọc bằng `os.getenv` ngoài `config.py`, không cần khóa API, không có công tắc tắt, không có thỏa thuận xử lý dữ liệu. Phản hồi không được kiểm: `{"score":3}` đặt bệnh nhân lên ưu tiên khẩn cấp; `score` không phải số → `int()` ném lỗi, cả thao tác duyệt trả 500 và rollback. Lời gọi chạy trong lúc giữ khóa dòng chỉ định | `typesafe_triage_service.py:91-92, 136-149, 587-605`; `cls_approval_service.py:150-165, 233-244` | Mở mạng ra ngoài, KTV duyệt một kết quả → quan sát DNS/HTTPS tới `api.typesafe.ai`. Trỏ `TYPESAFE_ENDPOINT_URL` vào máy giả trả `{"score":"high"}` → duyệt trả 500 |
| P0-2 | **Cổng Đơn thuốc Quốc gia giả lập ghi kết quả "đã được Bộ Y tế tiếp nhận" vĩnh viễn vào đơn đã ký.** Đồng bộ đặt `ACCEPTED`, mã đơn quốc gia 14 số (`01`/`08924` cứng), biên nhận `RECEIPT-BYT-<id>-<uuid>`, `ma_ket_qua_cong="200"`, thông điệp "Cổng đơn thuốc quốc gia đã tiếp nhận và xác thực đơn thuốc thành công". `ACCEPTED` chỉ đi được sang `SUPERSEDED`, nên khi có cổng thật các đơn này sẽ không bao giờ được gửi. Mã giả được in trên đơn và hiện cho bệnh nhân ("Đã liên thông"). Đồng bộ còn ghi một dòng nhật ký truy cập dữ liệu y tế loại `EXPORT` "Liên thông đơn thuốc điện tử lên Cổng Đơn thuốc Quốc gia (TT 26/2025/TT-BYT)" dù không có gì được gửi | `national_gateway_service.py:97-104, 193, 205-217`; `prescription_fsm_service.py:57`; `compliance_gateway_service.py:227-237`; FE `patientResultMapping.js:56` | Bác sĩ ký đơn → `POST /api/v1/compliance/prescriptions/{id}/sync` → 200; DB: `ACCEPTED`, mã `0108924…`; `GET /compliance/audit/patients/{pid}` có dòng EXPORT |

### 3.2 P1 — báo thành công giả, sai dữ liệu, hỏng luồng chính

| # | Lỗi | Bằng chứng |
|---|---|---|
| P1-1 | **Giao diện trình bày cổng đơn thuốc và HSSK như kết nối thật, không có nhãn Sandbox.** Ping là `SELECT 1` nhưng hiện "Cổng Đơn thuốc Quốc gia & HSSK phản hồi 200 OK (Độ trễ …ms)", "ONLINE", "Trực tuyến" (FE còn bỏ qua `connected`/`code`). Toast "Đã liên thông đơn thuốc … lên Cổng Quốc gia (Mã QG: …)", "Đã đồng bộ N đơn thuốc … thành công" (bỏ qua `failed_count`), "Đã làm mới và đồng bộ dữ liệu Sổ Sức Khỏe Điện Tử" (nút HSSK không gửi gì), nhãn "Bộ Y tế xác nhận", "Biên nhận Bộ Y tế", "Chứng thư số HSM: Đang kích hoạt… VNPT SmartCA HSM đã tích hợp". FE còn tự bịa biên nhận `RCPT-BYT-…-OK`, khóa `IDEM-…`, và bản in đơn hiện "Mã ĐT QG" `RX-ticket-<id>-<năm>-VN` khi đơn chưa có mã | `ComplianceAndAuditPage.jsx:300-310, 336-337, 380, 388-395, 776-788, 971, 1227-1236, 1332-1335, 1512-1518`; `SettingClinicPage.jsx:91-104, 290-298`; `StepPrescription.jsx:299-303, 375`; `printMedicalDocuments.js:93, 156`; backend `compliance.py:322, 343, 367, 376` |
| P1-2 | **Tiền chuyển khoản SePay không khớp hóa đơn không được lưu ở đâu ngoài log.** Giao dịch không tìm được hóa đơn, thừa tiền, thiếu tiền, hoặc trùng với hóa đơn đã thu đều chỉ ghi log; phản hồi luôn `success: true` nên SePay không gửi lại. Thu ngân không nhìn thấy, dễ thu tiền mặt lần hai | `cashier_webhook_service.py:132-188, 238-256, 302-307`; `core/response.py:48-55` |
| P1-3 | **Luồng hóa đơn `*_production` vẫn gọi được trên bản deploy.** `GET /cashier/encounters/{id}/fee-sheet` và `POST /cashier/encounters/{id}/create-invoice` chỉ dùng `cashier_role_guard` (không có `require_bank_integration`), tạo hóa đơn ở bảng `invoices` riêng với công khám cứng 150.000đ, thu ngân không bao giờ thấy | `routers/cashier.py:404-450`; `production_cashier_service.py:89` |
| P1-4 | **"VietQR" ở trang Quản lý thu chi (lễ tân) là biểu tượng, không phải mã quét được**; chọn VietQR rồi bấm "Xác nhận đã thu" ghi hóa đơn đã thu bằng chuyển khoản, không có bước đối soát ngân hàng | `pages/reception/AdministrationPage.jsx:61-77, 371-382` |
| P1-5 | **Toast thành công giả còn sót trên màn hình đang dùng.** Bác sĩ: "Đã gửi phiếu yêu cầu đổi ca trực tới Ban Điều Hành" và xin nghỉ chỉ thêm vào danh sách cục bộ (`DoctorShiftRequestModal.jsx:60-69, 111-114`, cha `DoctorScheduleTab.jsx:389` không truyền callback); "Đã gửi … tới máy in" không in gì (`DoctorCertificateModal.jsx:11-12`); sửa hồ sơ bác sĩ chỉ đổi state (`DoctorEditProfileModal.jsx:33-34`). Lễ tân: "Đã đồng bộ…" dù tải lại lỗi (`useQueuePageLogic.js:175-219`). Admin: "Đã tải lên tệp mẫu … thành công" chỉ lưu tên file (`TemplateManagementPage.jsx:42`, trang đang có trong menu); khôi phục dữ liệu mẫu báo thành công khi API lỗi (`AdminHeader.jsx:140-141`); nhập file danh mục báo thành công trước khi API trả kết quả (`useCatalogManagementLogic.js:277-288`); lưu cấu hình ở trang Tuân thủ không kiểm kết quả (`ComplianceAndAuditPage.jsx:248-260`) |
| P1-6 | **Danh sách bệnh nhân của lễ tân không sang được trang 2; chọn 100/trang báo lỗi.** `/reception/patients` trả mảng trơn, không có `meta`, nên FE coi tổng = số dòng đang hiện; backend giới hạn `page_size ≤ 50` còn FE cho chọn 100 | `routers/reception.py:459-475`; `fe/src/utils/helpers/apiHelper.js:44-52`; `receptionSlice.js:386-390`; `PatientsPage.jsx:250-256` |

### 3.3 P2 — đề xuất chấp nhận giới hạn hoặc làm nếu rẻ

**Tích hợp**
1. HSSK tab luôn rỗng (FE đọc `.items` của một mảng và map key snake_case trong khi backend trả camelCase) (`ComplianceAndAuditPage.jsx:275-289`, `AdminService.js:651-657`). Sẽ hết nếu ẩn tab theo câu 3.
2. Khóa idempotency của cổng nằm trong bộ nhớ, không giới hạn, kiểm **trước** trạng thái và không gắn với đơn: đơn đã thay thế gửi lại khóa cũ vẫn "ACCEPTED… thành công"; đơn B dùng khóa của A nhận biên nhận của A (`national_gateway_service.py:27, 76-77, 129-146`). Chuyển `COMPLETED→ISSUED` ghi thẳng, bỏ qua FSM (`compliance_gateway_service.py:214-216`). `sync-all` không khóa dòng, nuốt mọi lỗi (`:264-272`). Ô tìm kiếm gửi `search` trong khi service đọc `q` (`ComplianceAndAuditPage.jsx:265` vs `AdminService.js:629`). Đơn `UNKNOWN_RESULT`/`ISSUED` hiện "Chờ ký", không có nút gửi lại (`:959-975`).
3. Webhook SePay **mở** khi không hosted + `DEBUG=True` + chưa đặt token (mặc định của `.env.example`) (`cashier_webhook_service.py:68-71`); webhook không kiểm `accountNumber`; nội dung ngắn `CLINIC HD <số>` được hiểu là **id** hóa đơn (`:26, 108-111`). Hosted đã chặn đúng.
4. Cloudinary (khi bật): URL công khai, FE hiển thị không cần đăng nhập; xóa file không xóa bản trên Cloudinary (`cloudinary_service.py:53`, `cls_file_service.py:173-192`, `ClsImageUploader.jsx:24-27`).
5. AI: endpoint khảo sát triệu chứng cho gọi ẩn danh, không giới hạn tần suất, mỗi lần ghi một dòng `PhanTichAI` (`routers/ai_triage.py:23-52`); luật từ khóa có độ tin cậy cứng 0,95/0,90/0,85 và FE bỏ nhãn "Định tuyến theo từ khóa" (`ai_service.py:33-37`, `SpecialtyRecommendation.jsx:7-13`); phiên bản numpy/pandas khi dựng mô hình khác lúc chạy (`triage_assets/requirements_model.txt` vs `requirements.txt:26-29`), lỗi thì rơi về gợi ý trung thực.
6. `AdminService.suggestSpecialtyByAI` nuốt lỗi và cảnh báo cấp cứu, trả gợi ý cứng "Bình thường"; hiện **không ai gọi** (`AdminService.js:116-169`, `adminAction.js:65`).
7. Demo: quên mật khẩu trả 503 với tài khoản thật, 200 với email không tồn tại → lộ tài khoản tồn tại (`auth_service.py:373-388` + `email_service.py:34-37`).
8. Thư mục lưu file mặc định `backend/app/uploads/` không nằm trong `.gitignore` (chỉ có `backend/uploads/`) và `.dockerignore`; hiện có 3 ảnh test chưa commit.
9. `scripts/ai_audit.py:345, 366-368` (dev) đặt khóa Gemini trong URL và có thể in ra khi lỗi. Mã bệnh nhân nằm trong nội dung chuyển khoản gửi tới máy chủ ảnh QR (`cashierInvoiceHelpers.js:253-263`).

**Contract chéo module**
10. "Bệnh nhân vắng mặt" ở hàng chờ lễ tân gọi `/leave` (Batch 3: bệnh nhân **bỏ về**, vé `bo_kham`, lịch `da_huy`), nhưng FE ghi "Vắng mặt"; cổng bệnh nhân thấy "Đã hủy" và nút "Đặt lại lịch", bộ đếm no-show không tăng (`receptionAction.js:594`, `QueueMainTable.jsx:207`, `queue_call_service.py:66-76, 346-354`). Không đổi backend; chỉ đổi nhãn (câu 9).
11. Bác sĩ khóa bệnh án: FE so `ticket_id` với `lich_kham_id` và còn lấy "vé bất kỳ của cùng bệnh nhân", có thể chặn nhầm "còn chỉ định dở dang" (`ClinicalService.js:796-807`).
12. Hàng chờ bác sĩ coi mọi `tam_hoan` là "Chờ CLS", kể cả lễ tân tạm hoãn (`QueuePanel.jsx:11, 76-87` – **file PR #121**, `ClinicalService.js:380-381`).
13. Trang kết quả CLS của bệnh nhân bỏ `phan_loai` (BAT_THUONG/NGUY_KICH), trong khi trang hồ sơ bệnh án có hiện (`patientResultMapping.js:153-167` vs `patientMedicalMapping.js:19-27`).
14. Thẻ KPI tổng quan lễ tân bỏ `so_tam_hoan`, `so_da_dong_ve` nên tổng các thẻ không bằng số đã check-in (`ReceptionDashboardPage.jsx:76-92`); ngăn chi tiết bệnh nhân hiện trạng thái thô, tỷ lệ no-show luôn "(0%)", ghi "Chẩn đoán" nhưng thực là lý do khám (`PatientDetailDrawer.jsx:62-114, 272-323`); phiếu in check-in thiếu `tam_hoan` (`CheckInReceiptModal.jsx:6-25`); phòng/bác sĩ đọc trường backend không trả (`receptionAction.js:108-129`).
15. Trang Quản lý thu chi: hóa đơn hoàn tiền một phần rơi khỏi tổng doanh thu, hộp hoàn tiền hiện "thực thu X" là số gộp chưa trừ đã hoàn (`AdministrationPage.jsx:53-55, 400-402`, `receptionInvoiceMapping.js:59`). Trang thu ngân không gửi `trang_thai` nên hóa đơn đã hủy/đã hoàn không bao giờ hiện (`useCashierPageLogic.js:169-176`, `cashier_query_service.py:23, 73`).
16. `nam_sinh` khám vãng lai giới hạn cứng `le=2026` (`schemas/queue.py:28`): từ 01/01/2027 trẻ sinh năm 2027 bị 422. So sánh `loai_chan_doan == "chinh"` phân biệt hoa thường trong khi mặc định là `"CHINH"` (`patient_service.py:290`, `models/medical.py:166`).

**Kiểm thử**
17. `fe/package.json:11` gọi hai file test không tồn tại (xem mục 1). Không có test cho TypeSafe.

### 3.4 Dọn dẹp: caller còn lại và độ an toàn

| Mục | Caller còn lại | Gỡ/ẩn an toàn? | Test phải sửa | Dữ liệu/model |
|---|---|---|---|---|
| `routers/billing.py` (`/billing/*`, `/payments/webhook`) | Chỉ đăng ký ở `api_v1.py:18,36-37`; `cashier.py:11` import `require_bank_integration` | Có (chuyển hoặc bỏ `require_bank_integration` cùng mục dưới) | Không test nào gọi URL | Giữ model `production_models` và migration 018 |
| `cashier.py`: `fee-sheet`, `create-invoice`, `generate-vietqr`, `/cashier/payments/webhook` (`:404-490`) | Không FE, test, script nào gọi; FE chỉ dùng `invoice-preview` | Có; bỏ luôn import `production_billing`/`production_cashier_service` (ruff F401 chạy trên `app/routers`) | Không | Như trên |
| `production_cashier_service.py`, `schemas/production_billing.py` | `billing.py`, `cashier.py`; test `test_sprint3_verification.py` (6 test), `test_stage7_e2e_and_concurrency.py:35,40` (test 1, 3, 4, 5) | Có, sau hai mục trên | Xóa/viết lại các test nêu; giữ test 2, 6 của stage7 | `production_models.py` **còn được** clinical, reception, subclinical dùng: giữ nguyên model và bảng |
| `services/billing/sepay_service.py` (+ `schemas/sepay.py`) | Chỉ test: `test_sepay_service.py`, `test_sepay_webhook_security.py:13,32,54`, `test_defense_hardening.py:53,61` | Có | Xóa/chuyển các test đó sang `cashier_webhook_service` | Không |
| Code chết trang thu ngân: `UnbilledEncounterList.jsx`, `handleSelectUnbilledEncounter`, `pendingBillRegistrations`, `buildPreviewVoucher` | Không JSX nào dùng (`CashierManagementPage.jsx:84`) | Có; giữ `getInvoicePreview` | `designLockFoundation.test.mjs:151` | Không |
| `PatientManagementPage.jsx` | Không route, không import | Có | `designLockFoundation.test.mjs:167`, `impeccableGuardrails.test.mjs:49`, `batch2-patient-booking-mvp.test.mjs:140,165` | Không |
| `GET/PUT /admin/staff/roles`, `GET/PUT /admin/staff/staff` | Chỉ `test_admin_staff.py:206-233` | Có | Xóa test đó | Giữ khóa `roles` trong bảng BFF và `vai_tro_quyen` |
| Trang JSON gắn nhãn mô phỏng: Tin tức, Hướng dẫn/Hỏi đáp, Khám đoàn, Gói dịch vụ, Liệu trình | Không menu nào trỏ tới (menu thực tế lấy từ `core/clinic_bootstrap_seed.py` vì đường dẫn `clinicSeed.json` trong `bff_admin_service.py:47-50` không tồn tại); không trang công khai nào đọc dữ liệu này | Có: gỡ route, import, file | `prRegressionGuard.test.mjs:122-124`, `designLockFoundation.test.mjs:162,172-177`, `impeccableGuardrails.test.mjs:46-48`, `a11yGuardrails.test.mjs:22-23` | Giữ collection JSON và bảng `BaiVietTinTuc`, `MauBieuYTe` |
| Trang Mẫu in (`TemplateManagementPage`) | **Có trong menu** (seed nav, `DEFAULT_NAVIGATION_CONFIG`, `StaffSidebar.jsx:140`) | Ẩn được: bỏ mục menu và route (bản in thật dùng mẫu cứng trong code) | Như trên | Giữ bảng `MauBieuYTe` |
| `DownloadAppPage.jsx` | Không route | Có | `designLockFoundation.test.mjs:176` | Không |
| Route bí danh không có menu (`/admin/khambenh`, `kham-chuyen-khoa`, `can-lam-sang`, `pt-tt`, `lich-hen`, `thu-chi`, `setting`, `donthuocquocgia`, `tai-ung-dung`…) | Một số bị test ghim (`prRegressionGuard.test.mjs:125-129,163-166`) | Để nguyên (bí danh vô hại) | — | Không |
| `POST /reception/create-encounter`, `GET /medical/academic-degrees` | Không caller | Có | Không | Không |
| Modal không dùng: `EmergencyHandoverModal` (thunk không gọi API), `TaskActionModal` | Không mở được / không import | Có, nhưng `prRegressionGuard.test.mjs:85` ghim `EmergencyHandoverModal` | Sửa test đó | Không |

### 3.5 Điểm đã ổn

- SMTP OTP: mã sinh bằng `secrets`, lưu HMAC, so `compare_digest`, 5 lần thử, hết hạn 5 phút, có giới hạn tần suất; không log, không trả về, không hiện mã OTP ở đâu; thiếu cấu hình thì 503 và rollback, không báo thành công giả.
- SePay webhook trên hosted: xác thực token bằng `compare_digest`, chống trùng giao dịch hai lớp (kiểm trước/sau khóa dòng + chỉ mục unique có điều kiện), số tiền phải khớp chính xác, log không chứa bí mật.
- VietQR: tài khoản chỉ từ biến môi trường (Batch 7), tài khoản mẫu bị chặn, nội dung chuyển khoản khớp mẫu backend đọc.
- Cloudinary tắt mặc định; file cục bộ tải về phải đăng nhập, đúng phạm vi, `no-store`, chặn `?token=`.
- AI khảo sát triệu chứng của bệnh nhân dùng kết quả backend thật, có kiểm tra cấp cứu phía client gắn nhãn `SAFETY_CHECK`; lỗi mô hình rơi về gợi ý trung thực.
- Cổng đơn thuốc: đơn chưa ký không đồng bộ được (409); bảng chuyển trạng thái FSM chặt; đồng bộ không sửa thuốc hay hash (bất biến Batch 5 giữ nguyên); `sync-all` và `/admin/integration/*` chỉ Admin; bác sĩ chỉ thấy/đồng bộ đơn của mình; bệnh nhân bị 403.
- Contract Golden Path: đặt lịch, hủy/đổi lịch, check-in, thao tác hàng chờ (dùng id vé số), worklist KTV, khóa bệnh án, cổng bệnh nhân (đơn thuốc, kết quả, bệnh án, hóa đơn kể cả hoàn tiền một phần/toàn bộ, đã hủy) khớp trường và trạng thái. E2E 01–10 xanh.

---

## 4. Đề xuất Phase B (tối thiểu, không migration, không xóa dữ liệu)

| Patch | Việc sửa | Test kèm |
|---|---|---|
| 8.1a TypeSafe | Tắt mặc định: chỉ gọi khi có cấu hình rõ ràng trong `config.py` (ví dụ `TYPESAFE_ENDPOINT_URL` không có giá trị mặc định, cộng cờ bật); không gửi thông tin người duyệt; kiểm phản hồi (`score` 0–3, số hợp lệ) và lỗi thì dùng điểm tất định, không bao giờ làm hỏng thao tác duyệt; gọi sau khi nhả khóa dòng nếu làm được rẻ | Không cấu hình → không có HTTP ra ngoài khi duyệt CLS; phản hồi `{"score":"high"}` → duyệt vẫn 200, dùng điểm tất định |
| 8.2 Cổng đơn thuốc + HSSK | Theo câu 2–3: chế độ **Sandbox** có nhãn ở mọi nơi; mã và biên nhận sinh ra mang tiền tố `SANDBOX-`, thông điệp "Mô phỏng – chưa gửi tới Cổng Đơn thuốc Quốc gia"; ping trả và hiện "Sandbox – không kết nối cổng thật"; FE dùng `connected`/`code` thật, hiện `failed_count`; bỏ biên nhận/khóa/mã ĐTQG do FE tự bịa; bản in và cổng bệnh nhân không hiện mã quốc gia cho đơn sandbox; không ghi nhật ký `EXPORT` cho đồng bộ sandbox; bỏ câu "Chứng thư số HSM … đã tích hợp". Dữ liệu ACCEPTED cũ **giữ nguyên**, chỉ hiển thị là mô phỏng. HSSK: ẩn tab và nút theo câu 3 | Sửa các test khóa hành vi giả (mục 1); test mới: đồng bộ → thông điệp/mã có `SANDBOX`, không có dòng EXPORT |
| 8.1b SePay | Theo câu 4: giao dịch không khớp / thừa / thiếu / trùng được lưu vào bảng nhật ký sẵn có để thu ngân và Admin thấy (không migration) | Webhook số tiền lệch → có bản ghi tra cứu được |
| 8.1c VietQR lễ tân | Theo câu 8 | — |
| 8.3 Contract | Sửa P1-6 (trả `meta` phân trang cho `/reception/patients`, FE giới hạn 50/trang). P2 rẻ, không đụng PR #121: 10 (đổi nhãn), 13, 15, 16 | Test phân trang `/reception/patients` có `meta.total_items` |
| 8.4 Cleanup | Gỡ luồng `*_production` (route + service + schema, giữ model/bảng), `sepay_service.py`, code chết trang thu ngân, `PatientManagementPage`, `DownloadAppPage`, `/admin/staff/roles|staff`, `create-encounter`, `academic-degrees`, 2 modal không dùng; ẩn 6 trang JSON theo câu 6; gỡ/đổi các toast giả ở P1-5 theo câu 7. Sửa test guardrail FE tương ứng; bỏ 2 file test không tồn tại khỏi `npm test` | Test cũ đổi ghi tên trong báo cáo; build, lint không tăng cảnh báo |
| 8.5 Smoke | E2E mới `fe/e2e/11-integration-smoke.spec.mjs`: đăng nhập các vai trò, tải ảnh CLS (lưu cục bộ), thu tiền + giả lập webhook SePay có token, gửi đơn cổng ở chế độ Sandbox thấy nhãn Sandbox, cổng bệnh nhân thấy đúng trạng thái | — |

Ngoài phạm vi: kết nối cổng đơn thuốc/HSSK thật (chưa có credentials), xây lại connector, RBAC động, sửa `QueuePanel.jsx` (PR #121).

---

## 5. Cần Project Owner quyết định

1. **TypeSafe khi duyệt CLS: tắt hay giữ?** Hiện gửi kết quả xét nghiệm ra `api.typesafe.ai` mặc định. *Đề xuất*: tắt mặc định, chỉ bật khi có cấu hình và thỏa thuận xử lý dữ liệu; bản demo dùng điểm ưu tiên tất định cục bộ (đã có sẵn và đang là đường dự phòng).
2. **Cổng Đơn thuốc Quốc gia: giữ Sandbox có nhãn hay tắt hẳn nút gửi?** *Đề xuất*: giữ chế độ **Sandbox có nhãn rõ** (mã/biên nhận tiền tố `SANDBOX-`, mọi màn hình ghi "Mô phỏng", không in mã quốc gia lên đơn, không ghi nhật ký EXPORT), để demo vẫn thấy luồng trạng thái mà không tuyên bố đã gửi Bộ Y tế. Đơn đã ACCEPTED trước đó giữ nguyên dữ liệu, chỉ hiển thị là mô phỏng.
3. **HSSK: ẩn hay gắn nhãn?** Backend không gửi gì, FE luôn rỗng. *Đề xuất*: ẩn tab và nút HSSK; giữ API đọc danh sách lượt đã khóa (chỉ Admin/bác sĩ) cho sau này.
4. **Tiền SePay không khớp hóa đơn lưu ở đâu?** *Đề xuất*: ghi vào bảng nhật ký sẵn có (loại riêng, ví dụ `SEPAY_UNMATCHED`, kèm số tiền, nội dung, mã giao dịch) và cho thu ngân/Admin xem qua tab nhật ký; không tự động gắn vào hóa đơn, không migration. Phản hồi SePay giữ thành công để SePay không gửi lại liên tục.
5. **Luồng hóa đơn `*_production` và `sepay_service.py`: gỡ?** *Đề xuất*: gỡ route, service, schema và test riêng của chúng; **giữ** model và bảng (còn dùng ở module khác) và migration.
6. **Sáu trang chạy trên JSON (Tin tức, Hướng dẫn/Hỏi đáp, Mẫu in, Khám đoàn, Gói dịch vụ, Liệu trình): gỡ hay để?** Năm trang đã không có menu, chỉ Mẫu in còn trong menu. *Đề xuất*: gỡ route và file FE của cả sáu (giữ dữ liệu JSON và bảng); demo không cần các trang này.
7. **Toast giả ở màn hình bác sĩ (xin đổi ca, xin nghỉ, gửi máy in, sửa hồ sơ):** *Đề xuất*: nút "xin nghỉ" gọi API đăng ký nghỉ có sẵn (`POST /schedules/leaves`, bác sĩ tự đăng ký cho mình, Admin duyệt – đúng quyết định Batch 7); ẩn "đổi ca", "gửi máy in" và "sửa hồ sơ" vì chưa có API. Các toast admin còn lại sửa để chờ kết quả API.
8. **"VietQR" ở trang Quản lý thu chi lễ tân:** *Đề xuất*: bỏ lựa chọn VietQR ở trang này (chỉ còn tiền mặt), thu chuyển khoản dùng mã QR thật ở trang Thu viện phí; không đổi quyền thu tiền của Lễ tân–Thu ngân.
9. **Nút "Vắng mặt" ở hàng chờ lễ tân (thực chất là bệnh nhân bỏ về):** giữ hành vi backend Batch 3 (vé `bo_kham`, lịch `da_huy`). *Đề xuất*: chỉ đổi nhãn FE thành "Bệnh nhân bỏ về"; vắng mặt thật (no-show) vẫn dùng chức năng no-show của lịch hẹn.

---

## 6. Kết quả Phase B (nhánh `fix/batch8-integration-cleanup`, cắt từ `origin/develop` `e3a4e75`)

PO duyệt nguyên văn mục 4 và cả 9 câu ở mục 5 ("Duyệt theo đề xuất").

**Nghiệm thu:** PO đã nghiệm thu Batch 8 ("Nghiệm thu và merge"). PO được báo và chấp nhận thêm:
- 18 test bị gỡ cùng code của chúng (danh sách ở 6.3);
- các test cổng đơn thuốc quốc gia đổi sang định dạng `SANDBOX-`;
- xóa khoảng 7.900 dòng code và test (lấy lại được từ lịch sử git);
- toàn bộ giới hạn ở mục 6.4.

### 6.1 Quyết định PO đã áp dụng

| # | Quyết định | Cách làm |
|---|---|---|
| 1 | TypeSafe tắt mặc định, chỉ bật khi có cấu hình | Thêm `TYPESAFE_ENDPOINT_URL`, `TYPESAFE_API_KEY` vào `config.py` (mặc định trống); bỏ URL mặc định `api.typesafe.ai` và `os.getenv`. Không cấu hình → không có HTTP ra ngoài, dùng điểm ưu tiên tất định cục bộ. Khi có cấu hình: không gửi khối `duyet` (thông tin người duyệt); phản hồi được kiểm (`score` 0–3, `confidence` 0–1, đúng kiểu), sai thì dùng điểm tất định, không bao giờ làm hỏng thao tác duyệt |
| 2 | Cổng Đơn thuốc Quốc gia giữ Sandbox có nhãn | Biên nhận `SANDBOX-RECEIPT-BYT-<id>-<hex>`, mã đơn `SANDBOX-<14 số>`, `ma_ket_qua_cong="SANDBOX"`, thông điệp "Mô phỏng (Sandbox): đơn được ghi nhận trong hệ thống, chưa gửi tới Cổng Đơn thuốc Quốc gia"; `GatewaySubmissionResult.is_sandbox`, bản ghi đơn có `gateway_mode: "SANDBOX"`. Ping trả `connected: false`, `mode: "SANDBOX"` và câu "Sandbox – không kết nối cổng thật", bỏ phiên bản/giấy phép bịa. **Không** ghi nhật ký `EXPORT` khi đồng bộ. Thông điệp `sync`/`sync-all` ghi Sandbox và số đơn lỗi. FE: dải thông báo Sandbox đầu trang Tuân thủ; mọi nhãn "Đã liên thông / Bộ Y tế xác nhận / 200 OK / Trực tuyến / Đã thông tuyến" đổi thành nhãn Sandbox; bỏ biên nhận `RCPT-BYT-…-OK` và khóa `IDEM-…` do FE tự bịa; bỏ câu "VNPT SmartCA HSM đã tích hợp"; mã quốc gia không còn là liên kết tới donthuocquocgia.vn; bàn khám bác sĩ hiện "Cổng ĐTQG (Sandbox, mô phỏng)" và nút "Ghi nhận Sandbox". **Không in mã quốc gia**: bỏ "Mã ĐT QG" ở bản in đơn (`printMedicalDocuments.js`) và "Mã ĐT quốc gia" ở mẫu in đơn (`PrescriptionPrintAndCopyModal.jsx`); cổng bệnh nhân hiện "Đã ký điện tử" thay cho "Đã liên thông". Đơn ACCEPTED cũ **giữ nguyên dữ liệu**, chỉ hiển thị dưới nhãn Sandbox |
| 3 | Ẩn HSSK | Bỏ tab, thẻ tổng quan, nút "Liên thông HSSK", ô chứng chỉ HSSK ở trang Tuân thủ; FE không gọi `/compliance/hssk-records` nữa. API đọc vẫn giữ |
| 4 | Tiền SePay không khớp ghi vào bảng nhật ký sẵn có | Giao dịch không tìm được hóa đơn, thừa/thiếu tiền, hóa đơn đã thu hoặc đã hủy ghi một dòng `nhat_ky_truy_cap_y_te` (`action=SEPAY_UNMATCHED`, `loai_nhat_ky=SEPAY_KHONG_KHOP`, số tiền, nội dung, mã giao dịch, mã hóa đơn nếu có); cùng mã giao dịch chỉ ghi một lần. Thêm `GET /cashier/sepay-unmatched` (guard thu ngân: Lễ tân–Thu ngân, Admin) để đối soát; Admin cũng thấy ở tab nhật ký (lọc `SEPAY_UNMATCHED`). Phản hồi SePay giữ nguyên (envelope `success: true`). Không migration |
| 5 | Gỡ luồng `*_production` và `sepay_service.py`, giữ model/bảng/migration | Xóa `routers/billing.py` (`/billing/*`, `/payments/webhook`), 4 route ở `cashier.py` (`/encounters/{id}/fee-sheet`, `/encounters/{id}/create-invoice`, `/invoices/{id}/generate-vietqr`, `/payments/webhook`), `services/billing/production_cashier_service.py`, `schemas/production_billing.py`, `services/billing/sepay_service.py`, `schemas/sepay.py`. `models/production_models.py`, các bảng và migration giữ nguyên |
| 6 | Gỡ route + file FE của 6 trang JSON, giữ dữ liệu | Xóa `NewsManagementPage`, `GuideAndQaManagementPage`, `TemplateManagementPage`, `CorporateHealthPage`, `ServicePackagesPage`, `TreatmentCoursePage` cùng route, mục menu Mẫu in (seed menu backend `core/clinic_bootstrap_seed.py`, `DEFAULT_NAVIGATION_CONFIG`, `StaffSidebar`), quyền trang (`portalAccess.js`). Collection JSON và bảng `BaiVietTinTuc`, `MauBieuYTe` giữ nguyên |
| 7 | Toast bác sĩ và admin | "Xin nghỉ" gọi `POST /schedules/leaves` (bác sĩ tự đăng ký cho mình, Admin duyệt), báo lỗi thật nếu API từ chối; ẩn tab "Đổi ca", nút "In chứng chỉ" và "Chỉnh sửa hồ sơ cá nhân" (xóa `DoctorEditProfileModal.jsx`). Admin: khôi phục dữ liệu mẫu, nhập file danh mục, lưu cấu hình ở trang Tuân thủ chỉ báo thành công khi API trả thành công; làm mới hàng chờ lễ tân báo lỗi khi tải hỏng |
| 8 | Bỏ VietQR ở trang Quản lý thu chi lễ tân | Chỉ còn tiền mặt, ghi chú "Thu chuyển khoản dùng mã QR ở trang Thu viện phí". Quyền thu tiền của Lễ tân–Thu ngân không đổi |
| 9 | "Vắng mặt" → "Bệnh nhân bỏ về" | Nhãn hành động, nhãn trạng thái `bo_kham` ("Bỏ về") và thông báo ở hàng chờ lễ tân. Backend Batch 3 giữ nguyên |

### 6.2 Lỗi đã sửa

| Mức | Lỗi | Sửa |
|---|---|---|
| P0-1 | Duyệt CLS gửi dữ liệu y tế ra `api.typesafe.ai` mặc định; phản hồi lỗi làm hỏng thao tác duyệt | Quyết định 1 |
| P0-2 | Cổng giả lập ghi "đã được Bộ Y tế tiếp nhận" vĩnh viễn, mã in lên đơn, nhật ký EXPORT giả | Quyết định 2 |
| P1-1 | Giao diện trình bày cổng/HSSK như kết nối thật | Quyết định 2, 3 |
| P1-2 | Tiền SePay không khớp chỉ nằm trong log | Quyết định 4 |
| P1-3 | Luồng hóa đơn `*_production` (giá cứng 150.000đ) vẫn gọi được trên bản deploy | Quyết định 5 |
| P1-4 | "VietQR" giả ở trang Quản lý thu chi | Quyết định 8 |
| P1-5 | Toast thành công giả còn sót | Quyết định 7 (cùng các trang giả bị gỡ ở quyết định 6) |
| P1-6 | Danh sách bệnh nhân lễ tân không sang trang 2, 100/trang báo lỗi | `/reception/patients` trả `meta` phân trang (`total_items`, `has_next`…) bằng hàm đếm dùng chung bộ lọc tìm kiếm; FE chỉ cho chọn 10/15/20/50 |
| P2-1 | HSSK tab luôn rỗng | Ẩn theo quyết định 3 |
| P2-2 (một phần) | Ô tìm đơn thuốc gửi `search` thay vì `q` | FE gửi `q` |
| P2-10 | Nhãn "Vắng mặt" sai nghĩa | Quyết định 9 |
| P2-17 | `npm test` gọi 2 file không tồn tại | Bỏ khỏi script `fe/package.json` |
| Dọn dẹp (3.4) | Code chết | Xóa `UnbilledEncounterList.jsx`, `handleSelectUnbilledEncounter`, `pendingBillRegistrations`, `buildPreviewVoucher`; `PatientManagementPage.jsx`, `DownloadAppPage.jsx`; `GET/PUT /admin/staff/roles`, `GET/PUT /admin/staff/staff`; `POST /reception/create-encounter` (giữ `reception_service.create_encounter` vì test sprint 2 còn dùng); `GET /medical/academic-degrees` và `medical_service.get_academic_degrees`; `EmergencyHandoverModal.jsx`, `TaskActionModal.jsx` cùng 2 thunk không gọi API |

### 6.3 Bằng chứng kiểm thử

| Hạng mục | Kết quả |
|---|---|
| Backend pytest toàn bộ (DB PostgreSQL mới `clinic_b8full3`, Python 3.11, env như CI) | **942 passed**, 11 skipped, 0 failed (13m17s). Baseline sau Batch 7: 944 passed. **944 + 16 ca test mới − 18 test bị gỡ cùng code của chúng = 942** |
| Test mới `backend/tests/test_batch8_integration.py` (6 hàm, 16 ca) | 16/16 pass. Chạy trên code cũ `e3a4e75` (worktree tạm, đã xóa): **16/16 fail** đúng lý do (gọi `https://api.typesafe.ai/v1/judge` khi chưa cấu hình; `ValueError: 'high'`; biên nhận không có `SANDBOX-`; 0 dòng SePay không khớp; không có `meta`; 11 route chết vẫn có trong OpenAPI) |
| Ruff `check app tests` | All checks passed |
| FE `npm test` | **185/185** (script không còn gọi 2 file không tồn tại) |
| FE `npm run lint` | 0 lỗi, **146** cảnh báo (mốc 167; giảm do xóa file chết) |
| FE `npm run build` | OK |
| E2E 01 → 11 (DB demo `clinic_e2e` vừa xóa, migrate, seed lại; backend chạy với `SEPAY_WEBHOOK_TOKEN` thử nghiệm; `--workers=1`) | **11/11 pass** (3,4 phút) |
| E2E 11 (mới, `fe/e2e/11-integration-sandbox.spec.mjs`) | Bác sĩ ký đơn và đồng bộ → thông điệp có "Sandbox", biên nhận và mã đều `SANDBOX-…`; ping `connected=false`, `mode=SANDBOX`; `/reception/patients` có `meta`; route `create-invoice`, `academic-degrees` → 404/405; webhook SePay nội dung không rõ → lễ tân thấy khoản 123.000đ ở `/cashier/sepay-unmatched`; trang Tuân thủ có dải Sandbox, không còn tab HSSK, mã đơn hiển thị `SANDBOX-…`; nút "Kiểm tra chế độ kết nối" hiện "Sandbox – không kết nối cổng thật", không còn "200 OK"; `/admin/tin-tuc` không còn trang. Không lỗi trang, không HTTP 5xx |

**Test cũ bị gỡ vì code của chúng bị gỡ (18 test):**

| File | Test | Lý do |
|---|---|---|
| `backend/tests/test_sepay_service.py` (xóa file) | `test_sepay_parse_invoice_reference`, `test_sepay_verify_token`, `test_sepay_process_webhook_out_transfer` | `sepay_service.py` bị gỡ (quyết định 5) |
| `backend/tests/test_sprint3_verification.py` (xóa file) | 6 test của luồng `production_cashier_service` (bảng kê, tạo hóa đơn, VietQR EMVCo/CRC, webhook ngân hàng) | Luồng `*_production` bị gỡ |
| `backend/tests/test_sepay_webhook_security.py` | `test_hosted_missing_sepay_webhook_token_fails_closed`, `test_hosted_wrong_or_missing_sepay_header_rejected`, `test_hosted_valid_sepay_headers_accepted` | Kiểm `SepayService`; webhook thật vẫn được kiểm bởi `test_http_sepay_webhook_endpoint_enforces_hosted_token` (giữ) |
| `backend/tests/test_defense_hardening.py` | `test_sepay_parse_rejects_bare_numbers_and_keeps_payment_keywords` | Kiểm `SepayService` |
| `backend/tests/test_stage7_e2e_and_concurrency.py` | `test_stage7_e2e_lifecycle_outpatient_clinic`, `test_stage7_concurrency_invoice_payment_atomic_guard`, `test_stage7_webhook_idempotency_and_replay_protection`, `test_stage7_webhook_security_tamper_signature_and_amount_mismatch` | Dùng `production_cashier_service`; giữ 2 test còn lại (bất biến EMR, chặn dị ứng) |
| `backend/tests/test_admin_staff.py` | `test_admin_staff_roles_matrix_and_staff_list` | Route `/admin/staff/roles|staff` bị gỡ |

**Test cũ phải sửa vì quyết định PO:**

| Test | Thay đổi |
|---|---|
| `test_defense_hardening.py::test_sepay_webhook_rejects_underpayment_and_bare_number_collision` | Nửa kiểm thiếu tiền chuyển từ `SepayService` sang webhook thật `/api/v1/webhook/sepay` (vẫn kiểm "chưa đủ") |
| `test_p2_prescription_gateway_and_compliance.py::test_p2_doctor_sign_and_sync_generates_14_digit_code_and_idempotent_receipt` | Mã `SANDBOX-` + 14 số, biên nhận `SANDBOX-RECEIPT-BYT-`, ping `connected=false`, `mode=SANDBOX` |
| `test_compliance_prescription_fsm.py::test_real_world_scenario_gateway_timeout_and_idempotent_recovery` | Biên nhận `SANDBOX-RECEIPT-BYT-` |
| `test_challenger_m2_gateway_adversarial.py::test_challenger_inv4_validate_receipt_adversarial_oracle` | Biên nhận hợp lệ có tiền tố `SANDBOX-` |
| `fe/tests/prRegressionGuard.test.mjs` | Test route "guide and QA" đổi thành kiểm App.jsx **không** còn 6 trang mô phỏng; `CheckInPage` **không** còn `EmergencyHandoverModal` |
| `fe/tests/batch2-patient-booking-mvp.test.mjs` | Bỏ đọc `PatientManagementPage.jsx` (đã xóa) |
| `fe/tests/designLockFoundation.test.mjs`, `impeccableGuardrails.test.mjs`, `a11yGuardrails.test.mjs` | Bỏ các file đã xóa khỏi danh sách quét |

**PO cần biết (ngoài nguyên văn đề xuất):**
- Thêm route đọc `GET /cashier/sepay-unmatched` để thu ngân thấy khoản cần đối soát (ngoài tab nhật ký của Admin). Dòng nhật ký SePay dùng `user_id = 0`, vai trò `sepay` (không gắn tài khoản người).
- Bản in đơn thuốc và mẫu in trong modal đơn thuốc **không còn dòng mã đơn quốc gia** (kể cả với đơn cũ có mã).
- Cổng bệnh nhân hiện đơn ACCEPTED/SUBMITTED là "Đã ký điện tử".
- Nút "Khôi phục dữ liệu mẫu" (chỉ dev) không còn tạo hóa đơn `*_production`; không ảnh hưởng bản deploy.
- Trước khi deploy: muốn bật TypeSafe phải đặt `TYPESAFE_ENDPOINT_URL` (và khóa) có chủ ý; mặc định tắt.

### 6.4 Giới hạn chấp nhận (P2)

- Khóa idempotency của cổng vẫn nằm trong bộ nhớ, kiểm trước trạng thái (P2-2); `COMPLETED→ISSUED` ghi thẳng; `sync-all` không khóa dòng; đơn `UNKNOWN_RESULT`/`ISSUED` vẫn hiện "Chờ ký". Chỉ có ý nghĩa khi nối cổng thật.
- Webhook SePay mở khi không hosted + `DEBUG` + không token (dev); không kiểm `accountNumber`; nội dung `CLINIC HD <số>` hiểu là id hóa đơn (P2-3).
- Cloudinary (khi bật) URL công khai, xóa không xóa bản trên Cloudinary (P2-4).
- AI: endpoint khảo sát ẩn danh không giới hạn tần suất; nhãn luật từ khóa bị FE bỏ; lệch phiên bản numpy/pandas (P2-5). `AdminService.suggestSpecialtyByAI` vẫn là code chết (P2-6).
- Demo: quên mật khẩu lộ tài khoản tồn tại (P2-7). `backend/app/uploads/` chưa vào `.gitignore` (P2-8).
- Contract P2-11 → P2-16 (khóa bệnh án so nhầm id vé; `tam_hoan` trên `QueuePanel.jsx` – file PR #121; kết quả CLS bệnh nhân thiếu cờ bất thường; KPI lễ tân; trang thu chi với hoàn tiền một phần; `nam_sinh le=2026`) chưa làm. Lưu ý: giới hạn `nam_sinh ≤ 2026` sẽ chặn khám vãng lai trẻ sinh năm 2027 từ 01/01/2027.
- Bảng `LichSuDongBoDonThuoc` vẫn không được ghi; `PatientDetailDrawer`, phiếu in check-in thiếu `tam_hoan` vẫn như cũ.
