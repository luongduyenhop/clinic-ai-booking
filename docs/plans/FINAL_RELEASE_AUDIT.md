# BATCH 9 – FINAL QA + DEMO · Release Readiness Audit (Patch 9.0)

- Nhánh kiểm tra: `develop` @ `5c3ef5f` (đã gồm Batch 4–8, PR #123–#127). Worktree sạch, chỉ có `backend/app/uploads/` chưa theo dõi (ảnh thử nghiệm CLS, xem P1-7).
- Phạm vi: 9.0 kiểm tra sẵn sàng phát hành (là chính); 9.1–9.6 đánh giá điều kiện sẵn có và việc còn thiếu để demo.
- Cách làm: đọc code, cấu hình CI/deploy, seed, tài liệu (chỉ đọc), chia 3 nhánh đọc song song rồi tự kiểm chứng các điểm P0/P1 trên code. Chạy thử migration trên DB riêng `clinic_b9`. **Không in giá trị bí mật nào trong báo cáo này.** Không sửa code, không đề xuất deploy production.
- Nhắc lại: **Lễ tân và Thu ngân là một nhóm nghiệp vụ** (Batch 7: `thu_ngan` có quyền tiếp đón, `le_tan` có quyền thu ngân), nên "6 vai trò" của kế hoạch là 5 nhóm nghiệp vụ. Không đề xuất làm ngược hành vi đã chốt Batch 4–8. Không đụng file PR #121.

---

## 1. Baseline

Số liệu sau Batch 8 (đo ở Phase B Batch 8 trên mã nguồn đã merge thành `5c3ef5f`), dùng lại, không chạy lại:

| Hạng mục | Kết quả |
|---|---|
| Backend pytest toàn bộ (DB PostgreSQL mới, Python 3.11) | 942 passed, 11 skipped, 0 failed |
| Ruff | pass |
| FE `npm test` | 185/185 |
| FE `npm run lint` | 0 lỗi, 146 cảnh báo |
| FE `npm run build` | pass |
| E2E 01–11 (DB demo vừa reset) | 11/11 |
| CI + deploy VPS của `5c3ef5f` | xanh |

Kiểm thêm trong Phase A này (DB `clinic_b9`):

| Kiểm tra | Kết quả |
|---|---|
| `alembic heads` | Một head: `020_unique_gateway_tx_ref_index` (20 migration) |
| `scripts.run_migrations` trên DB rỗng, `ENVIRONMENT` ≠ demo | Từ chối: "Empty-database initialization is available only in demo mode" (đúng thiết kế) |
| `alembic upgrade head` từ DB rỗng | **Lỗi** ở chuỗi đầu (`relation "chi_dinh" does not exist`): chuỗi migration không dựng được DB từ số 0. DB demo được dựng bằng `create_all` + `stamp head` + dấu `clinic-ai-dedicated-demo` (`run_migrations.py:39-56`); DB đã có thì `upgrade head`. Test `test_alembic_migrations.py::test_alembic_migration_chain_integrity` chỉ kiểm chuỗi file, không chạy thử (P2-1) |

---

## 2. Hiện trạng phát hành

### 2.1 Nhánh, mã nguồn, CI/CD

| Mục | Hiện trạng | Bằng chứng |
|---|---|---|
| Nhánh / commit | `develop` @ `5c3ef5f`, không có thay đổi chưa commit (trừ `backend/app/uploads/`) | `git status` |
| CI | Một workflow `.github/workflows/ci.yml`: backend `ruff` + `pytest` trên PostgreSQL 15 thật; FE `oxlint`, `node --test`, `vite build`. **Không chạy E2E**, không build image backend | `ci.yml:23-122` |
| Deploy | Push vào `develop` → job `deploy-demo-vps`: đóng gói bằng `git archive`, scp, chạy `deploy/vps-deploy.sh` qua SSH | `ci.yml:124-250` |
| Thứ tự deploy | Dừng frontend + backend cũ → `compose up -d --build --wait` → restart frontend → vòng kiểm `/healthz` | `vps-deploy.sh:124-149` |
| Migration + seed | Service `bootstrap` chạy `run_migrations && seed_demo` ở **mọi** deploy và mọi `compose up`; backend chờ `service_completed_successfully` | `docker-compose.vps.yml:55-69` |
| Health check | `/health` kiểm DB, revision = head, dấu demo; 503 nếu sai. nginx `/healthz` → `/health` | `app/main.py:37-46,160-173`, `fe/nginx.conf:28-31` |
| Sao lưu / rollback | **Không có** sao lưu DB hay volume ảnh; `.deploy-backup/` chỉ chép file compose/nginx; image tag dùng lại, image cũ bị prune | `vps-deploy.sh:42-47,152-154` |
| Biến môi trường deploy | Secret GitHub ghi vào `deploy.env` (`umask 077`), trên VPS `chmod 600`. Khóa lõi (`SECRET_KEY`, `DEMO_PASSWORD`, `POSTGRES_PASSWORD`, `PAYMENT_WEBHOOK_SECRET`) **chỉ được thêm khi thiếu** – đổi trên GitHub không có tác dụng | `ci.yml:204-229`, `vps-deploy.sh:90-108` |
| Chế độ môi trường VPS | `ENVIRONMENT=demo`, `DEBUG=false`, `ENABLE_DEMO_SEED=true`, `ENABLE_OUTBOUND_NOTIFICATIONS=false`; FE build với `VITE_DEMO_MODE` lấy từ biến repo, mặc định `false` | `docker-compose.vps.yml`, `ci.yml:109` |

### 2.2 Bảng Real / Sandbox / Mock / Disabled (cuối cùng)

| Tính năng / tích hợp | Trạng thái | Ghi chú |
|---|---|---|
| Đặt lịch, tiếp đón, hàng chờ, khám, CLS, bệnh án, đơn thuốc, hóa đơn, cổng bệnh nhân, quản trị | **REAL** (DB thật) | Batch 1–7 |
| AI khảo sát triệu chứng (bệnh nhân) | **REAL** – mô hình sklearn cục bộ | Lỗi mô hình → gợi ý trung thực |
| TypeSafe (chấm ưu tiên khi duyệt CLS) | **DISABLED** mặc định | Chỉ bật khi đặt `TYPESAFE_ENDPOINT_URL` (Batch 8) |
| SMTP Email OTP | **REAL** khi cấu hình; **DISABLED** trên demo | Demo tắt đăng ký công khai, dùng tài khoản đã seed |
| SePay | **REAL** – webhook vào (nếu đặt `SEPAY_WEBHOOK_TOKEN`); giao dịch không khớp được lưu để đối soát | Không gọi API SePay ra ngoài |
| VietQR | **REAL** – ảnh QR `img.vietqr.io` dựng ở FE, tài khoản từ `SEPAY_*` | Chưa cấu hình thì chặn QR, mời tiền mặt |
| Cloudinary | **DISABLED** mặc định (lưu ảnh vào volume `cls_uploads`) | REAL nếu đặt `CLOUDINARY_*` |
| Cổng Đơn thuốc Quốc gia | **SANDBOX** có nhãn (`SANDBOX-…`) | Batch 8 |
| HSSK | **DISABLED** trên giao diện | API đọc còn |
| Chữ ký đơn thuốc | **Chữ ký điện tử nội bộ** (không PKI/HSM) | Batch 5 giữ chữ "ký số" cho demo; đơn seed có chữ ký giả `SHA256:SEED:RX:<id>` |
| Ma trận phân quyền `vai_tro_quyen` | **Tham khảo** (chỉ đọc) | Batch 7 |
| Kho JSON BFF | Chỉ cho các màn hình còn lại (danh mục chung, cấu hình hiển thị) | 6 trang mô phỏng đã gỡ ở Batch 8 |

### 2.3 Tài khoản và dữ liệu demo (seed)

| Vai trò | Tài khoản seed | Ghi chú |
|---|---|---|
| ADMIN | `admin.demo@clinic-ai.test` | |
| Lễ tân–Thu ngân | `letan.demo@clinic-ai.test`, `thungan.demo@clinic-ai.test` | Hai tài khoản, cùng quyền tiếp đón + thu ngân |
| DOCTOR | `doctor.demo@` (P101 Nội) + 5 bác sĩ (`hoang`, `phuong`, `minh`, `dung`, `thao`.doctor@clinic-ai.test) | |
| TECHNICIAN | `ktv.demo@clinic-ai.test` | |
| PATIENT | `patient01@clinic-ai.test` (BN-DEMO-0001) | Tài khoản bệnh nhân **duy nhất** đăng nhập được; chưa có lịch sử khám |

Mật khẩu mọi tài khoản = biến `DEMO_PASSWORD` của máy chủ (`seed_demo.py:64-67,168`).

Dữ liệu: 5 khoa / 18 phòng, 52 dịch vụ, 62 thuốc, 71 ICD; ca làm việc từ hôm seed −7 đến +14 ngày; 21 lượt khám tuần trước (đã khóa, CLS đã duyệt, đơn đã ký, hóa đơn đã thu); 5 ca "hôm nay" (`LK-TODAY-001..005`, `KCB-TODAY-001`, `KCB-TODAY-LAB`, `KCB-TODAY-CASHIER`, `HD-TODAY-SEPAY-001` chờ thu). Chạy lại seed **không sinh trùng** (có test `test_seed_one_week_idempotent.py`) nhưng **đặt lại** các ca hôm nay (xem P1-1).

---

## 3. Kết quả audit

### 3.1 P0 — lộ thông tin nhạy cảm

| # | Lỗi | Bằng chứng | Tái hiện / xác nhận |
|---|---|---|---|
| P0-1 | **Thông tin đăng nhập của bản demo đang chạy nằm công khai trong repo.** `TAI_KHOAN_DANG_NHAP.md` (đã commit) ghi địa chỉ truy cập HTTPS, IP máy chủ và **một mật khẩu chung cho mọi tài khoản, kể cả `admin.demo`**. Cùng giá trị này là giá trị dự phòng cứng trong `backend/scripts/seed_one_week_realistic.py:1101`, `backend/scripts/run_live_demo_walkthrough.py:19`, `fe/e2e/07-doctor-ktv-roundtrip.spec.mjs:3`, `fe/e2e/08-emr-prescription-lifecycle.spec.mjs:3` và nhiều test. Repo đọc được qua GitHub API không cần đăng nhập (công khai). Script môi trường E2E và tài liệu bàn giao đều lấy `DEMO_PASSWORD` từ chính giá trị này, nên rất có thể máy chủ demo đang dùng nó. Nếu đúng: bất kỳ ai đọc repo đều đăng nhập được Admin trên bản demo (sửa danh mục, giá, khóa tài khoản, xem nhật ký) | `TAI_KHOAN_DANG_NHAP.md:3-6, 14-77`; các file nêu bên trái | Cần chủ VPS xác nhận `DEMO_PASSWORD` trong `.env.demo` có trùng giá trị trong tài liệu không (không đăng nhập thử trên máy chủ thật). Lưu ý: đổi secret trên GitHub **không** đổi được giá trị trên VPS (`vps-deploy.sh:90-100`) |

Không thấy khóa API thật, private key, JWT hay chuỗi kết nối có mật khẩu thật trong repo. `authSeed` trong `clinicSeed.json`/`clinic_bootstrap_seed.py` là tài khoản dev không được seed trên demo, và bản hosted đã gỡ `authSeed` khỏi bootstrap (P2-6).

### 3.2 P1 — ảnh hưởng trực tiếp tới demo hoặc nghiệm thu

| # | Lỗi | Bằng chứng |
|---|---|---|
| P1-1 | **Mỗi lần deploy (push vào `develop`) hoặc `compose up`, seed đặt lại các ca demo "hôm nay"**: mở khóa `KCB-TODAY-001` nếu bác sĩ đã khóa (`is_locked=False`, xóa thời điểm khóa), xóa giao dịch và phiếu thu của `HD-TODAY-SEPAY-001` rồi đưa về "chờ thu", xóa chỉ định CLS thêm trên `KCB-TODAY-LAB`. Chỉ đụng các mã demo cố định trên DB có dấu demo (dữ liệu người dùng tạo qua luồng thường không bị xóa), và không chụp sao lưu trước. Một lần merge vào `develop` trong buổi nghiệm thu sẽ xóa những gì vừa trình diễn | `seed_one_week_realistic.py:456-461, 538-558, 1011-1020`; `docker-compose.vps.yml:66` |
| P1-2 | **Không có sao lưu và rollback.** Không có `pg_dump` hay sao lưu volume `cls_uploads`; deploy dừng site trước khi build/migrate; mã được giải nén đè (file đã xóa khỏi repo vẫn còn trên VPS); image tag dùng lại và bị prune. Build, migration hoặc seed lỗi = site ngừng, phải sửa tay | `vps-deploy.sh:42-50, 124-127, 152-154`; `docs/DEPLOY_DEMO_VPS.md:92` (chỉ khuyên làm tay) |
| P1-3 | **Dữ liệu demo hết hạn theo thời gian.** Ca làm việc chỉ tạo tới seed + 14 ngày; ca "hôm nay" chỉ dời sang ngày mới khi seed chạy lại; không có lịch hẹn tương lai. Nếu stack chạy liên tục qua ngày mà không deploy, ngày demo có thể không còn ca trực, không slot đặt lịch, không ca "hôm nay". **`nam_sinh ≤ 2026`** ở khám vãng lai, tạo và sửa bệnh nhân tại quầy (`schemas/queue.py:28`, `schemas/reception.py:10,23`): từ 01/01/2027 trẻ sinh năm 2027 bị 422 trong khi FE cho phép đến năm hiện tại (`useCheckInPageLogic.js:546`) – xếp P1 vì demo có thể diễn ra sau Tết | `seed_demo.py:84`, `seed_one_week_realistic.py:208` |
| P1-4 | **Chưa có E2E chạy liền mạch Golden Path 6 vai trò bằng giao diện.** Bước 1 (bệnh nhân đặt lịch) và bước 3 (lễ tân điều phối hàng chờ) chưa spec nào làm; bước 2 chỉ có walk-in qua API; bước 8 chưa có luồng tài khoản thu ngân thu tiền trên giao diện (spec 09 dùng tài khoản lễ tân – hợp lệ theo quyết định Batch 6–7, nhưng chưa có thanh toán QR/SePay khớp hóa đơn); bước 9 cổng bệnh nhân chỉ kiểm hóa đơn, chưa kiểm bệnh án, đơn thuốc, kết quả CLS; bước 10 chưa kiểm thao tác lâm sàng hiện trong nhật ký. Specs 07/08 dùng vé seed bất kỳ, không cùng một bệnh nhân. E2E không chạy trong CI. Spec 09/11 không chạy lại được trong cùng một ca (hạn mức vãng lai 2 tính cả vé đã xong; spec 11 để lại vé đang mở) | `fe/e2e/01..11`, `queue_checkin_service.py:494-503`, `ci.yml` |
| P1-5 | **Dữ liệu seed thiếu cho kịch bản Golden Path.** `patient01` (bệnh nhân duy nhất đăng nhập được) không có lịch hẹn hay lượt khám nào, nên cổng bệnh nhân trống trừ khi tạo trong buổi demo; không có lịch hẹn "đã đặt, chưa check-in" hôm nay cho lễ tân; ca CLS hôm nay thuộc `hoang.doctor` chứ không phải `doctor.demo`; seed ghi trạng thái CLS `cho_thuc_hien`/`cho_duyet`/`hoan_thanh` khác enum ứng dụng (`CHO_THUC_HIEN`, `da_chi_dinh`, `dang_thuc_hien`, `da_co_ket_qua`), nên danh sách "CLS chưa lập hóa đơn" của thu ngân và bộ lọc mặc định của KTV không nhận các ca này. Nghi vấn (cần diễn tập để xác nhận): `LK-TODAY-003` có sẵn `KCB-TODAY-LAB` trong khi vé ở "chờ khám", có thể gây 409 "đã tạo lượt khám" khi bác sĩ bắt đầu khám | `seed_one_week_realistic.py:118-133, 425-451, 875-984`; `cashier_service.py:75`; `subclinical_service.py:140`; `clinical_encounter_service.py:458-461` |
| P1-6 | **Tài liệu demo lỗi thời hoặc sai, và thiếu tài liệu bắt buộc của 9.5/9.6.** `TAI_KHOAN_DANG_NHAP.md` liệt kê 32 tài khoản bệnh nhân không tồn tại, nói `patient01` có lịch sử 7 ngày, nói ảnh KTV lên Cloudinary; `docs/DEPLOY_DEMO_VPS.md:56-61` dùng `LK-DEMO-TIEP-DON`, `HD-DEMO-CLS` (seed đã xóa) và nói VietQR/ký/cổng đều tắt; `docs/CAM_NANG_TRINH_BAY_VA_PHAN_BIEN_HOI_DONG.md` mô tả ký USB PKI, tồn kho FEFO, HSSK, cổng thật, trang Liệu trình/Khám đoàn (đã gỡ); `docs/HUONG_DAN_DOC_CODE.md:82` mô tả luồng `production_cashier_service` đã gỡ; `backend/README.md:175-193` hướng dẫn `scripts.seed_data` với tài khoản không còn được tạo. **Chưa có**: kịch bản demo theo vai trò, hướng dẫn khởi động lại/làm mới dữ liệu, sao lưu/rollback, danh sách tính năng thật – mô phỏng – giới hạn hợp nhất, tóm tắt bằng chứng test | các file nêu bên trái |
| P1-7 | **Thư mục ảnh CLS mặc định `backend/app/uploads/` không bị git/docker bỏ qua.** `.gitignore:81` chỉ có `backend/uploads/`; `backend/.dockerignore:37` `uploads/` chỉ khớp gốc context. Hiện có ảnh thử nghiệm chưa commit; `git add -A` hoặc build image cục bộ sẽ đưa ảnh y tế vào repo/image. (CI/VPS an toàn vì dùng `git archive`) | `.gitignore:81`, `backend/.dockerignore:37` |
| P1-8 | **`VITE_DEMO_MODE` của bản build VPS mặc định `false`** nếu biến repo chưa đặt, trong khi compose cục bộ build với `true`. Ở chế độ không-demo, FE hiện trang đăng ký (backend demo từ chối) và một số dịch vụ lâm sàng dùng danh sách dự phòng cứng khi API lỗi (`ClinicalService.js:10, 945-956`). Cần xác nhận giá trị biến repo | `ci.yml:109`, `docker-compose.yml:85` |

### 3.3 P2 — đề xuất chấp nhận giới hạn hoặc làm nếu rẻ

**Hạ tầng / bảo mật**
1. Chuỗi alembic không dựng được DB từ rỗng; test migration chỉ kiểm tĩnh (mục 1). Không ảnh hưởng demo (dựng bằng `create_all` + stamp).
2. `app/core/database.py:12-24`: không kết nối được Postgres thì lặng lẽ dùng SQLite `clinic_local.db` ở **mọi** môi trường; demo được chặn nhờ kiểm dấu demo, môi trường `production`/`staging` thì không.
3. uvicorn chạy không `--proxy-headers` (`backend/Dockerfile:59`): giới hạn tần suất đăng nhập 60/phút tính chung cho mọi người dùng sau nginx; IP trong nhật ký PHI luôn là container nginx.
4. Đổi secret lõi trên GitHub không tới được VPS (`vps-deploy.sh:90-100`); `PAYMENT_WEBHOOK_SECRET` bắt buộc trên hosted nhưng không còn được dùng (`config.py:117,165-173`); `force_deploy` cho deploy khi backend test fail; SSH tin host lần đầu và có IP dự phòng cứng (`ci.yml:9-13,169-195`); `deploy.env` còn lại trên VPS khi deploy lỗi; `docker-compose.vps.yml` thiếu guard `:?` cho secret; nginx không có CSP/HSTS; upstream nginx phân giải một lần (502 tới khi restart frontend).
5. `backend/docker-compose.yml` (dev) mở Postgres ra `0.0.0.0:5432` với mật khẩu và JWT secret cứng, `DEBUG=True`.
6. Mật khẩu dev trong `clinicSeed.json:15-18` (đóng gói FE nhưng không xuất hiện trong bản build hiện tại), `clinic_bootstrap_seed.py:1`, các script seed dev không có guard môi trường (`seed_5_departments.py:299`, `seed_reception_full.py:277`, `seed_emergency_e2e_data.py:49` – script này còn import hàm không tồn tại).
7. `.env.example` (backend/FE/demo) lệch thực tế: thiếu nhiều biến đang dùng, có biến chết (`AI_SERVICE_URL`, `VITE_SIGNALR_HUB_URL`), `AI_CONFIDENCE_THRESHOLD` 0,40 vs 0,60 trong code; `INITIAL_ADMIN_*` là cấu hình chết.

**Seed / dữ liệu**
8. Seed chạy trong hai transaction (có thể seed dở dang); không khôi phục tài khoản/bác sĩ/phòng/dịch vụ bị khóa hoặc tắt trong buổi demo; CCHN của `doctor.demo` hết hạn sau 365 ngày kể từ lần seed đầu và không được làm mới; giờ lượt khám tuần trước lưu theo UTC; ca bệnh/bác sĩ chưa khớp chuyên khoa (`LK-TODAY-004`, `005`); biên bản đính chính seed không tạo lại sau khi đã duyệt; `_cleanup_duplicate_seed_invoices` đổi hàng loạt trạng thái cũ.
9. Mã bệnh nhân dự phòng cứng "BN-2026-…" trên bản in đơn/bệnh án khi thiếu mã (`printMedicalDocuments.js:66,75,212,221`, `PrescriptionPrintAndCopyModal.jsx:233`, `DoctorDashboardPage.jsx:119`; `PatientBanner.jsx:80` là file PR #121).

**Kiểm thử**
10. Test chập chờn `test_reception_checkin.py::test_walkin_supports_thermal_print_and_onscreen_display_with_code` (~0,3%, đuôi hex toàn chữ cái làm tiền tố thành "TA").
11. Test nhạy giờ: `test_batch3_reception_mvp.py:437` (00:00–01:00), `test_compliance_audit_trail.py:169` (ngày UTC vs ngày phòng khám 00:00–07:00), ~9 test đặt lịch `now + phút/giờ` có thể vắt qua nửa đêm; test dùng mốc 2030 (`test_admin_audit.py:86`, `test_challenger_wp01_wp05.py:301`, `test_incident_and_dashboard.py`).
12. Khoảng trống regression (9.4): chưa test bắt đầu khám hai lần cùng `lich_kham_id`; chưa test bệnh nhân lấy đơn thuốc/hóa đơn người khác theo id; chưa test PUT workspace trên hồ sơ đã khóa; thanh toán đồng thời chỉ có test phụ thuộc biến môi trường mà CI bỏ qua (`BATCH1_POSTGRES_TEST_URL` chưa đặt dù CI có Postgres); chưa test PHI không xuất hiện trong log; chưa test bác sĩ B đọc hồ sơ bác sĩ A.
13. Spec 01–06 mặc định dùng tài khoản cũ `@clinic.com` (chỉ chạy được nhờ biến `E2E_*`); mật khẩu mặc định khác nhau giữa các spec.

**Lệch contract còn lại từ Batch 8 (§6.4)**: so nhầm id vé khi khóa bệnh án; `tam_hoan` hiển thị "Chờ CLS" ở `QueuePanel.jsx` (file PR #121); kết quả CLS phía bệnh nhân thiếu cờ bất thường; KPI lễ tân thiếu tạm hoãn/đóng vé; trang thu chi với hoàn tiền một phần; khóa idempotency cổng trong bộ nhớ.

**Quy trình**: `Plan_fix_bug.md` chưa từng được commit (bàn giao yêu cầu commit); `BATCH_4_DOCTOR_KTV_AUDIT.md:10` đang trỏ tới file không có trong repo.

### 3.4 Điểm đã ổn

- CI chạy pytest trên PostgreSQL thật (conftest không cho rơi về SQLite khi `CI`), ruff, lint, test và build FE đều chặn deploy; deploy tuần tự.
- Secret deploy đi qua GitHub Secrets → file `umask 077`/`chmod 600`; script không tự sinh mật khẩu DB khi volume đã có; không thấy khóa API/private key/JWT thật trong repo.
- Migration có advisory lock, kiểm revision = head, dấu DB demo; migration 020 từ chối thay vì xóa dữ liệu trùng. `/health` kiểm DB + revision + dấu demo; nginx `/healthz` và vòng kiểm sau deploy có in chẩn đoán khi lỗi.
- Container chạy non-root, `no-new-privileges`, mạng DB nội bộ, chỉ mở `127.0.0.1:3000`; giới hạn RAM, log xoay vòng, `restart: unless-stopped`.
- Hosted chặn `DEBUG`, secret mặc định/placeholder; demo tắt đăng ký công khai, tắt gửi email, chặn `/reset-demo`; webhook SePay đóng khi chưa có token; bootstrap hosted gỡ `authSeed`; nginx chặn `/docs`, OpenAPI.
- Seed idempotent (không sinh trùng) và có test; seed chỉ chạy trên DB có dấu demo với advisory lock.
- Regression đã phủ tốt: chống trùng lịch (kể cả đồng thời), chống trùng vé, IDOR phía bệnh nhân, hồ sơ đã khóa bất biến, chống thanh toán trùng tuần tự và webhook trùng; mỗi Batch 1–8 có file test riêng (84 hàm, ~100 ca).
- Real/Sandbox đã tách rõ ở Batch 8 (nhãn `SANDBOX-`, TypeSafe tắt, HSSK ẩn).

---

## 4. Đề xuất Phase B (tối thiểu, không migration, không deploy production)

| Patch | Việc làm | Kiểm chứng |
|---|---|---|
| 9.0a Bảo mật thông tin demo | Theo câu 1: bỏ mật khẩu và IP khỏi `TAI_KHOAN_DANG_NHAP.md` (ghi "mật khẩu = `DEMO_PASSWORD` trên máy chủ, liên hệ quản trị"); bỏ giá trị dự phòng cứng trong `seed_one_week_realistic.py`, `run_live_demo_walkthrough.py`, spec 07/08 (bắt buộc lấy từ biến môi trường). Việc của chủ VPS (ngoài code): đổi `DEMO_PASSWORD` trong `.env.demo` rồi chạy lại bootstrap | `grep` không còn giá trị cũ trong repo; đăng nhập E2E bằng biến môi trường |
| 9.0b Sửa lỗi nhỏ ảnh hưởng demo | `nam_sinh` giới hạn theo năm hiện tại (3 schema); thêm `backend/app/uploads/` vào `.gitignore` và `backend/.dockerignore`; sửa test chập chờn (đuôi số); commit `Plan_fix_bug.md` vào `docs/plans/` | Test `nam_sinh = năm hiện tại` → 201; `git check-ignore backend/app/uploads/x` |
| 9.1 Môi trường demo | Thêm `deploy/backup-demo.sh` (pg_dump + nén volume `cls_uploads`) và `deploy/restore-demo.sh`, chạy tay, theo câu 3; tài liệu khởi động lại (`restart backend frontend`, chạy lại bootstrap = làm mới ca hôm nay, `down -v` = xóa sạch); quy ước **đóng băng merge vào `develop`** trong khung giờ nghiệm thu (theo câu 2); xác nhận `VITE_DEMO_MODE=true` (câu 6) | Chạy thử backup/restore trên DB `clinic_e2e` cục bộ |
| 9.2 Seed demo | Ca làm việc ít nhất 30 ngày tới cho mọi bác sĩ demo; làm mới hạn CCHN `doctor.demo` mỗi lần seed; thêm cho `patient01` một lịch hẹn hôm nay "đã đặt, chưa check-in" với `doctor.demo` (để chạy Golden Path liền mạch) và một lượt khám cũ đã khóa (để cổng bệnh nhân có dữ liệu); đổi trạng thái CLS seed sang đúng enum ứng dụng; xác nhận và sửa nghi vấn 409 của `LK-TODAY-003`. Giữ hành vi làm mới ca hôm nay theo câu 2 | Test seed hiện có + test mới cho các điểm trên; chạy seed hai lần không trùng |
| 9.3 E2E 6 vai trò | Spec mới `fe/e2e/12-golden-path-6-roles.spec.mjs` chạy **một bệnh nhân** (`patient01`) qua 10 bước bằng giao diện: đặt lịch → lễ tân check-in → điều phối hàng chờ (gọi vào khám) → bác sĩ khám + chỉ định CLS → KTV trả kết quả + duyệt → bác sĩ kê đơn, ký, khóa → thu ngân (`thungan.demo`) thu tiền → bệnh nhân xem bệnh án, đơn thuốc, kết quả, hóa đơn → Admin xem Dashboard + nhật ký. Sửa spec 09/11 chạy lại được (spec 11 khóa lượt khám của mình); đổi mặc định tài khoản spec 01–06 sang tài khoản demo | E2E 01→12 hai lượt liên tiếp trên DB demo vừa reset |
| 9.4 Regression | Thêm test: bắt đầu khám hai lần cùng lịch → 409; bệnh nhân lấy đơn thuốc/hóa đơn người khác theo id → 403/404; PUT workspace hồ sơ đã khóa → 409; đặt `BATCH1_POSTGRES_TEST_URL` trong CI để chạy test đồng thời Postgres (theo câu 7) | pytest toàn bộ trên DB mới, FE test/lint/build, E2E 01→12 |
| 9.5 / 9.6 Tài liệu | Viết `docs/demo/KICH_BAN_DEMO.md` (ai đăng nhập trước, thao tác từng vai trò, dữ liệu vào, kết quả mong đợi, lúc chuyển vai trò, xử lý lỗi: 409, hết phiên, hàng chờ trống, SMTP/SePay/cổng); `docs/demo/VAN_HANH_DEMO.md` (khởi động, làm mới dữ liệu, sao lưu/khôi phục, rollback bằng commit trước); `docs/demo/TRANG_THAI_TINH_NANG.md` (Real/Sandbox/Mock/Disabled §2.2, giới hạn hợp nhất từ §6.4 Batch 4–8, bằng chứng test). Cập nhật `TAI_KHOAN_DANG_NHAP.md`, `docs/DEPLOY_DEMO_VPS.md`, `backend/README.md`; thêm dòng đầu "tài liệu lịch sử, xem TRANG_THAI_TINH_NANG.md" cho `CAM_NANG…`, `DAC_TA…`, `PROJECT.md`, `BAO_CAO_KIEM_THU…`, `HUONG_DAN_DOC_CODE.md` | Rà chéo tài liệu với giao diện khi diễn tập |

Ngoài phạm vi: deploy production, PKI/HSM thật, cổng quốc gia/HSSK thật, sửa `QueuePanel.jsx` (PR #121), các P2 hạ tầng (SQLite fallback, proxy headers, CSP/HSTS…) trừ khi PO chọn.

Sau Phase B: tổng kiểm (pytest đầy đủ, FE, E2E 01→12), diễn tập kịch bản demo một lần trên DB demo vừa reset, rồi PO + Technical Lead nghiệm thu (9.6) và đóng băng tính năng – chỉ sửa P0/P1 ảnh hưởng demo.

---

## 5. Cần Project Owner quyết định

1. **Mật khẩu demo công khai trong repo (P0-1).** Máy chủ demo có đang dùng đúng mật khẩu ghi trong `TAI_KHOAN_DANG_NHAP.md` không, và repo có cần tiếp tục công khai? *Đề xuất*: chủ VPS đổi `DEMO_PASSWORD` trong `.env.demo` và chạy lại bootstrap ngay; xóa mật khẩu/IP khỏi tài liệu và mã (9.0a); gửi tài khoản cho hội đồng qua kênh riêng. Lịch sử git vẫn còn giá trị cũ nên **bắt buộc đổi mật khẩu**, không chỉ xóa khỏi tài liệu.
2. **Seed làm mới ca "hôm nay" ở mỗi deploy (P1-1).** *Đề xuất*: giữ cơ chế (đó là cách cuộn dữ liệu demo sang ngày mới), nhưng đóng băng merge vào `develop` trong khung giờ nghiệm thu và ghi rõ trong tài liệu vận hành "chạy lại bootstrap = đặt lại kịch bản".
3. **Sao lưu/rollback (P1-2).** *Đề xuất*: thêm script sao lưu/khôi phục chạy tay (pg_dump + volume ảnh) và chạy trước buổi nghiệm thu; rollback = deploy lại commit trước (workflow `force_deploy` trên commit đó) sau khi khôi phục DB; không làm cron.
4. **E2E Golden Path (P1-4).** *Đề xuất*: một spec 12 liền mạch bằng giao diện cho cả 10 bước với `patient01`; API chỉ dùng để chuẩn bị dữ liệu khi giao diện không có. E2E vẫn chạy tay (không đưa vào CI) vì cần dựng backend + FE demo.
5. **`nam_sinh ≤ 2026` (P1-3).** *Đề xuất*: sửa thành năm hiện tại (Phase B 9.0b), xếp P1 vì demo có thể sau 01/01/2027.
6. **`VITE_DEMO_MODE` của bản VPS (P1-8).** *Đề xuất*: đặt biến repo `VITE_DEMO_MODE=true` cho bản demo (chủ repo xác nhận giá trị hiện tại).
7. **Test đồng thời Postgres trong CI (P2-12).** *Đề xuất*: đặt `BATCH1_POSTGRES_TEST_URL` trỏ vào Postgres sẵn có của CI để chạy 4 test webhook/thanh toán đồng thời của Batch 1 (hiện bị bỏ qua).
8. **Tài liệu cũ (P1-6).** *Đề xuất*: cập nhật 3 tài liệu vận hành (tài khoản, deploy demo, README backend), gắn nhãn "lịch sử" cho các tài liệu mô tả tính năng không còn (cẩm nang phản biện, đặc tả, PROJECT, báo cáo kiểm thử dashboard, hướng dẫn đọc code), viết 3 tài liệu mới ở 9.5/9.6. Riêng cẩm nang phản biện hội đồng: cập nhật phần trình diễn cho khớp hệ thống hiện tại (ký điện tử nội bộ, cổng Sandbox, không HSSK, không tồn kho FEFO).
9. **SMTP và SePay trong buổi demo (9.1/9.5).** *Đề xuất*: không demo đăng ký OTP (dùng tài khoản seed, nói rõ SMTP tắt trên demo); thanh toán trình bày tiền mặt + hiển thị QR; chỉ chuyển khoản thật qua SePay nếu VPS đã cấu hình `SEPAY_WEBHOOK_TOKEN` và tài khoản nhận thật – nếu không, nói rõ là chưa nhận webhook, không giả lập thành công.
10. **Commit `Plan_fix_bug.md`.** *Đề xuất*: commit vào `docs/plans/PLAN_FIX_BUG.md` trong Phase B (bàn giao yêu cầu), sửa liên kết ở báo cáo Batch 4.

---

## 6. Phase B – kết quả (nhánh `fix/batch9-final-qa-demo` từ `develop` @ `5c3ef5f`)

**Nghiệm thu:** PO nghiệm thu Batch 9 ("Nghiệm thu và merge"). PO đã được báo và chấp nhận: lỗi nạp lại hồ sơ khoảng 1 giây sau "Gọi vào khám" chưa sửa (đã ghi trong kịch bản demo); E2E chạy ngoài giờ khám với đồng hồ phòng khám lệch, cần diễn tập trong giờ khám sau merge; 6/13 test Batch 9 là test giữ hành vi sẵn có; các giới hạn đã chấp nhận (mật khẩu demo công khai, không sao lưu, seed đặt lại ca "hôm nay").

### 6.1 Quyết định của PO

| # | Quyết định | Cách thực hiện |
|---|---|---|
| 1 | Không đổi mật khẩu demo, không gỡ mật khẩu/IP khỏi tài liệu và mã | Giữ nguyên. **Rủi ro PO chấp nhận**: repo công khai nên ai đọc `TAI_KHOAN_DANG_NHAP.md` cũng đăng nhập được mọi vai trò, kể cả Admin, trên bản demo. Ghi cảnh báo ngay dưới dòng mật khẩu và trong `docs/demo/TRANG_THAI_TINH_NANG.md` |
| 2 | Giữ cơ chế seed đặt lại ca "hôm nay" ở mỗi deploy | Không đổi cơ chế; ghi "chạy lại bootstrap/deploy = đặt lại kịch bản, không merge vào `develop` trong giờ nghiệm thu" ở `docs/demo/VAN_HANH_DEMO.md`, `docs/DEPLOY_DEMO_VPS.md` |
| 3 | Không làm sao lưu | Không viết script; ghi là giới hạn (`down -v` mất toàn bộ dữ liệu) |
| 4 | E2E luồng vàng | `fe/e2e/12-golden-path-6-roles.spec.mjs` + mở rộng seed (6.2) |
| 5 | `nam_sinh` tới năm hiện tại | Kiểm theo giờ phòng khám (`clinic_today()`) |
| 6 | `VITE_DEMO_MODE=true` cho VPS | Mặc định trong `ci.yml` đổi thành `true`; đây chính là bản được deploy (xem ghi chú dưới bảng). Sửa chỗ chế độ demo chặn ký đơn (6.2) |
| 7 | Bật 4 test đồng thời Batch 1 trong CI | `BATCH1_POSTGRES_TEST_URL` trỏ DB `clinic_batch1_isolated_test` trên Postgres sẵn có của CI |
| 8 | Tài liệu | 3 tài liệu mới ở `docs/demo/`, cập nhật 3 tài liệu vận hành, gắn nhãn lịch sử 4 tài liệu, viết lại phần demo của cẩm nang phản biện |
| 9 | Ẩn OTP, đăng nhập tài khoản seed dùng luôn | Ẩn đăng ký, quên mật khẩu, đổi mật khẩu OTP khi `VITE_DEMO_MODE=true`; môi trường khác giữ nguyên. Thanh toán: tiền mặt + hiện QR, không giả lập webhook |
| 10 | Không commit `Plan_fix_bug.md` | Không đụng; bỏ sửa liên kết ở báo cáo Batch 4 |

**Nơi `VITE_DEMO_MODE` có hiệu lực cho VPS (đã kiểm lại theo nhận xét review).** Bản giao diện chạy trên VPS là bundle do CI build ở bước 6 của job `frontend-quality-and-build` (`VITE_DEMO_MODE: ${{ vars.VITE_DEMO_MODE || 'true' }}`), tải lên thành artifact `fe-dist`, chép sang VPS, rồi `fe/Dockerfile.vps` chỉ sao chép `dist` vào nginx. VPS không build lại giao diện, nên `.env.demo` và `ARG VITE_DEMO_MODE` trong `fe/Dockerfile` không có tác dụng với bản VPS. `fe/Dockerfile` chỉ dùng cho `docker-compose.yml` cục bộ (truyền `VITE_DEMO_MODE: "true"`). Kiểm chứng: `docker compose -f docker-compose.vps.yml --env-file .env.demo.example config` cho frontend `build: {context: fe, dockerfile: Dockerfile.vps}`, không có `args`; `ci.yml` bước 6 build, bước 7 tải `fe/dist` lên, job deploy bước 2–3 tải về và đóng `fe-dist.tar.gz`; `deploy/vps-deploy.sh:51-53` giải nén vào `fe/dist` (thiếu tệp thì dừng ở dòng 15). Vì vậy không thêm `args` vào `docker-compose.vps.yml`: `Dockerfile.vps` không có `ARG`, thêm vào cũng không đổi gì. Bundle build với `VITE_DEMO_MODE=true` không còn chuỗi "Đăng ký tài khoản" và "Đổi mật khẩu tài khoản"; "Quên mật khẩu?" chỉ còn ở dòng nhắc tĩnh của trang đăng nhập nhân viên ("Liên hệ quản trị viên"), không phải luồng OTP.

### 6.2 Thay đổi

**Backend**
- `app/schemas/reception.py`, `app/schemas/queue.py`: kiểu `BirthYear` (≥ 1900 và ≤ năm hiện tại theo `clinic_today()`) cho tạo, sửa bệnh nhân tại quầy và khám vãng lai; bỏ trần cứng `le=2026`.
- `scripts/seed_one_week_realistic.py`:
  - lịch trực tới hôm nay + 30 ngày cho mọi bác sĩ (`SHIFT_DAYS_AHEAD`);
  - trạng thái CLS theo enum ứng dụng: `da_chi_dinh` (chờ tiếp nhận), `dang_thuc_hien` + phiếu `DA_CO_KET_QUA` (chờ duyệt), `da_co_ket_qua` (đã duyệt), và đổi luôn giá trị cũ `cho_thuc_hien`/`cho_duyet`/`hoan_thanh` trên DB đã có;
  - `patient01`: một lượt khám cũ đã khóa `KCB-P01-HIST` (I10, xét nghiệm đã duyệt, đơn đã ký, hóa đơn đã thu có giao dịch và phiếu thu), một lịch hẹn hôm nay `LK-P01-<ngày>` với `doctor.demo` chưa tiếp đón (khung chiều còn trống, không đụng ràng buộc slot), gỡ khóa đặt lịch và đặt lại số lần vắng mặt.
  Tạo mới khi thiếu, không sinh trùng khi chạy lại.
- `scripts/seed_demo.py`: lịch trực 30 ngày; làm mới hạn CCHN `doctor.demo` khi còn dưới 30 ngày.
- Nghi vấn 409 ở `LK-TODAY-003`/`KCB-TODAY-LAB` (P1-5): đã kiểm, **không xảy ra trên giao diện**, vì bàn khám đi qua `workspace-state` và dùng lại lượt khám có sẵn. Chỉ `POST /clinical/encounters` gọi trực tiếp mới trả 409, và đó là hành vi đúng. Không sửa.

**CI, git**
- `.github/workflows/ci.yml`: tạo DB `clinic_batch1_isolated_test` khi Postgres CI sẵn sàng và đặt `BATCH1_POSTGRES_TEST_URL`; FE build `VITE_DEMO_MODE: ${{ vars.VITE_DEMO_MODE || 'true' }}`.
- `.gitignore` thêm `backend/app/uploads/`; `backend/.dockerignore` thêm `app/uploads/`.

**Frontend**
- `LoginPage.jsx` (quên mật khẩu), `UserHeader.jsx` (link đăng ký), `PatientProfilePage.jsx` (đổi mật khẩu OTP): ẩn khi `VITE_DEMO_MODE=true`.
- `StepPrescription.jsx`: bỏ nhánh chế độ demo thay nút **Ký số đơn thuốc** bằng dòng "Bản demo lưu đơn thuốc nháp." Từ Batch 5 phải ký đơn mới khóa được bệnh án, nên với `VITE_DEMO_MODE=true` (quyết định 6) bác sĩ không hoàn tất được ca nào có đơn thuốc. Phát hiện khi chạy spec 12 ở chế độ demo. Ký vẫn qua API thật, không có thành công giả.
- Không đụng file PR #121.

**Tài liệu**
- Mới: `docs/demo/KICH_BAN_DEMO.md`, `docs/demo/VAN_HANH_DEMO.md`, `docs/demo/TRANG_THAI_TINH_NANG.md`.
- Cập nhật: `TAI_KHOAN_DANG_NHAP.md` (giữ mật khẩu, thêm cảnh báo, bỏ 32 tài khoản bệnh nhân không tồn tại, mô tả đúng dữ liệu `patient01` và ca mẫu), `docs/DEPLOY_DEMO_VPS.md`, `backend/README.md`.
- Nhãn "tài liệu lịch sử": `PROJECT.md`, `docs/DAC_TA_…`, `docs/BAO_CAO_KIEM_THU_DASHBOARD_…`, `docs/HUONG_DAN_DOC_CODE.md`.
- `docs/CAM_NANG_TRINH_BAY_VA_PHAN_BIEN_HOI_DONG.md`: viết lại mục 2 (ký điện tử nội bộ, cổng Sandbox, không HSSK, không FEFO, không liệu trình/khám đoàn) và thêm lưu ý cho mục hỏi đáp.

### 6.3 Bằng chứng

| Hạng mục | Kết quả | Baseline |
|---|---|---|
| Backend pytest toàn bộ, DB PostgreSQL mới, có `BATCH1_POSTGRES_TEST_URL` | **960 passed, 6 skipped, 0 failed** (16 phút 33 giây) | 942 / 11 / 0 |
| Test đồng thời Batch 1 (`test_batch1_postgres_concurrency.py`) | 4 passed | skipped |
| Ruff | pass | pass |
| FE `npm test` | 185/185 | 185 |
| FE `npm run lint` | 0 lỗi, 146 cảnh báo | 146 |
| FE `npm run build` (mặc định và `VITE_DEMO_MODE=true`) | pass | pass |
| E2E 01→12, FE `VITE_DEMO_MODE=true`, DB demo vừa reset + seed | **12/12** (4,6 phút) | 11/11, FE không-demo |
| Spec 12 chạy lại trên cùng dữ liệu sau một lần reset | 3 lần liên tiếp pass (lần trong bộ 01→12 + 2 lần riêng) | — |
| Seed chạy 2 lần trên PostgreSQL | Số dòng `lich_kham`, `luot_kham`, `hoa_don`, `lich_lam_viec` giữ nguyên; trạng thái CLS chỉ còn `da_chi_dinh`, `dang_thuc_hien`, `da_co_ket_qua` | — |

Số skipped giảm từ 11 xuống 6: 4 test Batch 1 và 1 test đồng thời của Batch 3 dùng chung biến môi trường nay chạy được.

**Giờ chạy E2E.** Lúc kiểm là 18:00–19:15 giờ Việt Nam, ngoài giờ khám. Để có khung giờ còn trống trong ngày, backend chạy với `CLINIC_UTC_OFFSET_HOURS=2` và trình duyệt Playwright đặt múi giờ UTC+2 (`E2E_TIMEZONE`), cùng một ngày lịch. Mặc định spec 12 dùng `Asia/Ho_Chi_Minh`; ngoài giờ khám hoặc khi bác sĩ demo đã kín lịch, spec tự bỏ qua kèm lý do. Nên chạy lại một lần trong giờ khám thật trước buổi nghiệm thu.

**Test mới và test đổi**

- Mới `backend/tests/test_batch9_final_qa.py` (13 test). Chạy trên mã cũ `5c3ef5f` (worktree tạm, không dùng `git stash`): **7 fail, 6 pass**.
  - 7 fail đúng như dự kiến: năm sinh = năm hiện tại × 3 schema và qua API (cố định đồng hồ phòng khám ở năm 2027); lịch trực ≥ 30 ngày; `patient01` có lịch hôm nay và lịch sử; trạng thái CLS đúng enum.
  - 6 pass cả trên mã cũ: 3 test chặn năm tương lai và 3 test regression của 9.4 (bắt đầu khám hai lần cùng lịch → 409; bệnh nhân mở đơn thuốc/hóa đơn của người khác theo id → 403/404; PUT workspace trên hồ sơ đã khóa → 409). Đây là test giữ hành vi đúng sẵn có, không phải sửa lỗi.
- Đổi `backend/tests/test_seed_one_week_idempotent.py`: trạng thái CLS mong đợi `["da_chi_dinh", "dang_thuc_hien"]`; số hóa đơn đã thu 21→22; lịch hẹn hôm nay 5→6; ca chiều đặt trước 2→3. Đều do dữ liệu `patient01` mới hoặc enum đúng.
- Mới `fe/e2e/12-golden-path-6-roles.spec.mjs`: một bệnh nhân `patient01` qua 10 bước bằng giao diện. API chỉ dùng để đọc khung giờ trống, tên bệnh nhân và mã hóa đơn vừa sinh. Trước khi gọi bệnh nhân, bác sĩ giải phóng phòng bằng giao diện (gửi chỉ định CLS cho ca đang khám dở) vì bàn khám chỉ cho một ca đang khám.
- Đổi `fe/e2e/08-emr-prescription-lifecycle.spec.mjs`: chờ nút "Gọi vào khám" xuất hiện (trước đây không chờ) và chờ nạp lại xong sau khi bắt đầu khám, rồi mới nhập (xem 6.4).

### 6.4 Giới hạn còn lại

- Mật khẩu demo công khai trong repo (quyết định 1); giá trị dự phòng cứng vẫn ở seed và các spec E2E.
- Không sao lưu/khôi phục (quyết định 3); mỗi deploy đặt lại ca mẫu (quyết định 2).
- **Chế độ demo, nạp lại sau "Gọi vào khám".** `handleStartCurrentPatient` hiện thông báo rồi mới nạp lại hàng đợi và hồ sơ. Ở chế độ demo, máy chủ là nguồn duy nhất, nên thao tác nhập trong khoảng nạp lại (khoảng 1 giây) bị ghi đè. Ví dụ: bấm "Tất cả bình thường" rồi khóa bệnh án không có CLS sẽ bị chặn "chưa khám chuyên khoa". Người dùng thao tác bình thường hiếm gặp; đã ghi vào kịch bản demo. Chưa sửa vì nằm trong logic bàn khám dùng chung với các file PR #121. Đề xuất sửa riêng: chỉ hiện thông báo sau khi nạp xong, hoặc khóa form trong lúc nạp.
- E2E chưa chạy trong CI. Lần kiểm ngoài giờ khám phải lệch đồng hồ phòng khám (6.3).
- Bàn khám một ca đang khám/lần: kịch bản demo phải xử lý ca seed "Lê Văn Tiến đang khám" trước.
- `CLINIC_UTC_OFFSET_HOURS` là cấu hình thật; chỉ đổi khi chạy kiểm thử ngoài giờ, không đổi trên VPS.
- Spec 01–06 vẫn mặc định tài khoản cũ `@clinic.com` (P2-13); chạy được nhờ biến `E2E_*`.
- Giữ nguyên các mục P2 khác ở 3.3 và giới hạn §6.4 của Batch 4–8 (tóm tắt ở `docs/demo/TRANG_THAI_TINH_NANG.md`). Test chập chờn `test_walkin_supports_thermal_print_and_onscreen_display_with_code` chưa sửa.

### 6.5 Việc người dùng/chủ repo phải tự làm

1. Không cần thao tác cho `VITE_DEMO_MODE`: đã kiểm, repo không có biến `VITE_DEMO_MODE`, nên bản VPS build với mặc định `true` của `ci.yml`. Chỉ khi có người tạo biến này với giá trị `false` thì bản VPS mới thành không-demo.
2. Mật khẩu demo giữ nguyên theo quyết định 1. Không cần thao tác, nhưng rủi ro ở 6.1 vẫn còn.
3. Sau khi merge và CI deploy, diễn tập `docs/demo/KICH_BAN_DEMO.md` một lần trong giờ khám thật trên VPS. Không merge vào `develop` trong giờ nghiệm thu.
