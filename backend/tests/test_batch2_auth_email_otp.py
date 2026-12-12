import asyncio
import base64
from datetime import datetime, timedelta, timezone
from email import policy
from email.parser import BytesParser
import re
import socket
from types import SimpleNamespace
from unittest.mock import patch
import uuid

import httpx
import pytest
import pytest_asyncio
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, create_async_engine
from sqlalchemy.pool import StaticPool

from app.core.config import settings
from app.core.database import Base, get_db
from app.core.security import hash_password
from app.main import app
from app.models.user import NguoiDung, TaiKhoan, VaiTroEnum
from app.services.auth.otp_rate_limiter import otp_rate_limiter
from app.services.auth.otp_security import OTP_PURPOSE_REGISTER


class LocalSmtpTestServer:
    def __init__(self, mode: str = "ok", expected_user: str = "smtp_tester", expected_password: str = "smtp_test_pass") -> None:
        self.mode = mode
        self.expected_user = expected_user
        self.expected_password = expected_password
        self.messages: list[dict] = []
        self._server: asyncio.AbstractServer | None = None
        self.port: int = 0

    async def start(self) -> None:
        self._server = await asyncio.start_server(self._handle_client, "127.0.0.1", 0)
        sock = self._server.sockets[0]
        self.port = sock.getsockname()[1]

    async def close(self) -> None:
        if self._server is not None:
            self._server.close()
            await self._server.wait_closed()
            self._server = None

    async def _send_line(self, writer: asyncio.StreamWriter, text: str) -> None:
        writer.write((text + "\r\n").encode("utf-8"))
        await writer.drain()

    async def _handle_client(self, reader: asyncio.StreamReader, writer: asyncio.StreamWriter) -> None:
        mail_from = ""
        rcpt_to: list[str] = []
        auth_stage: str | None = None
        login_user = ""
        try:
            await self._send_line(writer, "220 127.0.0.1 LocalSmtpTestServer Ready")
            while not reader.at_eof():
                raw_line = await reader.readline()
                if not raw_line:
                    break
                line = raw_line.decode("utf-8", errors="replace").rstrip("\r\n")

                if auth_stage == "login_user":
                    login_user = base64.b64decode(line).decode("utf-8", errors="replace")
                    auth_stage = "login_pass"
                    await self._send_line(writer, "334 UGFzc3dvcmQ6")
                    continue
                if auth_stage == "login_pass":
                    login_pass = base64.b64decode(line).decode("utf-8", errors="replace")
                    auth_stage = None
                    if self.mode == "auth_fail" or (login_user != self.expected_user or login_pass != self.expected_password):
                        await self._send_line(writer, "535 5.7.8 Authentication credentials invalid")
                    else:
                        await self._send_line(writer, "235 2.7.0 Authentication successful")
                    continue

                upper = line.upper()
                if upper.startswith("EHLO") or upper.startswith("HELO"):
                    await self._send_line(writer, "250-127.0.0.1 Hello")
                    await self._send_line(writer, "250-SIZE 33554432")
                    await self._send_line(writer, "250 AUTH PLAIN LOGIN")
                elif upper.startswith("AUTH PLAIN"):
                    token = line[10:].strip()
                    decoded = base64.b64decode(token).decode("utf-8", errors="replace").split("\x00")
                    user = decoded[1] if len(decoded) >= 3 else ""
                    pwd = decoded[2] if len(decoded) >= 3 else ""
                    if self.mode == "auth_fail" or (user != self.expected_user or pwd != self.expected_password):
                        await self._send_line(writer, "535 5.7.8 Authentication credentials invalid")
                    else:
                        await self._send_line(writer, "235 2.7.0 Authentication successful")
                elif upper.startswith("AUTH LOGIN"):
                    auth_stage = "login_user"
                    await self._send_line(writer, "334 VXNlcm5hbWU6")
                elif upper.startswith("MAIL FROM:"):
                    mail_from = line[10:].strip()
                    await self._send_line(writer, "250 2.1.0 OK")
                elif upper.startswith("RCPT TO:"):
                    rcpt_to.append(line[8:].strip())
                    await self._send_line(writer, "250 2.1.5 OK")
                elif upper == "DATA":
                    await self._send_line(writer, "354 End data with <CR><LF>.<CR><LF>")
                    raw_chunks: list[bytes] = []
                    while True:
                        chunk = await reader.readline()
                        if not chunk or chunk == b".\r\n":
                            break
                        if chunk.startswith(b".."):
                            chunk = chunk[1:]
                        raw_chunks.append(chunk)
                    parsed = BytesParser(policy=policy.default).parsebytes(b"".join(raw_chunks))
                    body = parsed.get_body(preferencelist=("plain",))
                    self.messages.append({
                        "mail_from": mail_from,
                        "rcpt_to": list(rcpt_to),
                        "subject": str(parsed.get("Subject", "")),
                        "body": body.get_content() if body else "",
                    })
                    mail_from = ""
                    rcpt_to = []
                    await self._send_line(writer, "250 2.0.0 OK queued")
                elif upper == "NOOP":
                    await self._send_line(writer, "250 OK")
                elif upper == "RSET":
                    mail_from = ""
                    rcpt_to = []
                    await self._send_line(writer, "250 OK")
                elif upper == "QUIT":
                    await self._send_line(writer, "221 2.0.0 Bye")
                    break
                else:
                    await self._send_line(writer, "250 OK")
        finally:
            writer.close()
            await writer.wait_closed()


def _extract_otp(body: str) -> str:
    match = re.search(r"\b(\d{6})\b", body)
    assert match, f"Không tìm thấy mã OTP 6 chữ số trong nội dung email: {body}"
    return match.group(1)


def _unused_tcp_port() -> int:
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


def _smtp_settings_patch(port: int, password: str = "smtp_test_pass"):
    return patch(
        "app.services.integrations.email_service.settings",
        SimpleNamespace(
            ENABLE_OUTBOUND_NOTIFICATIONS=True,
            SMTP_HOST="127.0.0.1",
            SMTP_PORT=port,
            SMTP_USER="smtp_tester",
            SMTP_PASSWORD=password,
            smtp_from_email="no-reply@clinic-ai.test",
            smtp_from_name="Phòng Khám Đa Khoa AI",
            smtp_use_tls=False,
            SMTP_TIMEOUT_SECONDS=3.0,
        ),
    )


@pytest_asyncio.fixture(loop_scope="function")
async def otp_env():
    otp_rate_limiter.reset()
    engine = create_async_engine(
        "sqlite+aiosqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)

    session = AsyncSession(bind=engine, expire_on_commit=False)

    async def override_get_db():
        yield session

    app.dependency_overrides[get_db] = override_get_db
    smtp_server = LocalSmtpTestServer(mode="ok")
    await smtp_server.start()
    try:
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test") as client:
            yield SimpleNamespace(client=client, db=session, smtp=smtp_server)
    finally:
        app.dependency_overrides.pop(get_db, None)
        await smtp_server.close()
        await session.close()
        await engine.dispose()
        otp_rate_limiter.reset()


@pytest.mark.asyncio
async def test_registration_otp_full_flow_and_blocks_bypass(otp_env):
    email = f"patient.{uuid.uuid4().hex[:8]}@example.com"
    phone = f"091{uuid.uuid4().int % 10000000:07d}"
    pw = "StrongPass@2026"

    with patch("app.routers.auth.settings", SimpleNamespace(is_demo=False)), _smtp_settings_patch(otp_env.smtp.port):
        bypass_res = await otp_env.client.post(
            "/api/v1/auth/register-patient",
            json={"ho_ten": "Bypass", "email": email, "mat_khau": pw, "so_dien_thoai": phone},
        )
        assert bypass_res.status_code == 410

        reg_res = await otp_env.client.post(
            "/api/v1/auth/register",
            json={
                "ho_ten": "Nguyễn Văn A",
                "email": email,
                "so_dien_thoai": phone,
                "mat_khau": pw,
                "ngay_sinh": "1995-05-20",
                "gioi_tinh": "Nam",
            },
        )
        assert reg_res.status_code == 201, reg_res.text

        login_before = await otp_env.client.post("/api/v1/auth/login", json={"email": email, "mat_khau": pw})
        assert login_before.status_code == 403

        account = (await otp_env.db.execute(select(TaiKhoan).where(TaiKhoan.email == email))).scalar_one()
        assert account.is_active is False
        assert account.otp_code_hash is not None
        assert account.otp_code_hash.startswith(f"v1|{OTP_PURPOSE_REGISTER}|")

        assert len(otp_env.smtp.messages) == 1
        sent = otp_env.smtp.messages[0]
        otp_code = _extract_otp(sent["body"])
        assert otp_code not in account.otp_code_hash
        assert "5 phút" in sent["body"]

        verify_res = await otp_env.client.post("/api/v1/auth/verify-otp", json={"email": email, "otp_code": otp_code})
        assert verify_res.status_code == 200, verify_res.text
        assert verify_res.json()["data"]["access_token"]

        await otp_env.db.refresh(account)
        assert account.is_active is True
        assert account.otp_code_hash is None
        assert account.otp_expired_at is None

        reuse_res = await otp_env.client.post("/api/v1/auth/verify-otp", json={"email": email, "otp_code": otp_code})
        assert reuse_res.status_code == 409


@pytest.mark.asyncio
async def test_registration_fails_honestly_on_smtp_unavailable_and_auth_failure(otp_env):
    email_unavail = f"unavail.{uuid.uuid4().hex[:8]}@example.com"
    email_auth = f"authfail.{uuid.uuid4().hex[:8]}@example.com"
    phone_a = f"092{uuid.uuid4().int % 10000000:07d}"
    phone_b = f"093{uuid.uuid4().int % 10000000:07d}"

    closed_port = _unused_tcp_port()
    with patch("app.routers.auth.settings", SimpleNamespace(is_demo=False)), _smtp_settings_patch(closed_port):
        res_unavail = await otp_env.client.post(
            "/api/v1/auth/register",
            json={"ho_ten": "Test SMTP Down", "email": email_unavail, "so_dien_thoai": phone_a, "mat_khau": "StrongPass@2026"},
        )
    assert res_unavail.status_code == 503
    assert (await otp_env.db.execute(select(TaiKhoan).where(TaiKhoan.email == email_unavail))).scalar_one_or_none() is None

    otp_env.smtp.mode = "auth_fail"
    with patch("app.routers.auth.settings", SimpleNamespace(is_demo=False)), _smtp_settings_patch(otp_env.smtp.port, password="wrong"):
        res_auth = await otp_env.client.post(
            "/api/v1/auth/register",
            json={"ho_ten": "Test SMTP Auth", "email": email_auth, "so_dien_thoai": phone_b, "mat_khau": "StrongPass@2026"},
        )
    assert res_auth.status_code == 503
    assert (await otp_env.db.execute(select(TaiKhoan).where(TaiKhoan.email == email_auth))).scalar_one_or_none() is None


@pytest.mark.asyncio
async def test_otp_wrong_expired_max_attempts_and_resend(otp_env):
    email = f"resend.{uuid.uuid4().hex[:8]}@example.com"
    phone = f"094{uuid.uuid4().int % 10000000:07d}"

    with patch("app.routers.auth.settings", SimpleNamespace(is_demo=False)), _smtp_settings_patch(otp_env.smtp.port):
        res_reg = await otp_env.client.post(
            "/api/v1/auth/register",
            json={"ho_ten": "Test Retry", "email": email, "so_dien_thoai": phone, "mat_khau": "StrongPass@2026"},
        )
        assert res_reg.status_code == 201
        first_otp = _extract_otp(otp_env.smtp.messages[-1]["body"])

        resend_too_fast = await otp_env.client.post("/api/v1/auth/register/resend-otp", json={"email": email})
        assert resend_too_fast.status_code == 429

        for _ in range(4):
            wrong_res = await otp_env.client.post("/api/v1/auth/verify-otp", json={"email": email, "otp_code": "000000" if first_otp != "000000" else "999999"})
            assert wrong_res.status_code == 401
        fifth_res = await otp_env.client.post("/api/v1/auth/verify-otp", json={"email": email, "otp_code": "000000" if first_otp != "000000" else "999999"})
        assert fifth_res.status_code == 429

        used_up = await otp_env.client.post("/api/v1/auth/verify-otp", json={"email": email, "otp_code": first_otp})
        assert used_up.status_code == 401

        resend_ok = await otp_env.client.post("/api/v1/auth/register/resend-otp", json={"email": email})
        assert resend_ok.status_code == 200
        second_otp = _extract_otp(otp_env.smtp.messages[-1]["body"])

        old_rejected = await otp_env.client.post("/api/v1/auth/verify-otp", json={"email": email, "otp_code": first_otp})
        if first_otp != second_otp:
            assert old_rejected.status_code == 401

        account = (await otp_env.db.execute(select(TaiKhoan).where(TaiKhoan.email == email))).scalar_one()
        account.otp_expired_at = datetime.now(timezone.utc) - timedelta(minutes=1)
        await otp_env.db.commit()

        expired_res = await otp_env.client.post("/api/v1/auth/verify-otp", json={"email": email, "otp_code": second_otp})
        assert expired_res.status_code == 401
        await otp_env.db.refresh(account)
        assert account.is_active is False


@pytest.mark.asyncio
async def test_change_password_otp_cross_account_isolation_and_refresh_revocation(otp_env):
    email_a = f"chgpwd.a.{uuid.uuid4().hex[:8]}@example.com"
    email_b = f"chgpwd.b.{uuid.uuid4().hex[:8]}@example.com"
    pw_old = "OldPassword@2026"
    pw_new = "NewPassword@2026"

    with patch("app.routers.auth.settings", SimpleNamespace(is_demo=False)), _smtp_settings_patch(otp_env.smtp.port):
        for email, digit in ((email_a, "5"), (email_b, "6")):
            phone = f"09{digit}{uuid.uuid4().int % 10000000:07d}"
            await otp_env.client.post(
                "/api/v1/auth/register",
                json={"ho_ten": f"User {digit}", "email": email, "so_dien_thoai": phone, "mat_khau": pw_old},
            )
            code = _extract_otp(otp_env.smtp.messages[-1]["body"])
            await otp_env.client.post("/api/v1/auth/verify-otp", json={"email": email, "otp_code": code})

        login_a = await otp_env.client.post("/api/v1/auth/login", json={"email": email_a, "mat_khau": pw_old})
        assert login_a.status_code == 200
        token_a = login_a.json()["data"]["access_token"]
        refresh_a = login_a.json()["data"]["refresh_token"]

        req_res = await otp_env.client.post(
            "/api/v1/auth/change-password/request-otp",
            headers={"Authorization": f"Bearer {token_a}"},
        )
        assert req_res.status_code == 200
        sent_msg = otp_env.smtp.messages[-1]
        assert f"<{email_a}>" in sent_msg["rcpt_to"][0] or email_a in sent_msg["rcpt_to"][0]
        otp_chg = _extract_otp(sent_msg["body"])

        cross_purpose_forgot = await otp_env.client.post(
            "/api/v1/auth/forgot-password/reset",
            json={"email": email_a, "otp_code": otp_chg, "mat_khau_moi": pw_new, "xac_nhan_mat_khau": pw_new},
        )
        assert cross_purpose_forgot.status_code == 401

        confirm_res = await otp_env.client.post(
            "/api/v1/auth/change-password/confirm",
            headers={"Authorization": f"Bearer {token_a}"},
            json={"otp_code": otp_chg, "mat_khau_moi": pw_new, "xac_nhan_mat_khau": pw_new},
        )
        assert confirm_res.status_code == 200

        reuse_res = await otp_env.client.post(
            "/api/v1/auth/change-password/confirm",
            headers={"Authorization": f"Bearer {token_a}"},
            json={"otp_code": otp_chg, "mat_khau_moi": pw_new, "xac_nhan_mat_khau": pw_new},
        )
        assert reuse_res.status_code == 401

        old_refresh = await otp_env.client.post("/api/v1/auth/refresh", json={"refresh_token": refresh_a})
        assert old_refresh.status_code == 401

        old_login = await otp_env.client.post("/api/v1/auth/login", json={"email": email_a, "mat_khau": pw_old})
        assert old_login.status_code == 401

        new_login = await otp_env.client.post("/api/v1/auth/login", json={"email": email_a, "mat_khau": pw_new})
        assert new_login.status_code == 200

        b_unchanged = await otp_env.client.post("/api/v1/auth/login", json={"email": email_b, "mat_khau": pw_old})
        assert b_unchanged.status_code == 200


@pytest.mark.asyncio
async def test_forgot_password_otp_non_disclosure_purpose_isolation_and_staff_safety(otp_env):
    email_active = f"forgot.ok.{uuid.uuid4().hex[:8]}@example.com"
    email_inactive = f"forgot.pending.{uuid.uuid4().hex[:8]}@example.com"
    email_missing = f"forgot.missing.{uuid.uuid4().hex[:8]}@example.com"
    pw_old = "BeforeReset@2026"
    pw_new = "AfterReset@2026"

    with patch("app.routers.auth.settings", SimpleNamespace(is_demo=False)), _smtp_settings_patch(otp_env.smtp.port):
        await otp_env.client.post(
            "/api/v1/auth/register",
            json={"ho_ten": "Active Patient", "email": email_active, "so_dien_thoai": f"097{uuid.uuid4().int % 10000000:07d}", "mat_khau": pw_old},
        )
        reg_code = _extract_otp(otp_env.smtp.messages[-1]["body"])
        await otp_env.client.post("/api/v1/auth/verify-otp", json={"email": email_active, "otp_code": reg_code})

        await otp_env.client.post(
            "/api/v1/auth/register",
            json={"ho_ten": "Pending Patient", "email": email_inactive, "so_dien_thoai": f"098{uuid.uuid4().int % 10000000:07d}", "mat_khau": pw_old},
        )
        pending_reg_otp = _extract_otp(otp_env.smtp.messages[-1]["body"])

        login_res = await otp_env.client.post("/api/v1/auth/login", json={"email": email_active, "mat_khau": pw_old})
        old_refresh_token = login_res.json()["data"]["refresh_token"]

        msg_count_before = len(otp_env.smtp.messages)

        res_missing = await otp_env.client.post("/api/v1/auth/forgot-password/request-otp", json={"email": email_missing})
        res_inactive = await otp_env.client.post("/api/v1/auth/forgot-password/request-otp", json={"email": email_inactive})
        assert len(otp_env.smtp.messages) == msg_count_before

        res_active = await otp_env.client.post("/api/v1/auth/forgot-password/request-otp", json={"email": email_active})
        assert res_missing.status_code == res_inactive.status_code == res_active.status_code == 200
        assert res_missing.json()["message"] == res_inactive.json()["message"] == res_active.json()["message"]
        assert len(otp_env.smtp.messages) == msg_count_before + 1

        forgot_otp = _extract_otp(otp_env.smtp.messages[-1]["body"])

        cross_reg_on_forgot = await otp_env.client.post(
            "/api/v1/auth/forgot-password/reset",
            json={"email": email_inactive, "otp_code": pending_reg_otp, "mat_khau_moi": pw_new, "xac_nhan_mat_khau": pw_new},
        )
        assert cross_reg_on_forgot.status_code == 401

        reset_res = await otp_env.client.post(
            "/api/v1/auth/forgot-password/reset",
            json={"email": email_active, "otp_code": forgot_otp, "mat_khau_moi": pw_new, "xac_nhan_mat_khau": pw_new},
        )
        assert reset_res.status_code == 200

        reuse_forgot = await otp_env.client.post(
            "/api/v1/auth/forgot-password/reset",
            json={"email": email_active, "otp_code": forgot_otp, "mat_khau_moi": pw_new, "xac_nhan_mat_khau": pw_new},
        )
        assert reuse_forgot.status_code == 401

        old_refresh = await otp_env.client.post("/api/v1/auth/refresh", json={"refresh_token": old_refresh_token})
        assert old_refresh.status_code == 401

        new_login = await otp_env.client.post("/api/v1/auth/login", json={"email": email_active, "mat_khau": pw_new})
        assert new_login.status_code == 200

    staff_email = f"doctor.{uuid.uuid4().hex[:8]}@clinic-ai.test"
    staff_nd = NguoiDung(ho_ten="Bác sĩ Staff", email=staff_email)
    otp_env.db.add(staff_nd)
    await otp_env.db.flush()
    staff_acc = TaiKhoan(
        nguoi_dung_id=staff_nd.id,
        email=staff_email,
        mat_khau_hash=hash_password("StaffPass@2026"),
        vai_tro=VaiTroEnum.BAC_SI.value,
        is_active=True,
    )
    otp_env.db.add(staff_acc)
    await otp_env.db.commit()

    staff_login = await otp_env.client.post("/api/v1/auth/login", json={"email": staff_email, "mat_khau": "StaffPass@2026"})
    assert staff_login.status_code == 200
    assert staff_login.json()["data"]["vai_tro"] == "bac_si"

    staff_chg = await otp_env.client.post(
        "/api/v1/auth/change-password/request-otp",
        headers={"Authorization": f"Bearer {staff_login.json()['data']['access_token']}"},
    )
    assert staff_chg.status_code == 403
