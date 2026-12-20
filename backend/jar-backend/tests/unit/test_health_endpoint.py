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


def test_api_requires_authenticated_user():
    result = app.lambda_handler(
        {"httpMethod": "GET", "path": "/jars/jar-123"},
        None,
    )

    assert result["statusCode"] == 401
