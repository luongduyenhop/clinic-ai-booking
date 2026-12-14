from unittest.mock import patch

import pytest
from pydantic import ValidationError

from app.core.config import DEFAULT_PAYMENT_WEBHOOK_SECRET, Settings


def test_hosted_settings_rejects_default_or_empty_payment_webhook_secret(monkeypatch):
    monkeypatch.delenv("PAYMENT_WEBHOOK_SECRET", raising=False)
    with pytest.raises(ValidationError):
        Settings(
            _env_file=None,
            ENVIRONMENT="demo",
            DEBUG=False,
            ENABLE_OUTBOUND_NOTIFICATIONS=False,
            SECRET_KEY="a" * 32,
        )

    bad_secrets = (
        None,
        "",
        "   ",
        DEFAULT_PAYMENT_WEBHOOK_SECRET,
        "replace_with_real_secret",
        "change_in_production_secret",
        "placeholder_secret",
    )
    for bad_secret in bad_secrets:
        with pytest.raises(ValidationError):
            Settings(
                _env_file=None,
                ENVIRONMENT="production",
                DEBUG=False,
                SECRET_KEY="a" * 32,
                PAYMENT_WEBHOOK_SECRET=bad_secret,
            )

    demo_settings = Settings(
        _env_file=None,
        ENVIRONMENT="demo",
        DEBUG=False,
        ENABLE_OUTBOUND_NOTIFICATIONS=False,
        SECRET_KEY="a" * 32,
        PAYMENT_WEBHOOK_SECRET="custom_hosted_webhook_secret_2026_xyz",
    )
    assert demo_settings.PAYMENT_WEBHOOK_SECRET == "custom_hosted_webhook_secret_2026_xyz"

    prod_settings = Settings(
        _env_file=None,
        ENVIRONMENT="production",
        DEBUG=False,
        SECRET_KEY="a" * 32,
        PAYMENT_WEBHOOK_SECRET="custom_hosted_webhook_secret_2026_xyz",
    )
    assert prod_settings.PAYMENT_WEBHOOK_SECRET == "custom_hosted_webhook_secret_2026_xyz"

    local_settings = Settings(
        _env_file=None,
        ENVIRONMENT="development",
        SECRET_KEY="a" * 32,
    )
    assert local_settings.PAYMENT_WEBHOOK_SECRET == DEFAULT_PAYMENT_WEBHOOK_SECRET


@pytest.mark.asyncio
async def test_http_sepay_webhook_endpoint_enforces_hosted_token(api_client):
    with patch("app.services.billing.cashier_webhook_service.settings") as mock_settings:
        mock_settings.is_hosted = True
        mock_settings.SEPAY_WEBHOOK_TOKEN = None
        mock_settings.SEPAY_API_KEY = None
        res_missing_token = await api_client.post(
            "/api/v1/webhook/sepay",
            json={"transferType": "out"},
        )
        assert res_missing_token.status_code == 403

        mock_settings.SEPAY_WEBHOOK_TOKEN = "hosted_tok_999"
        res_wrong_token = await api_client.post(
            "/api/v1/webhook/sepay",
            headers={"Authorization": "Apikey wrong"},
            json={"transferType": "out"},
        )
        assert res_wrong_token.status_code == 403

        res_valid_token = await api_client.post(
            "/api/v1/webhook/sepay",
            headers={"Authorization": "Apikey hosted_tok_999"},
            json={"transferType": "out"},
        )
        assert res_valid_token.status_code == 200
        assert res_valid_token.json()["data"]["success"] is True
