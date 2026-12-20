import json

from jar_api import app


def test_health_endpoint_returns_service_status():
    response = app.lambda_handler(
        {"httpMethod": "GET", "path": "/health"},
        None,
    )

    assert response["statusCode"] == 200
    assert response["headers"]["Content-Type"] == "application/json"
    assert json.loads(response["body"]) == {
        "status": "ok",
        "service": "guess-who-it-is-api",
    }


def test_api_requires_authenticated_user(monkeypatch):
    monkeypatch.setattr(app, "LOCAL_TEST_MODE", False)
    result = app.lambda_handler(
        {"httpMethod": "GET", "path": "/jars/jar-123"},
        None,
    )

    assert result["statusCode"] == 401


def test_local_test_mode_uses_fixed_test_identity(monkeypatch):
    monkeypatch.setattr(app, "LOCAL_TEST_MODE", True)

    assert app._user_id({}) == "local-test-user"


def test_local_test_mode_allows_explicit_test_users(monkeypatch):
    monkeypatch.setattr(app, "LOCAL_TEST_MODE", True)

    assert app._user_id({"headers": {"X-Local-User-Id": "local-owner"}}) == "local-owner"


def test_local_test_identity_is_disabled_without_local_test_mode(monkeypatch):
    monkeypatch.setattr(app, "LOCAL_TEST_MODE", False)

    assert app._user_id({}) is None


def test_local_test_mode_requires_sam_and_local_dynamodb():
    assert app._local_test_mode_enabled(
        {
            "LOCAL_TEST_MODE": "true",
            "DYNAMODB_ENDPOINT": "http://localhost:8000",
            "AWS_SAM_LOCAL": "true",
        }
    )
    assert not app._local_test_mode_enabled(
        {
            "LOCAL_TEST_MODE": "true",
            "DYNAMODB_ENDPOINT": "http://localhost:8000",
        }
    )
    assert not app._local_test_mode_enabled(
        {
            "LOCAL_TEST_MODE": "true",
            "AWS_SAM_LOCAL": "true",
        }
    )
