# Vận hành bản demo

Hướng dẫn cài đặt lần đầu ở `docs/DEPLOY_DEMO_VPS.md`. Tài liệu này chỉ nói việc vận hành hằng ngày: khởi động lại, đặt lại dữ liệu, và những việc không được làm trong giờ nghiệm thu.

## Nguyên tắc dữ liệu

- Mỗi lần dịch vụ `bootstrap` chạy (`python -m scripts.run_migrations && python -m scripts.seed_demo`) là một lần **đặt lại kịch bản demo**: các ca mẫu trong ngày (`LK-TODAY-*`, `KCB-TODAY-*`, `HD-TODAY-SEPAY-001`) quay về trạng thái ban đầu, lịch trực của bác sĩ được bổ sung đủ 30 ngày tới, `patient01` có lại lịch hẹn hôm nay và được gỡ khóa đặt lịch do vắng mặt.
- Seed không xóa dữ liệu người dùng đã tạo thêm (lịch đặt mới, hóa đơn đã thu). Chạy seed nhiều lần không sinh bản ghi trùng.
- CI tự deploy mỗi khi có commit mới trên nhánh `develop`. Deploy dừng backend và frontend, rồi chạy lại `bootstrap`. Vì vậy **không merge vào `develop` trong giờ nghiệm thu hoặc giờ demo**.
- Theo quyết định của PO ở Batch 9, bản demo **không có sao lưu và khôi phục**. Dữ liệu tạo trong buổi demo có thể mất khi deploy hoặc đặt lại. Không nhập dữ liệu thật.

## Lệnh thường dùng trên VPS

Chạy từ thư mục ứng dụng trên VPS. `-p <tên project>` lấy theo project đang chạy (`docker compose ls`).

```bash
docker compose -p <project> -f docker-compose.vps.yml --env-file .env.demo ps -a
docker compose -p <project> -f docker-compose.vps.yml --env-file .env.demo logs --tail=80 bootstrap backend frontend
```

Khởi động lại không đổi dữ liệu:

```bash
docker compose -p <project> -f docker-compose.vps.yml --env-file .env.demo restart backend frontend
```

Đặt lại kịch bản demo (chạy lại seed trên dữ liệu hiện có):

```bash
docker compose -p <project> -f docker-compose.vps.yml --env-file .env.demo run --rm bootstrap
docker compose -p <project> -f docker-compose.vps.yml --env-file .env.demo restart backend
```

Hoặc chạy lại workflow CI bằng **Run workflow** (`workflow_dispatch`) trên nhánh `develop`: workflow build lại, deploy và chạy `bootstrap`.

## Lệnh nguy hiểm

- `docker compose ... down -v` xóa cả volume `postgres_data` (toàn bộ CSDL) và `cls_uploads` (ảnh CLS). Lần chạy sau tạo CSDL trống và seed từ đầu. Không có bản sao để khôi phục.
- Đổi `POSTGRES_PASSWORD` trong `.env.demo` không đổi mật khẩu của CSDL đã khởi tạo; backend sẽ không kết nối được.

## Cấu hình build giao diện

- Bản demo build với `VITE_DEMO_MODE=true`. Bản giao diện chạy trên VPS là bundle do CI build ở bước 6 của job `frontend-quality-and-build` (`VITE_DEMO_MODE: ${{ vars.VITE_DEMO_MODE || 'true' }}`), tải lên thành artifact `fe-dist`, chép sang VPS, rồi `fe/Dockerfile.vps` chỉ sao chép `dist` vào nginx. VPS không build lại giao diện, nên `.env.demo` và `ARG VITE_DEMO_MODE` trong `fe/Dockerfile` không có tác dụng với bản VPS. `fe/Dockerfile` chỉ dùng cho `docker-compose.yml` cục bộ (truyền `VITE_DEMO_MODE: "true"`). Từ Batch 9, `.github/workflows/ci.yml` dùng `true` khi biến repo `VITE_DEMO_MODE` chưa đặt. Nếu biến repo đang là `false`, xóa biến hoặc đặt thành `true` (GitHub → Settings → Secrets and variables → Actions → Variables).
- Ở chế độ demo, giao diện ẩn đăng ký tài khoản, quên mật khẩu và đổi mật khẩu bằng OTP; bàn khám chỉ dùng dữ liệu từ máy chủ, không dùng bản nháp cục bộ.

## Kiểm tra sau mỗi lần deploy hoặc đặt lại

1. `curl -fsS http://127.0.0.1:3000/healthz` trả về thành công.
2. Đăng nhập được bằng 6 tài khoản ở `TAI_KHOAN_DANG_NHAP.md`.
3. `/reception/check-in` có lịch `LK-P01-<ngày hôm nay>` của Đặng Minh Khôi.
4. Bàn khám của `doctor.demo` có Lê Văn Tiến đang khám.
5. Nếu có máy chạy Playwright trỏ tới bản demo: `npx playwright test e2e/12-golden-path-6-roles.spec.mjs` trong giờ khám.
