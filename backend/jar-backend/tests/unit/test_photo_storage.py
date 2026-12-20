import json


class FakeS3:
    def __init__(self):
        self.uploads = []
        self.head_response = {}

    def generate_presigned_post(self, **kwargs):
        self.uploads.append(kwargs)
        return {
            "url": "https://private-bucket.s3.amazonaws.com/",
            "fields": {"key": kwargs["Key"], "Content-Type": "image/jpeg"},
        }

    def head_object(self, **kwargs):
        return self.head_response

    def generate_presigned_url(self, operation, *, Params, ExpiresIn):
        return f"https://signed.example/{Params['Key']}?expires={ExpiresIn}"


def test_photo_upload_is_private_and_requires_note_author(
    app, tables, auth_event, monkeypatch
):
    jar = {
        "jarId": "jar-123",
        "title": "December memories",
        "hostUid": "owner",
        "hostName": "Vicky",
        "phase": "door",
    }
    tables["jars"].put_item(Item=jar)
    tables["members"].put_item(
        Item={"jarId": "jar-123", "userId": "author", "status": "approved"}
    )
    tables["notes"].put_item(
        Item={
            "noteId": "note-123",
            "jarId": "jar-123",
            "authorId": "author",
            "visibility": "everyone",
            "recipientIds": [],
            "content": "A winter memory",
            "createdAt": "2026-12-01T00:00:00+00:00",
        }
    )
    s3 = FakeS3()
    monkeypatch.setattr(app, "s3_client", s3)
    monkeypatch.setattr(app, "PHOTOS_BUCKET", "private-photos")

    denied = app.lambda_handler(
        auth_event(
            "intruder",
            "POST",
            "/notes/note-123/photo-upload",
            json.dumps({"contentType": "image/jpeg", "contentLength": 1200}),
        ),
        None,
    )
    authorized = app.lambda_handler(
        auth_event(
            "author",
            "POST",
            "/notes/note-123/photo-upload",
            json.dumps({"contentType": "image/jpeg", "contentLength": 1200}),
        ),
        None,
    )

    assert denied["statusCode"] == 403
    assert len(s3.uploads) == 1
    assert authorized["statusCode"] == 201
    assert "url" in json.loads(authorized["body"])
    assert tables["notes"].items[("note-123",)]["pendingPhotoKey"].startswith(
        "jars/jar-123/notes/note-123/"
    )


def test_photo_must_be_uploaded_before_it_can_be_attached_or_read(
    app, tables, auth_event, monkeypatch
):
    jar = {
        "jarId": "jar-123",
        "title": "December memories",
        "hostUid": "owner",
        "hostName": "Vicky",
        "phase": "door",
    }
    tables["jars"].put_item(Item=jar)
    tables["members"].put_item(
        Item={"jarId": "jar-123", "userId": "author", "status": "approved"}
    )
    tables["notes"].put_item(
        Item={
            "noteId": "note-123",
            "jarId": "jar-123",
            "authorId": "author",
            "visibility": "everyone",
            "recipientIds": [],
            "content": "A winter memory",
            "createdAt": "2026-12-01T00:00:00+00:00",
            "pendingPhotoKey": "jars/jar-123/notes/note-123/photo",
            "pendingPhotoSize": 1200,
            "pendingPhotoContentType": "image/jpeg",
        }
    )
    s3 = FakeS3()
    s3.head_response = {"ContentLength": 1200, "ContentType": "image/jpeg"}
    monkeypatch.setattr(app, "s3_client", s3)
    monkeypatch.setattr(app, "PHOTOS_BUCKET", "private-photos")

    finalized = app.lambda_handler(
        auth_event("author", "POST", "/notes/note-123/photo", "{}"), None
    )
    hidden_from_other_users = app.lambda_handler(
        auth_event("friend", "GET", "/notes/note-123/photo-url"), None
    )
    opened_photo = app.lambda_handler(
        auth_event("author", "GET", "/notes/note-123/photo-url"), None
    )

    assert finalized["statusCode"] == 200
    assert json.loads(finalized["body"])["hasPhoto"] is True
    assert hidden_from_other_users["statusCode"] == 403
    assert opened_photo["statusCode"] == 200
    assert json.loads(opened_photo["body"])["url"].startswith("https://signed.example/")
