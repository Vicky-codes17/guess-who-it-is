import json
import logging
import os
import re
import secrets
import string
import uuid
from datetime import date, datetime, timezone
from decimal import Decimal

import boto3
from boto3.dynamodb.conditions import Key
from boto3.dynamodb.types import TypeSerializer
from botocore.exceptions import BotoCoreError, ClientError

DYNAMODB_ENDPOINT = os.environ.get("DYNAMODB_ENDPOINT") or None
JARS_TABLE = os.environ.get("JARS_TABLE", "Jars")
JOIN_CODES_TABLE = os.environ.get("JOIN_CODES_TABLE", "JoinCodes")
MEMBERS_TABLE = os.environ.get("MEMBERS_TABLE", "Members")
NOTES_TABLE = os.environ.get("NOTES_TABLE", "Notes")
GUESSES_TABLE = os.environ.get("GUESSES_TABLE", "Guesses")
PHOTOS_BUCKET = os.environ.get("PHOTOS_BUCKET", "")
WEB_ORIGIN = os.environ.get("WEB_ORIGIN", "http://localhost:3000")
MAX_NOTE_LENGTH = 2000
MAX_PHOTO_BYTES = 5 * 1024 * 1024
MAX_PHOTO_CAPTION_LENGTH = 80
PHOTO_CONTENT_TYPES = {"image/jpeg", "image/png", "image/webp"}
REGION = os.environ.get("AWS_REGION") or os.environ.get(
    "AWS_DEFAULT_REGION", "ap-south-1"
)

logger = logging.getLogger(__name__)
type_serializer = TypeSerializer()


def _local_test_mode_enabled(environ):
    return (
        environ.get("LOCAL_TEST_MODE", "false").lower() == "true"
        and bool(environ.get("DYNAMODB_ENDPOINT"))
        and environ.get("AWS_SAM_LOCAL", "").lower() == "true"
    )


LOCAL_TEST_MODE = _local_test_mode_enabled(os.environ)

resource_options = {
    "region_name": REGION,
    "endpoint_url": DYNAMODB_ENDPOINT,
}
if DYNAMODB_ENDPOINT:
    resource_options.update(
        aws_access_key_id=os.environ.get("AWS_ACCESS_KEY_ID", "local"),
        aws_secret_access_key=os.environ.get("AWS_SECRET_ACCESS_KEY", "local"),
    )

try:
    dynamodb = boto3.resource("dynamodb", **resource_options)
    dynamodb_client = boto3.client("dynamodb", **resource_options)
    s3_client = boto3.client("s3", region_name=REGION)
    jars_table = dynamodb.Table(JARS_TABLE)
    join_codes_table = dynamodb.Table(JOIN_CODES_TABLE)
    members_table = dynamodb.Table(MEMBERS_TABLE)
    notes_table = dynamodb.Table(NOTES_TABLE)
    guesses_table = dynamodb.Table(GUESSES_TABLE)
except (BotoCoreError, ClientError):
    logger.exception("Could not initialize DynamoDB tables")
    raise


def json_default(value):
    if isinstance(value, Decimal):
        return int(value) if value == value.to_integral_value() else float(value)
    raise TypeError(f"Object of type {type(value).__name__} is not JSON serializable")


def response(status_code, body):
    return {
        "statusCode": status_code,
        "headers": {
            "Content-Type": "application/json",
            "Access-Control-Allow-Origin": WEB_ORIGIN,
            "Access-Control-Allow-Headers": "Authorization,Content-Type",
            "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS",
            "Vary": "Origin",
        },
        "body": json.dumps(body, default=json_default),
    }


def _client_error_code(error):
    return error.response.get("Error", {}).get("Code")


def _request_body(event):
    try:
        body = json.loads(event.get("body") or "{}")
    except json.JSONDecodeError:
        return None, response(400, {"message": "Invalid JSON body"})
    if not isinstance(body, dict):
        return None, response(400, {"message": "Request body must be a JSON object"})
    return body, None


def _user_claims(event):
    request_context = event.get("requestContext") or {}
    authorizer = request_context.get("authorizer") or {}
    claims = authorizer.get("claims") or {}
    if not claims:
        claims = (authorizer.get("jwt") or {}).get("claims") or {}
    return claims


def _user_id(event):
    claims = _user_claims(event)
    user_id = claims.get("sub")
    if isinstance(user_id, str) and user_id:
        return user_id

    if LOCAL_TEST_MODE:
        headers = event.get("headers") or {}
        local_user_id = headers.get("x-local-user-id") or headers.get(
            "X-Local-User-Id"
        )
        if isinstance(local_user_id, str) and local_user_id.strip():
            return local_user_id.strip()
        return "local-test-user"
    return None


def _display_name(event, user_id):
    claims = _user_claims(event)
    name = claims.get("name") or claims.get("preferred_username")
    return name.strip() if isinstance(name, str) and name.strip() else user_id


def _valid_unlock_date(value):
    if not isinstance(value, str):
        return False
    if not value:
        return True
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", value):
        return False
    try:
        date.fromisoformat(value)
        return True
    except ValueError:
        return False


def _get_jar(jar_id):
    result = jars_table.get_item(Key={"jarId": jar_id})
    return result.get("Item")


def _get_member(jar_id, user_id):
    result = members_table.get_item(Key={"jarId": jar_id, "userId": user_id})
    return result.get("Item")


def _query_all(table, **kwargs):
    items = []
    query = dict(kwargs)
    while True:
        result = table.query(**query)
        items.extend(result.get("Items", []))
        last_key = result.get("LastEvaluatedKey")
        if not last_key:
            return items
        query["ExclusiveStartKey"] = last_key


def _can_view_jar(jar, user_id):
    if jar.get("hostUid") == user_id:
        return True
    member = _get_member(jar["jarId"], user_id)
    return bool(member and member.get("status") == "approved")


def _is_approved_participant(jar, user_id):
    return _can_view_jar(jar, user_id)


def _approved_participants(jar):
    participants = {
        jar["hostUid"]: jar.get("hostName") or jar["hostUid"],
    }
    members = _query_all(
        members_table,
        KeyConditionExpression=Key("jarId").eq(jar["jarId"]),
    )
    for member in members:
        if member.get("status") == "approved":
            participants[member["userId"]] = member.get(
                "displayName", member["userId"]
            )
    return participants


def _serialize_item(item):
    return {key: type_serializer.serialize(value) for key, value in item.items()}


def _serialize_values(values):
    return {key: type_serializer.serialize(value) for key, value in values.items()}


def _transact_write(items):
    dynamodb_client.transact_write_items(TransactItems=items)


def _today_utc():
    return datetime.now(timezone.utc).date()


def _new_join_code():
    alphabet = string.ascii_uppercase + string.digits
    return "".join(secrets.choice(alphabet) for _ in range(8))


def _create_jar(event, user_id):
    body, error = _request_body(event)
    if error:
        return error

    title = body.get("title")
    host_name = body.get("hostName")
    if not all(
        isinstance(value, str) and value.strip()
        for value in (title, host_name)
    ):
        return response(400, {"message": "title and hostName are required"})
    title = title.strip()
    host_name = host_name.strip()
    if len(title) > 80 or len(host_name) > 40:
        return response(400, {"message": "title or hostName exceeds the allowed length"})

    unlock_date = body.get("unlockDate", "")
    if not _valid_unlock_date(unlock_date):
        return response(400, {"message": "unlockDate must be a valid YYYY-MM-DD date"})

    jar = {
        "jarId": str(uuid.uuid4()),
        "title": title,
        "hostName": host_name,
        "hostUid": user_id,
        "phase": "door",
        "unlockDate": unlock_date,
        "noteCount": 0,
        "createdAt": datetime.now(timezone.utc).isoformat(),
    }

    for _ in range(10):
        join_code = _new_join_code()
        try:
            join_codes_table.put_item(
                Item={"joinCode": join_code, "jarId": jar["jarId"]},
                ConditionExpression="attribute_not_exists(joinCode)",
            )
        except ClientError as error:
            if _client_error_code(error) == "ConditionalCheckFailedException":
                continue
            logger.exception("Could not reserve a join code")
            return response(500, {"message": "Could not create jar"})
        except BotoCoreError:
            logger.exception("Could not reserve a join code")
            return response(500, {"message": "Could not create jar"})

        jar["joinCode"] = join_code
        try:
            jars_table.put_item(
                Item=jar,
                ConditionExpression="attribute_not_exists(jarId)",
            )
        except (BotoCoreError, ClientError):
            logger.exception("Could not save jar")
            try:
                join_codes_table.delete_item(
                    Key={"joinCode": join_code},
                    ConditionExpression="jarId = :jarId",
                    ExpressionAttributeValues={":jarId": jar["jarId"]},
                )
            except (BotoCoreError, ClientError):
                logger.exception("Could not release reserved join code %s", join_code)
            return response(500, {"message": "Could not create jar"})
        return response(201, jar)

    logger.error("Could not generate an unused join code after 10 attempts")
    return response(503, {"message": "Could not allocate a join code; try again"})


def _get_jar_response(jar_id, user_id):
    try:
        jar = _get_jar(jar_id)
        if not jar:
            return response(404, {"message": "Jar not found"})
        if not _can_view_jar(jar, user_id):
            return response(403, {"message": "You are not allowed to view this jar"})
        if jar.get("hostUid") != user_id:
            jar = {key: value for key, value in jar.items() if key != "joinCode"}
        return response(200, jar)
    except (BotoCoreError, ClientError):
        logger.exception("Could not load jar %s", jar_id)
        return response(500, {"message": "Could not load jar"})


def _list_user_jars(user_id, requested_user_id):
    if requested_user_id != user_id:
        return response(403, {"message": "You can only list your own jars"})
    try:
        owned = _query_all(
            jars_table,
            IndexName="HostUidIndex",
            KeyConditionExpression=Key("hostUid").eq(user_id),
        )
        memberships = _query_all(
            members_table,
            IndexName="ByUserIdIndex",
            KeyConditionExpression=Key("userId").eq(user_id),
        )
        jars = {}
        for jar in owned:
            public_jar = {
                key: value for key, value in jar.items()
                if key != "hostUid"
            }
            public_jar["role"] = "owner"
            jars[jar["jarId"]] = public_jar

        for membership in memberships:
            if membership.get("status") != "approved":
                continue
            jar_id = membership["jarId"]
            if jar_id in jars:
                continue
            jar = _get_jar(jar_id)
            if jar:
                public_jar = {
                    key: value for key, value in jar.items()
                    if key not in {"joinCode", "hostUid"}
                }
                public_jar["role"] = "member"
                jars[jar_id] = public_jar
        return response(200, {"jars": list(jars.values())})
    except (BotoCoreError, ClientError):
        logger.exception("Could not list jars for user %s", user_id)
        return response(500, {"message": "Could not list jars"})


def _update_jar(jar_id, user_id, event):
    body, error = _request_body(event)
    if error:
        return error
    updates = {}
    if "title" in body:
        title = body["title"]
        if not isinstance(title, str) or not title.strip() or len(title.strip()) > 80:
            return response(400, {"message": "title must contain 1 to 80 characters"})
        updates["title"] = title.strip()
    if "unlockDate" in body:
        unlock_date = body["unlockDate"]
        if not _valid_unlock_date(unlock_date):
            return response(400, {"message": "unlockDate must be a valid YYYY-MM-DD date"})
        updates["unlockDate"] = unlock_date
    if not updates:
        return response(400, {"message": "At least one updatable field is required"})

    try:
        jar = _get_jar(jar_id)
        if not jar:
            return response(404, {"message": "Jar not found"})
        if jar.get("hostUid") != user_id:
            return response(403, {"message": "Only the jar owner can update it"})

        updates["updatedAt"] = datetime.now(timezone.utc).isoformat()
        names = {f"#{name}": name for name in updates}
        values = {f":{name}": value for name, value in updates.items()}
        expression = "SET " + ", ".join(
            f"#{name} = :{name}" for name in updates
        )
        result = jars_table.update_item(
            Key={"jarId": jar_id},
            UpdateExpression=expression,
            ConditionExpression="hostUid = :owner",
            ExpressionAttributeNames=names,
            ExpressionAttributeValues={**values, ":owner": user_id},
            ReturnValues="ALL_NEW",
        )
        return response(200, result["Attributes"])
    except ClientError as error:
        if _client_error_code(error) == "ConditionalCheckFailedException":
            return response(404, {"message": "Jar not found"})
        logger.exception("Could not update jar %s", jar_id)
        return response(500, {"message": "Could not update jar"})
    except BotoCoreError:
        logger.exception("Could not update jar %s", jar_id)
        return response(500, {"message": "Could not update jar"})


def _delete_jar(jar_id, user_id):
    try:
        jar = _get_jar(jar_id)
        if not jar:
            return response(404, {"message": "Jar not found"})
        if jar.get("hostUid") != user_id:
            return response(403, {"message": "Only the jar owner can delete it"})

        jars_table.delete_item(
            Key={"jarId": jar_id},
            ConditionExpression="hostUid = :owner",
            ExpressionAttributeValues={":owner": user_id},
        )
        join_codes_table.delete_item(
            Key={"joinCode": jar["joinCode"]},
            ConditionExpression="jarId = :jarId",
            ExpressionAttributeValues={":jarId": jar_id},
        )
        for member in _query_all(
            members_table,
            KeyConditionExpression=Key("jarId").eq(jar_id),
        ):
            members_table.delete_item(
                Key={"jarId": jar_id, "userId": member["userId"]}
            )
        for guess in _query_all(
            guesses_table,
            KeyConditionExpression=Key("jarId").eq(jar_id),
        ):
            guesses_table.delete_item(
                Key={"jarId": jar_id, "guessKey": guess["guessKey"]}
            )
        for note in _query_all(
            notes_table,
            IndexName="ByJarIdIndex",
            KeyConditionExpression=Key("jarId").eq(jar_id),
        ):
            notes_table.delete_item(Key={"noteId": note["noteId"]})
        return response(200, {"message": "Jar deleted", "jarId": jar_id})
    except ClientError as error:
        if _client_error_code(error) == "ConditionalCheckFailedException":
            return response(404, {"message": "Jar not found"})
        logger.exception("Could not delete jar %s", jar_id)
        return response(500, {"message": "Could not delete jar"})
    except BotoCoreError:
        logger.exception("Could not delete jar %s", jar_id)
        return response(500, {"message": "Could not delete jar"})


def _join_jar(jar_id, user_id, event):
    body, error = _request_body(event)
    if error:
        return error
    join_code = body.get("joinCode")
    if not isinstance(join_code, str) or not join_code.strip():
        return response(400, {"message": "joinCode is required"})
    join_code = join_code.strip().upper()
    greeting = body.get("greeting", "")
    if not isinstance(greeting, str) or len(greeting.strip()) > 80:
        return response(400, {"message": "greeting must be at most 80 characters"})

    try:
        code_result = join_codes_table.get_item(Key={"joinCode": join_code})
        code_record = code_result.get("Item")
        if not code_record or code_record.get("jarId") != jar_id:
            return response(404, {"message": "Invalid join code for this jar"})
        jar = _get_jar(jar_id)
        if not jar:
            return response(404, {"message": "Jar not found"})
        if jar.get("hostUid") == user_id:
            return response(409, {"message": "Jar owner cannot request membership"})

        existing_member = _get_member(jar_id, user_id)
        if existing_member and existing_member.get("status") in {"pending", "approved"}:
            return response(200, existing_member)

        member = {
            "jarId": jar_id,
            "userId": user_id,
            "status": "pending",
            "displayName": _display_name(event, user_id),
            "requestedAt": datetime.now(timezone.utc).isoformat(),
        }
        if greeting.strip():
            member["greeting"] = greeting.strip()
        members_table.put_item(
            Item=member,
            ConditionExpression="attribute_not_exists(userId) OR #status = :rejected",
            ExpressionAttributeNames={"#status": "status"},
            ExpressionAttributeValues={":rejected": "rejected"},
        )
        return response(201, member)
    except ClientError as error:
        if _client_error_code(error) == "ConditionalCheckFailedException":
            existing_member = _get_member(jar_id, user_id)
            if existing_member and existing_member.get("status") in {
                "pending",
                "approved",
            }:
                return response(200, existing_member)
            return response(409, {"message": "A membership request already exists"})
        logger.exception("Could not create membership request for jar %s", jar_id)
        return response(500, {"message": "Could not request membership"})
    except BotoCoreError:
        logger.exception("Could not create membership request for jar %s", jar_id)
        return response(500, {"message": "Could not request membership"})


def _join_by_code(user_id, event):
    body, error = _request_body(event)
    if error:
        return error
    join_code = body.get("joinCode")
    if not isinstance(join_code, str) or not join_code.strip():
        return response(400, {"message": "joinCode is required"})

    try:
        result = join_codes_table.get_item(
            Key={"joinCode": join_code.strip().upper()}
        )
        code_record = result.get("Item")
        if not code_record:
            return response(404, {"message": "Invalid join code"})
        return _join_jar(code_record["jarId"], user_id, event)
    except (BotoCoreError, ClientError):
        logger.exception("Could not find jar for join code")
        return response(500, {"message": "Could not request membership"})


def _get_own_membership(jar_id, user_id):
    try:
        member = _get_member(jar_id, user_id)
        if not member:
            return response(404, {"message": "Membership request not found"})
        jar = _get_jar(jar_id)
        if not jar:
            return response(404, {"message": "Jar not found"})
        return response(
            200,
            {
                "membership": member,
                "jar": {
                    "jarId": jar["jarId"],
                    "title": jar["title"],
                    "hostName": jar["hostName"],
                    "phase": jar["phase"],
                    "unlockDate": jar.get("unlockDate", ""),
                    "noteCount": jar.get("noteCount", 0),
                    "createdAt": jar.get("createdAt"),
                },
            },
        )
    except (BotoCoreError, ClientError):
        logger.exception("Could not load membership for jar %s", jar_id)
        return response(500, {"message": "Could not load membership"})


def _list_members(jar_id, user_id, include_host=False):
    try:
        jar = _get_jar(jar_id)
        if not jar:
            return response(404, {"message": "Jar not found"})
        if not _can_view_jar(jar, user_id):
            return response(403, {"message": "You are not allowed to view members"})
        members = _query_all(
            members_table,
            KeyConditionExpression=Key("jarId").eq(jar_id),
        )
        approved = [
            {
                "userId": member["userId"],
                "displayName": member.get("displayName", member["userId"]),
                "joinedAt": member.get("reviewedAt", member.get("requestedAt")),
                **({"greeting": member["greeting"]} if member.get("greeting") else {}),
            }
            for member in members
            if member.get("status") == "approved"
        ]
        if include_host:
            approved.insert(
                0,
                {
                    "userId": jar["hostUid"],
                    "displayName": jar.get("hostName", jar["hostUid"]),
                    "joinedAt": jar.get("createdAt"),
                    "status": "approved",
                    "role": "owner",
                },
            )
        return response(200, {"members": approved})
    except (BotoCoreError, ClientError):
        logger.exception("Could not list members for jar %s", jar_id)
        return response(500, {"message": "Could not list members"})


def _list_join_requests(jar_id, user_id):
    try:
        jar = _get_jar(jar_id)
        if not jar:
            return response(404, {"message": "Jar not found"})
        if jar.get("hostUid") != user_id:
            return response(403, {"message": "Only the jar owner can view requests"})
        members = _query_all(
            members_table,
            KeyConditionExpression=Key("jarId").eq(jar_id),
        )
        pending = [
            member for member in members if member.get("status") == "pending"
        ]
        return response(200, {"requests": pending})
    except (BotoCoreError, ClientError):
        logger.exception("Could not list join requests for jar %s", jar_id)
        return response(500, {"message": "Could not list join requests"})


def _review_member(jar_id, member_id, user_id, event):
    body, error = _request_body(event)
    if error:
        return error
    status = body.get("status")
    if not isinstance(status, str) or status not in {"approved", "rejected"}:
        return response(400, {"message": "status must be approved or rejected"})

    try:
        jar = _get_jar(jar_id)
        if not jar:
            return response(404, {"message": "Jar not found"})
        if jar.get("hostUid") != user_id:
            return response(403, {"message": "Only the jar owner can review requests"})
        reviewed_at = datetime.now(timezone.utc).isoformat()
        result = members_table.update_item(
            Key={"jarId": jar_id, "userId": member_id},
            UpdateExpression="SET #status = :status, reviewedAt = :reviewedAt",
            ConditionExpression="#status = :pending",
            ExpressionAttributeNames={"#status": "status"},
            ExpressionAttributeValues={
                ":status": status,
                ":pending": "pending",
                ":reviewedAt": reviewed_at,
            },
            ReturnValues="ALL_NEW",
        )
        return response(200, result["Attributes"])
    except ClientError as error:
        if _client_error_code(error) == "ConditionalCheckFailedException":
            return response(409, {"message": "No pending request exists for this user"})
        logger.exception("Could not review member %s for jar %s", member_id, jar_id)
        return response(500, {"message": "Could not review membership request"})
    except BotoCoreError:
        logger.exception("Could not review member %s for jar %s", member_id, jar_id)
        return response(500, {"message": "Could not review membership request"})


def _validate_note_fields(body, jar, existing=None):
    allowed_fields = {
        "content",
        "visibility",
        "recipientIds",
        "aboutName",
        "anonymous",
        "paperTint",
        "photoCaption",
    }
    if set(body) - allowed_fields:
        return None, response(400, {"message": "Request contains unsupported fields"})

    content = body.get("content", (existing or {}).get("content"))
    if not isinstance(content, str) or not content.strip():
        return None, response(400, {"message": "content is required"})
    content = content.strip()
    if len(content) > MAX_NOTE_LENGTH:
        return None, response(
            400,
            {"message": f"content must be at most {MAX_NOTE_LENGTH} characters"},
        )

    visibility = body.get("visibility", (existing or {}).get("visibility", "everyone"))
    if not isinstance(visibility, str) or visibility not in {
        "everyone",
        "recipients",
    }:
        return None, response(
            400, {"message": "visibility must be everyone or recipients"}
        )

    recipient_ids = body.get(
        "recipientIds", (existing or {}).get("recipientIds", [])
    )
    if visibility == "everyone":
        if "recipientIds" in body and recipient_ids:
            return None, response(
                400, {"message": "recipientIds can only be used with recipient visibility"}
            )
        recipient_ids = []
    else:
        if (
            not isinstance(recipient_ids, list)
            or not recipient_ids
            or len(recipient_ids) > 100
            or any(not isinstance(member_id, str) or not member_id for member_id in recipient_ids)
            or len(set(recipient_ids)) != len(recipient_ids)
        ):
            return None, response(
                400,
                {"message": "recipient visibility requires 1 to 100 unique recipientIds"},
            )
        try:
            allowed_recipients = set(_approved_participants(jar))
        except (BotoCoreError, ClientError):
            logger.exception("Could not validate recipients for jar %s", jar["jarId"])
            return None, response(500, {"message": "Could not validate recipients"})
        if not set(recipient_ids).issubset(allowed_recipients):
            return None, response(
                400, {"message": "Every recipient must be an approved jar participant"}
            )

    about_name = body.get("aboutName", (existing or {}).get("aboutName", "Everyone"))
    if not isinstance(about_name, str) or len(about_name.strip()) > 60:
        return None, response(400, {"message": "aboutName must be at most 60 characters"})
    about_name = about_name.strip() or "Everyone"

    anonymous = body.get("anonymous", (existing or {}).get("anonymous", False))
    if not isinstance(anonymous, bool):
        return None, response(400, {"message": "anonymous must be a boolean"})

    paper_tint = body.get("paperTint", (existing or {}).get("paperTint", "cream"))
    if not isinstance(paper_tint, str) or paper_tint not in {
        "cream",
        "warm",
        "honey",
        "blush",
    }:
        return None, response(400, {"message": "paperTint is invalid"})

    photo_caption = body.get(
        "photoCaption", (existing or {}).get("photoCaption", "")
    )
    if (
        not isinstance(photo_caption, str)
        or len(photo_caption.strip()) > MAX_PHOTO_CAPTION_LENGTH
    ):
        return None, response(
            400,
            {"message": f"photoCaption must be at most {MAX_PHOTO_CAPTION_LENGTH} characters"},
        )

    return {
        "content": content,
        "visibility": visibility,
        "recipientIds": recipient_ids,
        "aboutName": about_name,
        "anonymous": anonymous,
        "paperTint": paper_tint,
        "photoCaption": photo_caption.strip(),
    }, None


def _note_is_visible(note, user_id):
    if note.get("authorId") == user_id:
        return True
    if note.get("visibility") == "everyone":
        return True
    return user_id in note.get("recipientIds", [])


def _public_note(note, user_id, guess=None):
    public = {
        "noteId": note["noteId"],
        "content": note["content"],
        "visibility": note["visibility"],
        "aboutName": note.get("aboutName", "Everyone"),
        "anonymous": note.get("anonymous", False),
        "paperTint": note.get("paperTint", "cream"),
        "hasPhoto": bool(note.get("photoKey")),
        "photoCaption": note.get("photoCaption", ""),
        "createdAt": note["createdAt"],
    }
    if note.get("updatedAt"):
        public["updatedAt"] = note["updatedAt"]
    is_author = note.get("authorId") == user_id
    public["isOwnNote"] = is_author
    if is_author:
        public["authorId"] = user_id
        if note.get("recipientIds"):
            public["recipientIds"] = note["recipientIds"]
    if guess:
        public["authorId"] = note["authorId"]
        public["guess"] = {
            "guessedAuthorId": guess["guessedAuthorId"],
            "correct": guess["correct"],
            "points": guess["points"],
        }
    return public


def _create_note(jar_id, user_id, event):
    body, error = _request_body(event)
    if error:
        return error

    try:
        jar = _get_jar(jar_id)
        if not jar:
            return response(404, {"message": "Jar not found"})
        if not _is_approved_participant(jar, user_id):
            return response(403, {"message": "Only approved participants can write notes"})
        if jar.get("phase") == "opened":
            return response(409, {"message": "Notes cannot be added after the jar opens"})

        fields, error = _validate_note_fields(body, jar)
        if error:
            return error
        note = {
            "noteId": str(uuid.uuid4()),
            "jarId": jar_id,
            "authorId": user_id,
            **fields,
            "createdAt": datetime.now(timezone.utc).isoformat(),
        }
        _transact_write(
            [
                {
                    "Put": {
                        "TableName": NOTES_TABLE,
                        "Item": _serialize_item(note),
                        "ConditionExpression": "attribute_not_exists(noteId)",
                    }
                },
                {
                    "Update": {
                        "TableName": JARS_TABLE,
                        "Key": {"jarId": {"S": jar_id}},
                        "UpdateExpression": "ADD #noteCount :one",
                        "ConditionExpression": "#phase = :door",
                        "ExpressionAttributeNames": {
                            "#noteCount": "noteCount",
                            "#phase": "phase",
                        },
                        "ExpressionAttributeValues": {
                            ":one": {"N": "1"},
                            ":door": {"S": "door"},
                        },
                    }
                },
            ]
        )
        return response(201, _public_note(note, user_id))
    except ClientError as error:
        if _client_error_code(error) in {
            "ConditionalCheckFailedException",
            "TransactionCanceledException",
        }:
            return response(409, {"message": "Jar state changed; retry the request"})
        logger.exception("Could not create note for jar %s", jar_id)
        return response(500, {"message": "Could not create note"})
    except BotoCoreError:
        logger.exception("Could not create note for jar %s", jar_id)
        return response(500, {"message": "Could not create note"})


def _list_notes(jar_id, user_id):
    try:
        jar = _get_jar(jar_id)
        if not jar:
            return response(404, {"message": "Jar not found"})
        if not _is_approved_participant(jar, user_id):
            return response(403, {"message": "Only approved participants can read notes"})

        notes = _query_all(
            notes_table,
            IndexName="ByJarIdIndex",
            KeyConditionExpression=Key("jarId").eq(jar_id),
        )
        opened = jar.get("phase") == "opened"
        visible_notes = [
            note
            for note in notes
            if (
                _note_is_visible(note, user_id)
                if opened
                else note.get("authorId") == user_id
            )
        ]
        own_guesses = {}
        if opened:
            own_guesses = {
                guess["noteId"]: guess
                for guess in _query_all(
                    guesses_table,
                    KeyConditionExpression=Key("jarId").eq(jar_id),
                )
                if guess.get("userId") == user_id
            }
        return response(
            200,
            {
                "notes": [
                    _public_note(note, user_id, own_guesses.get(note["noteId"]))
                    for note in visible_notes
                ]
            },
        )
    except (BotoCoreError, ClientError):
        logger.exception("Could not list notes for jar %s", jar_id)
        return response(500, {"message": "Could not list notes"})


def _update_note(note_id, user_id, event):
    body, error = _request_body(event)
    if error:
        return error
    if not body:
        return response(400, {"message": "At least one note field is required"})

    try:
        result = notes_table.get_item(Key={"noteId": note_id})
        note = result.get("Item")
        if not note:
            return response(404, {"message": "Note not found"})
        if note.get("authorId") != user_id:
            return response(403, {"message": "Only the note author can update it"})
        jar = _get_jar(note["jarId"])
        if not jar:
            return response(404, {"message": "Jar not found"})
        if jar.get("phase") == "opened":
            return response(409, {"message": "Notes cannot be changed after the jar opens"})
        if not _is_approved_participant(jar, user_id):
            return response(403, {"message": "Only approved participants can update notes"})

        fields, error = _validate_note_fields(body, jar, note)
        if error:
            return error
        fields["updatedAt"] = datetime.now(timezone.utc).isoformat()
        names = {
            "#content": "content",
            "#visibility": "visibility",
            "#recipientIds": "recipientIds",
            "#updatedAt": "updatedAt",
            "#phase": "phase",
        }
        values = {
            ":content": fields["content"],
            ":visibility": fields["visibility"],
            ":updatedAt": fields["updatedAt"],
            ":author": user_id,
            ":door": "door",
        }
        if fields["visibility"] == "recipients":
            values[":recipientIds"] = fields["recipientIds"]
            update_expression = (
                "SET #content = :content, #visibility = :visibility, "
                "#recipientIds = :recipientIds, #updatedAt = :updatedAt"
            )
        else:
            update_expression = (
                "SET #content = :content, #visibility = :visibility, "
                "#updatedAt = :updatedAt REMOVE #recipientIds"
            )
        _transact_write(
            [
                {
                    "Update": {
                        "TableName": NOTES_TABLE,
                        "Key": {"noteId": {"S": note_id}},
                        "UpdateExpression": update_expression,
                        "ConditionExpression": "authorId = :author",
                        "ExpressionAttributeNames": {
                            key: value
                            for key, value in names.items()
                            if key != "#phase"
                        },
                        "ExpressionAttributeValues": _serialize_values(
                            {
                                key: value
                                for key, value in values.items()
                                if key not in {":door"}
                            }
                        ),
                    }
                },
                {
                    "ConditionCheck": {
                        "TableName": JARS_TABLE,
                        "Key": {"jarId": {"S": note["jarId"]}},
                        "ConditionExpression": "#phase = :door",
                        "ExpressionAttributeNames": {"#phase": "phase"},
                        "ExpressionAttributeValues": {":door": {"S": "door"}},
                    }
                },
            ]
        )
        note.update(fields)
        return response(200, _public_note(note, user_id))
    except ClientError as error:
        if _client_error_code(error) in {
            "ConditionalCheckFailedException",
            "TransactionCanceledException",
        }:
            return response(409, {"message": "Jar state changed; retry the request"})
        logger.exception("Could not update note %s", note_id)
        return response(500, {"message": "Could not update note"})
    except BotoCoreError:
        logger.exception("Could not update note %s", note_id)
        return response(500, {"message": "Could not update note"})


def _delete_note(note_id, user_id):
    try:
        result = notes_table.get_item(Key={"noteId": note_id})
        note = result.get("Item")
        if not note:
            return response(404, {"message": "Note not found"})
        if note.get("authorId") != user_id:
            return response(403, {"message": "Only the note author can delete it"})
        jar = _get_jar(note["jarId"])
        if not jar:
            return response(404, {"message": "Jar not found"})
        if jar.get("phase") == "opened":
            return response(409, {"message": "Notes cannot be deleted after the jar opens"})
        if not _is_approved_participant(jar, user_id):
            return response(403, {"message": "Only approved participants can delete notes"})

        _transact_write(
            [
                {
                    "Delete": {
                        "TableName": NOTES_TABLE,
                        "Key": {"noteId": {"S": note_id}},
                        "ConditionExpression": "authorId = :author",
                        "ExpressionAttributeValues": {":author": {"S": user_id}},
                    }
                },
                {
                    "Update": {
                        "TableName": JARS_TABLE,
                        "Key": {"jarId": {"S": note["jarId"]}},
                        "UpdateExpression": "ADD #noteCount :minusOne",
                        "ConditionExpression": "#phase = :door AND #noteCount >= :one",
                        "ExpressionAttributeNames": {
                            "#noteCount": "noteCount",
                            "#phase": "phase",
                        },
                        "ExpressionAttributeValues": {
                            ":minusOne": {"N": "-1"},
                            ":one": {"N": "1"},
                            ":door": {"S": "door"},
                        },
                    }
                },
            ]
        )
        return response(200, {"message": "Note deleted", "noteId": note_id})
    except ClientError as error:
        if _client_error_code(error) in {
            "ConditionalCheckFailedException",
            "TransactionCanceledException",
        }:
            return response(409, {"message": "Jar state changed; retry the request"})
        logger.exception("Could not delete note %s", note_id)
        return response(500, {"message": "Could not delete note"})
    except BotoCoreError:
        logger.exception("Could not delete note %s", note_id)
        return response(500, {"message": "Could not delete note"})


def _open_jar(jar_id, user_id):
    try:
        jar = _get_jar(jar_id)
        if not jar:
            return response(404, {"message": "Jar not found"})
        if jar.get("hostUid") != user_id:
            return response(403, {"message": "Only the jar owner can open it"})
        if jar.get("phase") == "opened":
            return response(200, jar)

        unlock_date = jar.get("unlockDate") or ""
        if unlock_date and _today_utc() < date.fromisoformat(unlock_date):
            return response(409, {"message": "The jar cannot be opened before its unlock date"})
        opened_at = datetime.now(timezone.utc).isoformat()
        result = jars_table.update_item(
            Key={"jarId": jar_id},
            UpdateExpression="SET #phase = :opened, openedAt = :openedAt",
            ConditionExpression="hostUid = :owner",
            ExpressionAttributeNames={"#phase": "phase"},
            ExpressionAttributeValues={
                ":opened": "opened",
                ":openedAt": opened_at,
                ":owner": user_id,
            },
            ReturnValues="ALL_NEW",
        )
        return response(200, result["Attributes"])
    except ClientError as error:
        if _client_error_code(error) == "ConditionalCheckFailedException":
            return response(404, {"message": "Jar not found"})
        logger.exception("Could not open jar %s", jar_id)
        return response(500, {"message": "Could not open jar"})
    except BotoCoreError:
        logger.exception("Could not open jar %s", jar_id)
        return response(500, {"message": "Could not open jar"})


def _submit_guess(note_id, user_id, event):
    body, error = _request_body(event)
    if error:
        return error
    guessed_author_id = body.get("guessedAuthorId")
    if not isinstance(guessed_author_id, str) or not guessed_author_id:
        return response(400, {"message": "guessedAuthorId is required"})

    try:
        note_result = notes_table.get_item(Key={"noteId": note_id})
        note = note_result.get("Item")
        if not note:
            return response(404, {"message": "Note not found"})
        jar = _get_jar(note["jarId"])
        if not jar:
            return response(404, {"message": "Jar not found"})
        if not _is_approved_participant(jar, user_id):
            return response(403, {"message": "Only approved participants can guess"})
        if jar.get("phase") != "opened":
            return response(409, {"message": "The jar must be open before guessing"})
        if not _note_is_visible(note, user_id):
            return response(404, {"message": "Note not found"})
        if note.get("authorId") == user_id:
            return response(409, {"message": "You cannot guess your own note"})

        participants = _approved_participants(jar)
        if guessed_author_id not in participants:
            return response(400, {"message": "guessedAuthorId must be a jar participant"})
        correct = guessed_author_id == note["authorId"]
        guess = {
            "jarId": jar["jarId"],
            "guessKey": f"{note_id}#{user_id}",
            "noteId": note_id,
            "userId": user_id,
            "guessedAuthorId": guessed_author_id,
            "authorId": note["authorId"],
            "correct": correct,
            "points": 1 if correct else 0,
            "guessedAt": datetime.now(timezone.utc).isoformat(),
        }
        guesses_table.put_item(
            Item=guess,
            ConditionExpression="attribute_not_exists(guessKey)",
        )
        all_guesses = _query_all(
            guesses_table,
            KeyConditionExpression=Key("jarId").eq(jar["jarId"]),
        )
        score = sum(
            item.get("points", 0)
            for item in all_guesses
            if item.get("userId") == user_id
        )
        return response(
            201,
            {
                "noteId": note_id,
                "guessedAuthorId": guessed_author_id,
                "correct": correct,
                "authorId": note["authorId"],
                "points": guess["points"],
                "score": score,
            },
        )
    except ClientError as error:
        if _client_error_code(error) == "ConditionalCheckFailedException":
            return response(409, {"message": "You have already guessed this note"})
        logger.exception("Could not save guess for note %s", note_id)
        return response(500, {"message": "Could not save guess"})
    except BotoCoreError:
        logger.exception("Could not save guess for note %s", note_id)
        return response(500, {"message": "Could not save guess"})


def _get_results(jar_id, user_id):
    try:
        jar = _get_jar(jar_id)
        if not jar:
            return response(404, {"message": "Jar not found"})
        if not _is_approved_participant(jar, user_id):
            return response(403, {"message": "Only approved participants can view results"})
        if jar.get("phase") != "opened":
            return response(409, {"message": "The jar must be open before results are available"})

        participants = _approved_participants(jar)
        guesses = _query_all(
            guesses_table,
            KeyConditionExpression=Key("jarId").eq(jar_id),
        )
        scores = {participant_id: 0 for participant_id in participants}
        for guess in guesses:
            if guess.get("userId") in scores:
                scores[guess["userId"]] += guess.get("points", 0)

        notes = [
            note
            for note in _query_all(
                notes_table,
                IndexName="ByJarIdIndex",
                KeyConditionExpression=Key("jarId").eq(jar_id),
            )
            if _note_is_visible(note, user_id)
        ]
        own_guesses = {
            guess["noteId"]: guess
            for guess in guesses
            if guess.get("userId") == user_id
        }
        return response(
            200,
            {
                "scores": sorted(
                    [
                        {
                            "userId": participant_id,
                            "displayName": display_name,
                            "score": scores[participant_id],
                        }
                        for participant_id, display_name in participants.items()
                    ],
                    key=lambda item: (-item["score"], item["displayName"].casefold()),
                ),
                "notes": [
                    _public_note(note, user_id, own_guesses.get(note["noteId"]))
                    for note in notes
                ],
            },
        )
    except (BotoCoreError, ClientError):
        logger.exception("Could not load results for jar %s", jar_id)
        return response(500, {"message": "Could not load results"})


def _create_photo_upload(note_id, user_id, event):
    if not PHOTOS_BUCKET:
        return response(503, {"message": "Photo storage is not configured"})
    body, error = _request_body(event)
    if error:
        return error

    content_type = body.get("contentType")
    content_length = body.get("contentLength")
    if content_type not in PHOTO_CONTENT_TYPES:
        return response(400, {"message": "contentType must be JPEG, PNG, or WebP"})
    if (
        not isinstance(content_length, int)
        or isinstance(content_length, bool)
        or not 1 <= content_length <= MAX_PHOTO_BYTES
    ):
        return response(
            400,
            {"message": f"contentLength must be between 1 and {MAX_PHOTO_BYTES} bytes"},
        )

    try:
        result = notes_table.get_item(Key={"noteId": note_id})
        note = result.get("Item")
        if not note:
            return response(404, {"message": "Note not found"})
        if note.get("authorId") != user_id:
            return response(403, {"message": "Only the note author can upload a photo"})
        jar = _get_jar(note["jarId"])
        if not jar:
            return response(404, {"message": "Jar not found"})
        if jar.get("phase") == "opened":
            return response(409, {"message": "Photos cannot be added after the jar opens"})
        if not _is_approved_participant(jar, user_id):
            return response(403, {"message": "Only approved participants can upload photos"})
        if note.get("photoKey"):
            return response(409, {"message": "A photo is already attached to this note"})

        photo_key = (
            f"jars/{note['jarId']}/notes/{note_id}/{uuid.uuid4()}"
        )
        upload = s3_client.generate_presigned_post(
            Bucket=PHOTOS_BUCKET,
            Key=photo_key,
            Fields={"Content-Type": content_type},
            Conditions=[
                {"Content-Type": content_type},
                ["content-length-range", 1, MAX_PHOTO_BYTES],
            ],
            ExpiresIn=300,
        )
        _transact_write(
            [
                {
                    "Update": {
                        "TableName": NOTES_TABLE,
                        "Key": {"noteId": {"S": note_id}},
                        "UpdateExpression": (
                            "SET pendingPhotoKey = :key, "
                            "pendingPhotoSize = :size, "
                            "pendingPhotoContentType = :contentType"
                        ),
                        "ConditionExpression": (
                            "authorId = :author AND attribute_not_exists(photoKey)"
                        ),
                        "ExpressionAttributeValues": _serialize_values(
                            {
                                ":key": photo_key,
                                ":size": content_length,
                                ":contentType": content_type,
                                ":author": user_id,
                            }
                        ),
                    }
                },
                {
                    "ConditionCheck": {
                        "TableName": JARS_TABLE,
                        "Key": {"jarId": {"S": note["jarId"]}},
                        "ConditionExpression": "#phase = :door",
                        "ExpressionAttributeNames": {"#phase": "phase"},
                        "ExpressionAttributeValues": {":door": {"S": "door"}},
                    }
                },
            ]
        )
        return response(
            201,
            {
                "url": upload["url"],
                "fields": upload["fields"],
                "objectKey": photo_key,
                "expiresIn": 300,
            },
        )
    except ClientError as error:
        if _client_error_code(error) in {
            "ConditionalCheckFailedException",
            "TransactionCanceledException",
        }:
            return response(409, {"message": "Jar state changed; retry the request"})
        logger.exception("Could not prepare photo upload for note %s", note_id)
        return response(500, {"message": "Could not prepare photo upload"})
    except BotoCoreError:
        logger.exception("Could not prepare photo upload for note %s", note_id)
        return response(500, {"message": "Could not prepare photo upload"})


def _finalize_photo_upload(note_id, user_id):
    if not PHOTOS_BUCKET:
        return response(503, {"message": "Photo storage is not configured"})
    try:
        result = notes_table.get_item(Key={"noteId": note_id})
        note = result.get("Item")
        if not note:
            return response(404, {"message": "Note not found"})
        if note.get("authorId") != user_id:
            return response(403, {"message": "Only the note author can attach a photo"})
        jar = _get_jar(note["jarId"])
        if not jar:
            return response(404, {"message": "Jar not found"})
        if jar.get("phase") == "opened":
            return response(409, {"message": "Photos cannot be added after the jar opens"})
        photo_key = note.get("pendingPhotoKey")
        expected_size = note.get("pendingPhotoSize")
        content_type = note.get("pendingPhotoContentType")
        if not photo_key or not expected_size or not content_type:
            return response(409, {"message": "No photo upload is waiting to be attached"})

        uploaded = s3_client.head_object(Bucket=PHOTOS_BUCKET, Key=photo_key)
        if (
            uploaded.get("ContentLength") != expected_size
            or uploaded.get("ContentType") != content_type
        ):
            return response(400, {"message": "Uploaded photo does not match its signed upload"})

        _transact_write(
            [
                {
                    "Update": {
                        "TableName": NOTES_TABLE,
                        "Key": {"noteId": {"S": note_id}},
                        "UpdateExpression": (
                            "SET photoKey = :key, photoSize = :size, "
                            "photoContentType = :contentType "
                            "REMOVE pendingPhotoKey, pendingPhotoSize, "
                            "pendingPhotoContentType"
                        ),
                        "ConditionExpression": (
                            "authorId = :author AND pendingPhotoKey = :key"
                        ),
                        "ExpressionAttributeValues": _serialize_values(
                            {
                                ":key": photo_key,
                                ":size": expected_size,
                                ":contentType": content_type,
                                ":author": user_id,
                            }
                        ),
                    }
                },
                {
                    "ConditionCheck": {
                        "TableName": JARS_TABLE,
                        "Key": {"jarId": {"S": note["jarId"]}},
                        "ConditionExpression": "#phase = :door",
                        "ExpressionAttributeNames": {"#phase": "phase"},
                        "ExpressionAttributeValues": {":door": {"S": "door"}},
                    }
                },
            ]
        )
        note["photoKey"] = photo_key
        note["photoSize"] = expected_size
        note["photoContentType"] = content_type
        return response(200, _public_note(note, user_id))
    except ClientError as error:
        code = _client_error_code(error)
        if code in {"404", "NoSuchKey", "NotFound"}:
            return response(409, {"message": "Photo upload has not completed"})
        if code in {
            "ConditionalCheckFailedException",
            "TransactionCanceledException",
        }:
            return response(409, {"message": "Jar state changed; retry the request"})
        logger.exception("Could not attach photo to note %s", note_id)
        return response(500, {"message": "Could not attach photo"})
    except BotoCoreError:
        logger.exception("Could not attach photo to note %s", note_id)
        return response(500, {"message": "Could not attach photo"})


def _get_note_photo_url(note_id, user_id):
    if not PHOTOS_BUCKET:
        return response(503, {"message": "Photo storage is not configured"})
    try:
        result = notes_table.get_item(Key={"noteId": note_id})
        note = result.get("Item")
        if not note:
            return response(404, {"message": "Note not found"})
        jar = _get_jar(note["jarId"])
        if not jar:
            return response(404, {"message": "Jar not found"})
        if not _is_approved_participant(jar, user_id):
            return response(403, {"message": "Only approved participants can view this photo"})
        visible = (
            _note_is_visible(note, user_id)
            if jar.get("phase") == "opened"
            else note.get("authorId") == user_id
        )
        if not visible:
            return response(404, {"message": "Photo not found"})
        if not note.get("photoKey"):
            return response(404, {"message": "Photo not found"})

        url = s3_client.generate_presigned_url(
            "get_object",
            Params={"Bucket": PHOTOS_BUCKET, "Key": note["photoKey"]},
            ExpiresIn=300,
        )
        return response(200, {"url": url, "expiresIn": 300})
    except (BotoCoreError, ClientError):
        logger.exception("Could not prepare photo download for note %s", note_id)
        return response(500, {"message": "Could not load photo"})


def lambda_handler(event, context):
    method = event.get("httpMethod", "")
    path = event.get("path", "")

    if method == "GET" and path == "/health":
        return response(
            200,
            {"status": "ok", "service": "guess-who-it-is-api"},
        )

    user_id = _user_id(event)
    if not user_id:
        return response(401, {"message": "Authentication is required"})

    if method == "POST" and path == "/jars":
        return _create_jar(event, user_id)

    if method == "POST" and path == "/join":
        return _join_by_code(user_id, event)

    user_jars_match = re.fullmatch(r"/users/([^/]+)/jars", path)
    if method == "GET" and user_jars_match:
        return _list_user_jars(user_id, user_jars_match.group(1))

    member_route = re.fullmatch(r"/jars/([^/]+)/members", path)
    if method == "GET" and member_route:
        query = event.get("queryStringParameters") or {}
        return _list_members(
            member_route.group(1),
            user_id,
            include_host=query.get("includeHost") == "true",
        )

    membership_route = re.fullmatch(r"/jars/([^/]+)/membership", path)
    if method == "GET" and membership_route:
        return _get_own_membership(membership_route.group(1), user_id)

    requests_route = re.fullmatch(r"/jars/([^/]+)/requests", path)
    if method == "GET" and requests_route:
        return _list_join_requests(requests_route.group(1), user_id)

    review_route = re.fullmatch(r"/jars/([^/]+)/members/([^/]+)", path)
    if method == "PUT" and review_route:
        return _review_member(
            review_route.group(1), review_route.group(2), user_id, event
        )

    join_route = re.fullmatch(r"/jars/([^/]+)/join", path)
    if method == "POST" and join_route:
        return _join_jar(join_route.group(1), user_id, event)

    open_route = re.fullmatch(r"/jars/([^/]+)/open", path)
    if method == "POST" and open_route:
        return _open_jar(open_route.group(1), user_id)

    jar_notes_route = re.fullmatch(r"/jars/([^/]+)/notes", path)
    if jar_notes_route:
        if method == "POST":
            return _create_note(jar_notes_route.group(1), user_id, event)
        if method == "GET":
            return _list_notes(jar_notes_route.group(1), user_id)

    guess_route = re.fullmatch(r"/notes/([^/]+)/guess", path)
    if method == "POST" and guess_route:
        return _submit_guess(guess_route.group(1), user_id, event)

    photo_upload_route = re.fullmatch(r"/notes/([^/]+)/photo-upload", path)
    if method == "POST" and photo_upload_route:
        return _create_photo_upload(photo_upload_route.group(1), user_id, event)

    photo_route = re.fullmatch(r"/notes/([^/]+)/photo", path)
    if method == "POST" and photo_route:
        return _finalize_photo_upload(photo_route.group(1), user_id)
    photo_url_route = re.fullmatch(r"/notes/([^/]+)/photo-url", path)
    if method == "GET" and photo_url_route:
        return _get_note_photo_url(photo_url_route.group(1), user_id)

    note_route = re.fullmatch(r"/notes/([^/]+)", path)
    if note_route:
        if method == "PUT":
            return _update_note(note_route.group(1), user_id, event)
        if method == "DELETE":
            return _delete_note(note_route.group(1), user_id)

    results_route = re.fullmatch(r"/jars/([^/]+)/results", path)
    if method == "GET" and results_route:
        return _get_results(results_route.group(1), user_id)

    jar_route = re.fullmatch(r"/jars/([^/]+)", path)
    if jar_route:
        jar_id = jar_route.group(1)
        if method == "GET":
            return _get_jar_response(jar_id, user_id)
        if method == "PUT":
            return _update_jar(jar_id, user_id, event)
        if method == "DELETE":
            return _delete_jar(jar_id, user_id)

    return response(404, {"message": "Route not found"})
