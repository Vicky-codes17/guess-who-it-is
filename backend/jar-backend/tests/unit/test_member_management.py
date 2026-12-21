import json


def seed_jar(tables):
    jar = {
        "jarId": "jar-123",
        "title": "December memories",
        "hostName": "Vicky",
        "hostUid": "owner",
        "joinCode": "ABC12345",
        "phase": "door",
        "unlockDate": "",
        "noteCount": 0,
        "createdAt": "2025-01-01T00:00:00+00:00",
    }
    tables["jars"].put_item(Item=jar)
    tables["join_codes"].put_item(
        Item={"joinCode": jar["joinCode"], "jarId": jar["jarId"]}
    )
    return jar


def request_join(app, auth_event, jar_id="jar-123", user_id="friend"):
    return app.lambda_handler(
        auth_event(
            user_id,
            "POST",
            f"/jars/{jar_id}/join",
            json.dumps({"joinCode": "ABC12345"}),
            name="Friendly Name",
        ),
        None,
    )


def test_join_request_uses_verified_identity_and_resumes_pending_request(
    app, tables, auth_event
):
    seed_jar(tables)

    requested = request_join(app, auth_event)
    duplicate = request_join(app, auth_event)

    assert requested["statusCode"] == 201
    member = json.loads(requested["body"])
    assert member["userId"] == "friend"
    assert member["displayName"] == "Friendly Name"
    assert member["status"] == "pending"
    assert duplicate["statusCode"] == 200
    assert json.loads(duplicate["body"]) == member


def test_join_request_resumes_existing_approved_membership(
    app, tables, auth_event
):
    seed_jar(tables)
    request_join(app, auth_event)
    tables["members"].update_item(
        Key={"jarId": "jar-123", "userId": "friend"},
        UpdateExpression="SET #status = :approved",
        ExpressionAttributeNames={"#status": "status"},
        ExpressionAttributeValues={":approved": "approved"},
    )

    resumed = request_join(app, auth_event)

    assert resumed["statusCode"] == 200
    assert json.loads(resumed["body"])["status"] == "approved"


def test_join_request_requires_a_matching_join_code(app, tables, auth_event):
    seed_jar(tables)
    event = auth_event(
        "friend",
        "POST",
        "/jars/jar-123/join",
        json.dumps({"joinCode": "WRONG123"}),
    )

    result = app.lambda_handler(event, None)

    assert result["statusCode"] == 404
    assert not tables["members"].items


def test_join_request_can_resolve_a_join_code_without_a_jar_id(
    app, tables, auth_event
):
    seed_jar(tables)
    result = app.lambda_handler(
        auth_event(
            "friend",
            "POST",
            "/join",
            json.dumps({"joinCode": "abc12345", "greeting": "Brought cocoa!"}),
            name="Friendly Name",
        ),
        None,
    )

    assert result["statusCode"] == 201
    member = json.loads(result["body"])
    assert member["jarId"] == "jar-123"
    assert member["greeting"] == "Brought cocoa!"


def test_member_can_check_only_their_own_request_status(app, tables, auth_event):
    seed_jar(tables)
    request_join(app, auth_event)

    own_status = app.lambda_handler(
        auth_event("friend", "GET", "/jars/jar-123/membership"), None
    )
    another_users_status = app.lambda_handler(
        auth_event("stranger", "GET", "/jars/jar-123/membership"), None
    )

    assert own_status["statusCode"] == 200
    assert json.loads(own_status["body"])["membership"]["status"] == "pending"
    assert another_users_status["statusCode"] == 404


def test_owner_can_review_request_and_member_can_list_after_approval(
    app, tables, auth_event
):
    seed_jar(tables)
    request_join(app, auth_event)

    reviewed = app.lambda_handler(
        auth_event(
            "owner",
            "PUT",
            "/jars/jar-123/members/friend",
            json.dumps({"status": "approved"}),
        ),
        None,
    )
    members = app.lambda_handler(
        auth_event("friend", "GET", "/jars/jar-123/members"), None
    )

    assert reviewed["statusCode"] == 200
    assert json.loads(reviewed["body"])["status"] == "approved"
    assert json.loads(members["body"])["members"] == [
        {
            "userId": "friend",
            "displayName": "Friendly Name",
            "joinedAt": json.loads(reviewed["body"])["reviewedAt"],
        }
    ]


def test_only_owner_can_review_pending_requests(app, tables, auth_event):
    seed_jar(tables)
    request_join(app, auth_event)
    forbidden = app.lambda_handler(
        auth_event(
            "stranger",
            "PUT",
            "/jars/jar-123/members/friend",
            json.dumps({"status": "approved"}),
        ),
        None,
    )
    owner_requests = app.lambda_handler(
        auth_event("owner", "GET", "/jars/jar-123/requests"), None
    )
    stranger_requests = app.lambda_handler(
        auth_event("stranger", "GET", "/jars/jar-123/requests"), None
    )
    invalid_status = app.lambda_handler(
        auth_event(
            "owner",
            "PUT",
            "/jars/jar-123/members/friend",
            json.dumps({"status": ["approved"]}),
        ),
        None,
    )

    assert forbidden["statusCode"] == 403
    assert len(json.loads(owner_requests["body"])["requests"]) == 1
    assert stranger_requests["statusCode"] == 403
    assert invalid_status["statusCode"] == 400
    assert tables["members"].items[("jar-123", "friend")]["status"] == "pending"


def test_owner_can_reject_and_rejected_user_can_request_again(
    app, tables, auth_event
):
    seed_jar(tables)
    request_join(app, auth_event)
    rejected = app.lambda_handler(
        auth_event(
            "owner",
            "PUT",
            "/jars/jar-123/members/friend",
            json.dumps({"status": "rejected"}),
        ),
        None,
    )
    retry = request_join(app, auth_event)

    assert rejected["statusCode"] == 200
    assert json.loads(rejected["body"])["status"] == "rejected"
    assert retry["statusCode"] == 201
    assert tables["members"].items[("jar-123", "friend")]["status"] == "pending"


def test_duplicate_approval_conflicts_after_first_review(
    app, tables, auth_event
):
    seed_jar(tables)
    request_join(app, auth_event)
    review_event = auth_event(
        "owner",
        "PUT",
        "/jars/jar-123/members/friend",
        json.dumps({"status": "approved"}),
    )

    first = app.lambda_handler(review_event, None)
    second = app.lambda_handler(review_event, None)

    assert first["statusCode"] == 200
    assert second["statusCode"] == 409
