from collections import defaultdict, deque
from threading import Lock
import time
from typing import Optional

from app.core.exceptions import TooManyRequestsException

OTP_RATE_WINDOW_SECONDS = 900
OTP_EMAIL_MAX_REQUESTS = 5
OTP_ACCOUNT_MAX_REQUESTS = 5
OTP_IP_MAX_REQUESTS = 20


class OtpRateLimiter:
    def __init__(self) -> None:
        self._buckets: dict[str, deque[float]] = defaultdict(deque)
        self._lock = Lock()

    def _prune_and_check(self, key: str, limit: int, now: float) -> Optional[int]:
        bucket = self._buckets[key]
        cutoff = now - OTP_RATE_WINDOW_SECONDS
        while bucket and bucket[0] <= cutoff:
            bucket.popleft()
        if len(bucket) >= limit:
            retry_after = max(1, int(OTP_RATE_WINDOW_SECONDS - (now - bucket[0])))
            return retry_after
        return None

    def check_and_record(
        self,
        purpose: str,
        ip: Optional[str] = None,
        email: Optional[str] = None,
        account_id: Optional[int] = None,
    ) -> None:
        now = time.monotonic()
        checks: list[tuple[str, int]] = []
        if ip:
            checks.append((f"ip:{purpose}:{ip.strip()}", OTP_IP_MAX_REQUESTS))
        if email:
            checks.append((f"email:{purpose}:{email.strip().lower()}", OTP_EMAIL_MAX_REQUESTS))
        if account_id is not None:
            checks.append((f"acc:{purpose}:{account_id}", OTP_ACCOUNT_MAX_REQUESTS))

        with self._lock:
            for key, limit in checks:
                retry_after = self._prune_and_check(key, limit, now)
                if retry_after is not None:
                    raise TooManyRequestsException(
                        f"Bạn đã yêu cầu mã OTP quá nhiều lần. Vui lòng thử lại sau khoảng {max(1, (retry_after + 59) // 60)} phút."
                    )
            for key, _ in checks:
                self._buckets[key].append(now)

    def reset(self) -> None:
        with self._lock:
            self._buckets.clear()


otp_rate_limiter = OtpRateLimiter()
