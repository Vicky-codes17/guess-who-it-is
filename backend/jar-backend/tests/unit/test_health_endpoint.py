import json
from decimal import Decimal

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


def test_create_jar_saves_and_returns_jar(monkeypatch):
    class FakeTable:
        item = None

        def put_item(self, **kwargs):
            self.item = kwargs["Item"]

    table = FakeTable()
    monkeypatch.setattr(app, "jars_table", table)
    event = {
        "httpMethod": "POST",
        "path": "/jars",
        "body": json.dumps(
            {
                "title": "December memories",
                "hostName": "Vicky",
                "hostUid": "demo-host",
            }
        ),
    }

    result = app.lambda_handler(event, None)

    assert result["statusCode"] == 201
    jar = json.loads(result["body"])
    assert jar["title"] == "December memories"
    assert jar["hostName"] == "Vicky"
    assert table.item == jar


def test_get_jar_returns_saved_jar(monkeypatch):
    saved_jar = {
        "jarId": "jar-123",
        "title": "December memories",
        "noteCount": Decimal("2"),
    }

    class FakeTable:
        def get_item(self, *, Key):
            assert Key == {"jarId": "jar-123"}
            return {"Item": saved_jar}

    monkeypatch.setattr(app, "jars_table", FakeTable())

    result = app.lambda_handler(
        {"httpMethod": "GET", "path": "/jars/jar-123"},
        None,
    )

    assert result["statusCode"] == 200
    assert json.loads(result["body"]) == {
        "jarId": "jar-123",
        "title": "December memories",
        "noteCount": 2,
    }


def test_create_jar_rejects_missing_required_fields():
    result = app.lambda_handler(
        {
            "httpMethod": "POST",
            "path": "/jars",
            "body": json.dumps({"title": "December memories"}),
        },
        None,
    )

    assert result["statusCode"] == 400
