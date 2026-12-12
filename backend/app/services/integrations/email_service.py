import logging
from email.message import EmailMessage
import aiosmtplib

from app.core.config import settings
from app.core.exceptions import ServiceUnavailableException

logger = logging.getLogger("clinic_backend")

_PURPOSE_COPY = {
    "REGISTER": (
        "Mã xác thực OTP đăng ký tài khoản phòng khám",
        "Bạn vừa thực hiện đăng ký tài khoản bệnh nhân trên hệ thống Phòng Khám Đa Khoa AI.",
    ),
    "CHANGE_PASSWORD": (
        "Mã xác thực OTP đổi mật khẩu tài khoản phòng khám",
        "Bạn vừa yêu cầu xác thực OTP để thay đổi mật khẩu tài khoản trên hệ thống Phòng Khám Đa Khoa AI.",
    ),
    "RESET_PASSWORD": (
        "Mã xác thực OTP khôi phục mật khẩu phòng khám",
        "Bạn vừa yêu cầu đặt lại mật khẩu cho tài khoản trên hệ thống Phòng Khám Đa Khoa AI.",
    ),
}


class EmailService:
    async def send_otp_email(
        self,
        recipient_email: str,
        otp_code: str,
        expires_minutes: int = 5,
        purpose: str = "REGISTER",
    ) -> None:
        if not settings.ENABLE_OUTBOUND_NOTIFICATIONS:
            raise ServiceUnavailableException(
                "Dịch vụ gửi email OTP hiện đang tạm tắt. Vui lòng thử lại sau hoặc liên hệ phòng khám."
            )

        host = (settings.SMTP_HOST or "").strip()
        user = (settings.SMTP_USER or "").strip() or None
        password = settings.SMTP_PASSWORD or None
        from_email = (settings.smtp_from_email or "").strip()
        from_name = (settings.smtp_from_name or "Phòng Khám Đa Khoa AI").strip()

        if not host or not from_email:
            logger.warning("Cấu hình SMTP thiếu SMTP_HOST hoặc địa chỉ người gửi.")
            raise ServiceUnavailableException(
                "Dịch vụ gửi email OTP chưa được cấu hình đầy đủ. Vui lòng liên hệ quản trị viên."
            )

        is_local_host = host.lower() in ("localhost", "127.0.0.1", "::1")
        if not is_local_host and (not user or not password):
            logger.warning("Cấu hình SMTP thiếu thông tin xác thực SMTP_USER/SMTP_PASSWORD.")
            raise ServiceUnavailableException(
                "Dịch vụ gửi email OTP chưa được cấu hình đầy đủ. Vui lòng liên hệ quản trị viên."
            )

        subject, intro = _PURPOSE_COPY.get(purpose, _PURPOSE_COPY["REGISTER"])
        message = EmailMessage()
        message["From"] = f"{from_name} <{from_email}>"
        message["To"] = recipient_email
        message["Subject"] = subject
        message.set_content(
            f"""Xin chào,

{intro}

Mã OTP xác thực của bạn là: {otp_code}

Mã có hiệu lực trong vòng {expires_minutes} phút và chỉ sử dụng cho mục đích này. Vui lòng tuyệt đối không chia sẻ mã OTP cho bất kỳ ai, kể cả nhân viên y tế.

Nếu bạn không thực hiện yêu cầu này, hãy bỏ qua email và liên hệ phòng khám để được hỗ trợ.

Trân trọng,
{from_name}
"""
        )

        port = int(settings.SMTP_PORT)
        tls_enabled = bool(settings.smtp_use_tls)
        use_tls = tls_enabled and port == 465
        start_tls = tls_enabled and port != 465

        try:
            await aiosmtplib.send(
                message,
                hostname=host,
                port=port,
                username=user,
                password=password,
                use_tls=use_tls,
                start_tls=start_tls,
                timeout=float(settings.SMTP_TIMEOUT_SECONDS),
            )
            logger.info("Đã gửi email OTP qua SMTP (purpose=%s).", purpose)
        except aiosmtplib.SMTPAuthenticationError:
            logger.error("Xác thực máy chủ SMTP thất bại khi gửi email OTP (purpose=%s).", purpose)
            raise ServiceUnavailableException(
                "Không thể xác thực với máy chủ gửi email OTP. Vui lòng thử lại sau."
            )
        except (aiosmtplib.SMTPException, TimeoutError, OSError):
            logger.error("Gửi email OTP qua SMTP thất bại (purpose=%s).", purpose)
            raise ServiceUnavailableException(
                "Không thể gửi email xác thực OTP qua máy chủ thư lúc này. Vui lòng thử lại sau."
            )


email_service = EmailService()
