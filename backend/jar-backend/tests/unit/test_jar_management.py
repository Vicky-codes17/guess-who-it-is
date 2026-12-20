import json


def seed_jar(tables, jar_id="jar-123", owner_id="owner"):
    jar = {
        "jarId": jar_id,
        "title": "December memories",
        "hostName": "Vicky",
        "hostUid": owner_id,
        "joinCode": "ABC12345",
        "phase": "door",
        "unlockDate": "",
        "noteCount": 0,
        "createdAt": "2025-01-01T00:00:00+00:00",
    }
    tables["jars"].put_item(Item=jar)
    tables["join_codes"].put_item(
        Item={"joinCode": jar["joinCode"], "jarId": jar_id}
    )
    return jar


def test_create_jar_uses_authenticated_owner_and_unique_join_code(
    app, tables, auth_event, monkeypatch
):
    tables["join_codes"].put_item(
        Item={"joinCode": "TAKEN123", "jarId": "another-jar"}
    )
    codes = iter(("TAKEN123", "UNIQUE12"))
    monkeypatch.setattr(app, "_new_join_code", lambda: next(codes))
    event = auth_event(
        "cognito-owner",
        "POST",
        "/jars",
        json.dumps(
            {
                "title": "December memories",
                "hostName": "Vicky",
                "hostUid": "forged-user-id",
            }
        ),
    )

    result = app.lambda_handler(event, None)

    assert result["statusCode"] == 201
    jar = json.loads(result["body"])
    assert jar["hostUid"] == "cognito-owner"
    assert jar["joinCode"] == "UNIQUE12"
    assert tables["jars"].items[(jar["jarId"],)] == jar
    assert tables["join_codes"].items[("UNIQUE12",)]["jarId"] == jar["jarId"]


def test_create_jar_validates_fields_and_date(app, auth_event):
    missing_title = app.lambda_handler(
        auth_event("owner", "POST", "/jars", json.dumps({"hostName": "Vicky"})),
        None,
    )
    invalid_date = app.lambda_handler(
        auth_event(
            "owner",
            "POST",
            "/jars",
            json.dumps(
                {"title": "Memories", "hostName": "Vicky", "unlockDate": "soon"}
            ),
        ),
        None,
    )

    assert missing_title["statusCode"] == 400
    assert invalid_date["statusCode"] == 400


def test_get_jar_hides_join_code_from_approved_members(
    app, tables, auth_event
):
    jar = seed_jar(tables)
    tables["members"].put_item(
        Item={
            "jarId": jar["jarId"],
            "userId": "member",
            "status": "approved",
            "displayName": "Friend",
        }
    )

    owner_result = app.lambda_handler(
        auth_event("owner", "GET", "/jars/jar-123"), None
    )
    member_result = app.lambda_handler(
        auth_event("member", "GET", "/jars/jar-123"), None
    )
    stranger_result = app.lambda_handler(
        auth_event("stranger", "GET", "/jars/jar-123"), None
    )

    assert owner_result["statusCode"] == 200
    assert json.loads(owner_result["body"])["joinCode"] == "ABC12345"
    assert member_result["statusCode"] == 200
    assert "joinCode" not in json.loads(member_result["body"])
    assert stranger_result["statusCode"] == 403


def test_list_user_jars_includes_owned_and_approved_memberships(
    app, tables, auth_event
):
    seed_jar(tables, jar_id="owned")
    member_jar = seed_jar(tables, jar_id="shared", owner_id="other-owner")
    tables["members"].put_item(
        Item={
            "jarId": member_jar["jarId"],
            "userId": "member",
            "status": "approved",
            "displayName": "Friend",
        }
    )
    tables["members"].put_item(
        Item={
            "jarId": member_jar["jarId"],
            "userId": "pending-user",
            "status": "pending",
        }
    )

    result = app.lambda_handler(
        auth_event("owner", "GET", "/users/owner/jars"), None
    )

    assert result["statusCode"] == 200
    jars = json.loads(result["body"])["jars"]
    assert {(jar["jarId"], jar["role"]) for jar in jars} == {
        ("owned", "owner")
    }
    member_result = app.lambda_handler(
        auth_event("member", "GET", "/users/member/jars"), None
    )
    assert [
        (jar["jarId"], jar["role"])
        for jar in json.loads(member_result["body"])["jars"]
    ] == [("shared", "member")]


def test_user_cannot_list_another_users_jars(app, auth_event):
    result = app.lambda_handler(
        auth_event("caller", "GET", "/users/another-user/jars"), None
    )

    assert result["statusCode"] == 403


def test_update_jar_is_owner_only_and_validates_body(
    app, tables, auth_event
):
    seed_jar(tables)
    denied = app.lambda_handler(
        auth_event(
            "not-owner",
            "PUT",
            "/jars/jar-123",
            json.dumps({"title": "Changed"}),
        ),
        None,
    )
    updated = app.lambda_handler(
        auth_event(
            "owner",
            "PUT",
            "/jars/jar-123",
            json.dumps({"title": "Updated jar", "unlockDate": "2026-12-31"}),
        ),
        None,
    )
    invalid = app.lambda_handler(
        auth_event(
            "owner",
            "PUT",
            "/jars/jar-123",
            json.dumps({"unlockDate": "not-a-date"}),
        ),
        None,
    )

    assert denied["statusCode"] == 403
    assert updated["statusCode"] == 200
    updated_jar = json.loads(updated["body"])
    assert updated_jar["title"] == "Updated jar"
    assert updated_jar["unlockDate"] == "2026-12-31"
    assert invalid["statusCode"] == 400


def test_delete_jar_removes_jar_join_code_and_members(
    app, tables, auth_event
):
    seed_jar(tables)
    tables["members"].put_item(
        Item={"jarId": "jar-123", "userId": "member", "status": "pending"}
    )
    denied = app.lambda_handler(
        auth_event("not-owner", "DELETE", "/jars/jar-123"), None
    )
    deleted = app.lambda_handler(
        auth_event("owner", "DELETE", "/jars/jar-123"), None
    )

    assert denied["statusCode"] == 403
    assert deleted["statusCode"] == 200
    assert not tables["jars"].items
    assert not tables["join_codes"].items
    assert not tables["members"].items
