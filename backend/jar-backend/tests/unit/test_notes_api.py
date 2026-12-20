import json


def seed_jar(tables, phase="door", unlock_date=""):
    jar = {
        "jarId": "jar-notes",
        "title": "Notes test",
        "hostName": "Owner",
        "hostUid": "owner",
        "joinCode": "NOTES123",
        "phase": phase,
        "unlockDate": unlock_date,
        "noteCount": 0,
        "createdAt": "2026-12-01T00:00:00+00:00",
    }
    tables["jars"].put_item(Item=jar)
    return jar


def add_member(tables, user_id, status="approved"):
    tables["members"].put_item(
        Item={
            "jarId": "jar-notes",
            "userId": user_id,
            "status": status,
            "displayName": user_id.title(),
        }
    )


def create_note(app, auth_event, user_id, content, **fields):
    return app.lambda_handler(
        auth_event(
            user_id,
            "POST",
            "/jars/jar-notes/notes",
            json.dumps({"content": content, **fields}),
        ),
        None,
    )


def test_approved_participants_create_notes_with_verified_author(
    app, tables, auth_event
):
    seed_jar(tables)
    add_member(tables, "writer")
    add_member(tables, "recipient")
    add_member(tables, "pending", status="pending")

    created = create_note(
        app,
        auth_event,
        "writer",
        "A secret memory",
        visibility="recipients",
        recipientIds=["recipient"],
    )
    pending = create_note(app, auth_event, "pending", "Not allowed")

    assert created["statusCode"] == 201
    note = json.loads(created["body"])
    assert note["authorId"] == "writer"
    assert note["content"] == "A secret memory"
    assert note["visibility"] == "recipients"
    assert note["recipientIds"] == ["recipient"]
    assert tables["jars"].items[("jar-notes",)]["noteCount"] == 1
    assert pending["statusCode"] == 403


def test_note_validation_rejects_long_content_and_unapproved_recipients(
    app, tables, auth_event
):
    seed_jar(tables)
    add_member(tables, "writer")
    too_long = create_note(app, auth_event, "writer", "x" * 2001)
    unknown_recipient = create_note(
        app,
        auth_event,
        "writer",
        "Private note",
        visibility="recipients",
        recipientIds=["unapproved"],
    )
    empty_recipients = create_note(
        app,
        auth_event,
        "writer",
        "Private note",
        visibility="recipients",
        recipientIds=[],
    )

    assert too_long["statusCode"] == 400
    assert unknown_recipient["statusCode"] == 400
    assert empty_recipients["statusCode"] == 400


def test_closed_jar_only_returns_authors_own_notes(
    app, tables, auth_event
):
    seed_jar(tables)
    add_member(tables, "writer")
    add_member(tables, "recipient")
    add_member(tables, "stranger")
    create_note(app, auth_event, "owner", "Everyone memory")
    create_note(
        app,
        auth_event,
        "writer",
        "Recipient memory",
        visibility="recipients",
        recipientIds=["recipient"],
    )

    owner_notes = app.lambda_handler(
        auth_event("owner", "GET", "/jars/jar-notes/notes"), None
    )
    recipient_notes = app.lambda_handler(
        auth_event("recipient", "GET", "/jars/jar-notes/notes"), None
    )
    stranger_notes = app.lambda_handler(
        auth_event("stranger", "GET", "/jars/jar-notes/notes"), None
    )

    assert [n["content"] for n in json.loads(owner_notes["body"])["notes"]] == [
        "Everyone memory"
    ]
    assert json.loads(recipient_notes["body"])["notes"] == []
    assert json.loads(stranger_notes["body"])["notes"] == []


def test_open_jar_applies_everyone_and_recipient_visibility(
    app, tables, auth_event
):
    jar = seed_jar(tables, phase="opened")
    add_member(tables, "writer")
    add_member(tables, "recipient")
    add_member(tables, "stranger")
    tables["notes"].put_item(
        Item={
            "noteId": "note-everyone",
            "jarId": jar["jarId"],
            "authorId": "owner",
            "content": "Everyone memory",
            "visibility": "everyone",
            "recipientIds": [],
            "createdAt": "2026-12-01T00:00:00+00:00",
        }
    )
    tables["notes"].put_item(
        Item={
            "noteId": "note-recipient",
            "jarId": jar["jarId"],
            "authorId": "writer",
            "content": "Recipient memory",
            "visibility": "recipients",
            "recipientIds": ["recipient"],
            "createdAt": "2026-12-02T00:00:00+00:00",
        }
    )

    recipient = app.lambda_handler(
        auth_event("recipient", "GET", "/jars/jar-notes/notes"), None
    )
    stranger = app.lambda_handler(
        auth_event("stranger", "GET", "/jars/jar-notes/notes"), None
    )
    recipient_notes = json.loads(recipient["body"])["notes"]

    assert recipient["statusCode"] == 200
    assert {note["content"] for note in recipient_notes} == {
        "Everyone memory",
        "Recipient memory",
    }
    assert all("authorId" not in note for note in recipient_notes)
    assert [
        note["content"] for note in json.loads(stranger["body"])["notes"]
    ] == ["Everyone memory"]


def test_only_author_can_edit_or_delete_notes_before_open(
    app, tables, auth_event
):
    seed_jar(tables)
    add_member(tables, "writer")
    created = create_note(app, auth_event, "writer", "Before edit")
    note_id = json.loads(created["body"])["noteId"]

    forbidden = app.lambda_handler(
        auth_event(
            "owner",
            "PUT",
            f"/notes/{note_id}",
            json.dumps({"content": "Owner edit"}),
        ),
        None,
    )
    updated = app.lambda_handler(
        auth_event(
            "writer",
            "PUT",
            f"/notes/{note_id}",
            json.dumps({"content": "After edit"}),
        ),
        None,
    )
    deleted = app.lambda_handler(
        auth_event("writer", "DELETE", f"/notes/{note_id}"), None
    )

    assert forbidden["statusCode"] == 403
    assert updated["statusCode"] == 200
    assert json.loads(updated["body"])["content"] == "After edit"
    assert deleted["statusCode"] == 200
    assert not tables["notes"].items
    assert tables["jars"].items[("jar-notes",)]["noteCount"] == 0


def test_notes_cannot_be_changed_after_open(app, tables, auth_event):
    seed_jar(tables, phase="opened")
    add_member(tables, "writer")
    created_note = {
        "noteId": "note-locked",
        "jarId": "jar-notes",
        "authorId": "writer",
        "content": "Locked note",
        "visibility": "everyone",
        "recipientIds": [],
        "createdAt": "2026-12-01T00:00:00+00:00",
    }
    tables["notes"].put_item(Item=created_note)

    update = app.lambda_handler(
        auth_event(
            "writer",
            "PUT",
            "/notes/note-locked",
            json.dumps({"content": "Too late"}),
        ),
        None,
    )
    delete = app.lambda_handler(
        auth_event("writer", "DELETE", "/notes/note-locked"), None
    )

    assert update["statusCode"] == 409
    assert delete["statusCode"] == 409
    assert tables["notes"].items[("note-locked",)]["content"] == "Locked note"
