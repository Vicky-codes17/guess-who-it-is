import json
from datetime import date


def seed_game(tables, unlock_date="2026-12-21", phase="door"):
    jar = {
        "jarId": "jar-game",
        "title": "Guessing game",
        "hostName": "Owner",
        "hostUid": "owner",
        "joinCode": "GAME1234",
        "phase": phase,
        "unlockDate": unlock_date,
        "noteCount": 2,
        "createdAt": "2026-12-01T00:00:00+00:00",
    }
    tables["jars"].put_item(Item=jar)
    for user_id in ("member", "recipient", "stranger"):
        tables["members"].put_item(
            Item={
                "jarId": jar["jarId"],
                "userId": user_id,
                "status": "approved",
                "displayName": user_id.title(),
            }
        )
    tables["notes"].put_item(
        Item={
            "noteId": "note-public",
            "jarId": jar["jarId"],
            "authorId": "owner",
            "content": "A public memory",
            "visibility": "everyone",
            "recipientIds": [],
            "createdAt": "2026-12-01T00:00:00+00:00",
        }
    )
    tables["notes"].put_item(
        Item={
            "noteId": "note-private",
            "jarId": jar["jarId"],
            "authorId": "member",
            "content": "A private memory",
            "visibility": "recipients",
            "recipientIds": ["recipient"],
            "createdAt": "2026-12-02T00:00:00+00:00",
        }
    )
    return jar


def test_jar_open_is_owner_only_and_enforces_unlock_date(
    app, tables, auth_event, monkeypatch
):
    seed_game(tables)
    monkeypatch.setattr(app, "_today_utc", lambda: date(2026, 12, 20))

    member_open = app.lambda_handler(
        auth_event("member", "POST", "/jars/jar-game/open"), None
    )
    early_open = app.lambda_handler(
        auth_event("owner", "POST", "/jars/jar-game/open"), None
    )
    results_before_open = app.lambda_handler(
        auth_event("member", "GET", "/jars/jar-game/results"), None
    )
    guess_before_open = app.lambda_handler(
        auth_event(
            "recipient",
            "POST",
            "/notes/note-public/guess",
            json.dumps({"guessedAuthorId": "owner"}),
        ),
        None,
    )
    monkeypatch.setattr(app, "_today_utc", lambda: date(2026, 12, 21))
    opened = app.lambda_handler(
        auth_event("owner", "POST", "/jars/jar-game/open"), None
    )

    assert member_open["statusCode"] == 403
    assert early_open["statusCode"] == 409
    assert results_before_open["statusCode"] == 409
    assert guess_before_open["statusCode"] == 409
    assert opened["statusCode"] == 200
    assert json.loads(opened["body"])["phase"] == "opened"


def test_guess_reveals_author_and_scores_once(
    app, tables, auth_event
):
    seed_game(tables, phase="opened")
    correct = app.lambda_handler(
        auth_event(
            "recipient",
            "POST",
            "/notes/note-public/guess",
            json.dumps({"guessedAuthorId": "owner"}),
        ),
        None,
    )
    duplicate = app.lambda_handler(
        auth_event(
            "recipient",
            "POST",
            "/notes/note-public/guess",
            json.dumps({"guessedAuthorId": "member"}),
        ),
        None,
    )

    assert correct["statusCode"] == 201
    assert json.loads(correct["body"]) == {
        "noteId": "note-public",
        "guessedAuthorId": "owner",
        "correct": True,
        "authorId": "owner",
        "points": 1,
        "score": 1,
    }
    assert duplicate["statusCode"] == 409


def test_note_recipients_cannot_guess_notes_not_shared_with_them(
    app, tables, auth_event
):
    seed_game(tables, phase="opened")

    denied = app.lambda_handler(
        auth_event(
            "stranger",
            "POST",
            "/notes/note-private/guess",
            json.dumps({"guessedAuthorId": "member"}),
        ),
        None,
    )
    bad_author = app.lambda_handler(
        auth_event(
            "recipient",
            "POST",
            "/notes/note-private/guess",
            json.dumps({"guessedAuthorId": "not-a-participant"}),
        ),
        None,
    )

    assert denied["statusCode"] == 404
    assert bad_author["statusCode"] == 400
    assert not tables["guesses"].items


def test_results_include_scores_and_reveal_only_after_each_guess(
    app, tables, auth_event
):
    seed_game(tables, phase="opened")
    guessed = app.lambda_handler(
        auth_event(
            "recipient",
            "POST",
            "/notes/note-private/guess",
            json.dumps({"guessedAuthorId": "member"}),
        ),
        None,
    )
    result = app.lambda_handler(
        auth_event("recipient", "GET", "/jars/jar-game/results"), None
    )
    stranger_result = app.lambda_handler(
        auth_event("stranger", "GET", "/jars/jar-game/results"), None
    )

    assert guessed["statusCode"] == 201
    payload = json.loads(result["body"])
    assert result["statusCode"] == 200
    assert {row["userId"]: row["score"] for row in payload["scores"]}[
        "recipient"
    ] == 1
    private_note = next(
        note for note in payload["notes"] if note["noteId"] == "note-private"
    )
    assert private_note["authorId"] == "member"
    assert private_note["guess"]["correct"] is True
    assert [
        note["noteId"] for note in json.loads(stranger_result["body"])["notes"]
    ] == ["note-public"]


def test_author_cannot_guess_own_note(app, tables, auth_event):
    seed_game(tables, phase="opened")

    own_guess = app.lambda_handler(
        auth_event(
            "owner",
            "POST",
            "/notes/note-public/guess",
            json.dumps({"guessedAuthorId": "owner"}),
        ),
        None,
    )

    assert own_guess["statusCode"] == 409
