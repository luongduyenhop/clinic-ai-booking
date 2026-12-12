import logging
from typing import List, Optional
from fastapi import FastAPI, Request, status
from fastapi.responses import JSONResponse
from fastapi.exceptions import RequestValidationError
from slowapi.errors import RateLimitExceeded
from sqlalchemy.exc import IntegrityError
from app.core.response import ResponseEnvelope

logger = logging.getLogger("clinic_backend")


class AppException(Exception):
    def __init__(
        self,
        message: str = "Đã xảy ra lỗi nghiệp vụ",
        code: int = status.HTTP_400_BAD_REQUEST,
        errors: Optional[List[dict]] = None
    ):
        self.message = message
        self.code = code
        self.errors = errors or []
        super().__init__(self.message)


class BadRequestException(AppException):
    def __init__(self, message: str = "Yêu cầu không hợp lệ"):
        super().__init__(message=message, code=status.HTTP_400_BAD_REQUEST)


class NotFoundException(AppException):
    def __init__(self, message: str = "Không tìm thấy tài nguyên yêu cầu"):
        super().__init__(message=message, code=status.HTTP_404_NOT_FOUND)


class ConflictException(AppException):
    def __init__(self, message: str = "Dữ liệu bị xung đột hoặc đã tồn tại"):
        super().__init__(message=message, code=status.HTTP_409_CONFLICT)


class UnauthorizedException(AppException):
    def __init__(self, message: str = "Chưa đăng nhập hoặc phiên làm việc đã hết hạn"):
        super().__init__(message=message, code=status.HTTP_401_UNAUTHORIZED)


class ForbiddenException(AppException):
    def __init__(self, message: str = "Bạn không có quyền thực hiện thao tác này"):
        super().__init__(message=message, code=status.HTTP_403_FORBIDDEN)


class UnprocessableEntityException(AppException):
    def __init__(self, message: str = "Dữ liệu không thỏa mãn ràng buộc nghiệp vụ"):
        super().__init__(message=message, code=status.HTTP_422_UNPROCESSABLE_CONTENT)


class EmergencyAlertException(AppException):
    def __init__(self, message: str = "Phát hiện dấu hiệu cấp cứu! Đề nghị gọi 115 ngay lập tức."):
        super().__init__(message=message, code=status.HTTP_400_BAD_REQUEST)


class TooManyRequestsException(AppException):
    def __init__(self, message: str = "Quá nhiều yêu cầu, vui lòng thử lại sau."):
        super().__init__(message=message, code=status.HTTP_429_TOO_MANY_REQUESTS)


class ServiceUnavailableException(AppException):
    def __init__(self, message: str = "Dịch vụ gửi email tạm thời không khả dụng."):
        super().__init__(message=message, code=status.HTTP_503_SERVICE_UNAVAILABLE)


def setup_exception_handlers(app: FastAPI) -> None:

    @app.exception_handler(AppException)
    async def app_exception_handler(request: Request, exc: AppException):
        logger.warning(f"Business Exception at {request.url.path}: {exc.message}")
        envelope = ResponseEnvelope.error_response(
            message=exc.message,
            code=exc.code,
            errors=exc.errors
        )
        return JSONResponse(status_code=exc.code, content=envelope.model_dump())

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(request: Request, exc: RequestValidationError):
        logger.warning("Validation error at %s", request.url.path)
        formatted_errors = []
        for err in exc.errors():
            loc = " -> ".join(str(loc_item) for loc_item in err.get("loc", []))
            formatted_errors.append({
                "field": loc,
                "detail": err.get("msg")
            })
        envelope = ResponseEnvelope.error_response(
            message="Dữ liệu đầu vào không hợp lệ",
            code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            errors=formatted_errors
        )
        return JSONResponse(status_code=status.HTTP_422_UNPROCESSABLE_CONTENT, content=envelope.model_dump())

    @app.exception_handler(RateLimitExceeded)
    async def rate_limit_handler(request: Request, exc: RateLimitExceeded):
        logger.warning(f"Rate limit exceeded at {request.url.path}")
        envelope = ResponseEnvelope.error_response(
            message="Quá nhiều yêu cầu, vui lòng thử lại sau.",
            code=status.HTTP_429_TOO_MANY_REQUESTS
        )
        return JSONResponse(status_code=status.HTTP_429_TOO_MANY_REQUESTS, content=envelope.model_dump())

    @app.exception_handler(IntegrityError)
    async def integrity_exception_handler(request: Request, exc: IntegrityError):
        logger.warning(f"Integrity conflict at {request.url.path}: {exc.orig!s}")
        envelope = ResponseEnvelope.error_response(
            message="Dữ liệu bị trùng hoặc xung đột với bản ghi hiện có. Vui lòng tải lại và thử lại.",
            code=status.HTTP_409_CONFLICT,
            errors=[{"detail": str(exc.orig)}] if app.debug else [],
        )
        return JSONResponse(status_code=status.HTTP_409_CONFLICT, content=envelope.model_dump())

    @app.exception_handler(Exception)
    async def general_exception_handler(request: Request, exc: Exception):
        logger.error(f"Unhandled Server Error at {request.url.path}: {str(exc)}", exc_info=True)
        envelope = ResponseEnvelope.error_response(
            message="Đã có lỗi không mong muốn xảy ra trên máy chủ. Đội ngũ kỹ thuật đang xử lý.",
            code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            errors=[{"detail": str(exc)}] if app.debug else []
        )
        return JSONResponse(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, content=envelope.model_dump())
