import hashlib
import hmac
from dataclasses import dataclass
from datetime import datetime
from typing import Optional

from app.core.config import settings

OTP_PURPOSE_REGISTER = "REGISTER"
OTP_PURPOSE_CHANGE_PASSWORD = "CHANGE_PASSWORD"
OTP_PURPOSE_RESET_PASSWORD = "RESET_PASSWORD"
VALID_OTP_PURPOSES = {
    OTP_PURPOSE_REGISTER,
    OTP_PURPOSE_CHANGE_PASSWORD,
    OTP_PURPOSE_RESET_PASSWORD,
}

OTP_FORMAT_VERSION = "v1"
OTP_TTL_MINUTES = 5
OTP_MAX_ATTEMPTS = 5
OTP_RESEND_COOLDOWN_SECONDS = 60


@dataclass(frozen=True)
class ParsedOtpRecord:
    purpose: str
    attempts: int
    issued_at_ts: int
    digest_hex: str


def compute_otp_hmac(purpose: str, account_id: int, email: str, otp_code: str) -> str:
    clean_email = str(email or "").strip().lower()
    clean_code = str(otp_code or "").strip()
    message = f"otp:{OTP_FORMAT_VERSION}:{purpose}:{account_id}:{clean_email}:{clean_code}".encode("utf-8")
    return hmac.new(settings.SECRET_KEY.encode("utf-8"), message, hashlib.sha256).hexdigest()


def encode_otp_record(
    purpose: str,
    account_id: int,
    email: str,
    otp_code: str,
    issued_at: datetime,
    attempts: int = 0,
) -> str:
    if purpose not in VALID_OTP_PURPOSES:
        raise ValueError(f"Mục đích OTP không hợp lệ: {purpose}")
    digest_hex = compute_otp_hmac(purpose, account_id, email, otp_code)
    return f"{OTP_FORMAT_VERSION}|{purpose}|{attempts}|{int(issued_at.timestamp())}|{digest_hex}"


def parse_otp_record(raw: Optional[str]) -> Optional[ParsedOtpRecord]:
    if not raw or not isinstance(raw, str):
        return None
    parts = raw.split("|")
    if len(parts) != 5 or parts[0] != OTP_FORMAT_VERSION:
        return None
    purpose, raw_attempts, raw_issued, digest_hex = parts[1], parts[2], parts[3], parts[4]
    if purpose not in VALID_OTP_PURPOSES or len(digest_hex) != 64:
        return None
    try:
        attempts = int(raw_attempts)
        issued_at_ts = int(raw_issued)
    except ValueError:
        return None
    if attempts < 0 or issued_at_ts < 0:
        return None
    return ParsedOtpRecord(
        purpose=purpose,
        attempts=attempts,
        issued_at_ts=issued_at_ts,
        digest_hex=digest_hex,
    )


def verify_otp_hmac(
    record: ParsedOtpRecord,
    purpose: str,
    account_id: int,
    email: str,
    otp_code: str,
) -> bool:
    if record.purpose != purpose:
        return False
    expected = compute_otp_hmac(purpose, account_id, email, otp_code)
    return hmac.compare_digest(record.digest_hex, expected)


def with_incremented_attempts(record: ParsedOtpRecord) -> str:
    next_attempts = record.attempts + 1
    return f"{OTP_FORMAT_VERSION}|{record.purpose}|{next_attempts}|{record.issued_at_ts}|{record.digest_hex}"


def remaining_cooldown_seconds(raw: Optional[str], purpose: str, now_utc: datetime) -> int:
    record = parse_otp_record(raw)
    if not record or record.purpose != purpose:
        return 0
    elapsed = int(now_utc.timestamp()) - record.issued_at_ts
    if elapsed < 0 or elapsed >= OTP_RESEND_COOLDOWN_SECONDS:
        return 0
    return OTP_RESEND_COOLDOWN_SECONDS - elapsed
