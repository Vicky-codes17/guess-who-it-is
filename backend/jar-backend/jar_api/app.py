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
from botocore.exceptions import BotoCoreError, ClientError

DYNAMODB_ENDPOINT = os.environ.get("DYNAMODB_ENDPOINT") or None
JARS_TABLE = os.environ.get("JARS_TABLE", "Jars")
JOIN_CODES_TABLE = os.environ.get("JOIN_CODES_TABLE", "JoinCodes")
MEMBERS_TABLE = os.environ.get("MEMBERS_TABLE", "Members")
LOCAL_AUTH_BYPASS = (
    os.environ.get("LOCAL_AUTH_BYPASS", "false").lower() == "true"
    and DYNAMODB_ENDPOINT is not None
)
REGION = os.environ.get("AWS_REGION") or os.environ.get(
    "AWS_DEFAULT_REGION", "ap-south-1"
)

logger = logging.getLogger(__name__)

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
    jars_table = dynamodb.Table(JARS_TABLE)
    join_codes_table = dynamodb.Table(JOIN_CODES_TABLE)
    members_table = dynamodb.Table(MEMBERS_TABLE)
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
        "headers": {"Content-Type": "application/json"},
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

    if LOCAL_AUTH_BYPASS:
        headers = event.get("headers") or {}
        local_user_id = headers.get("x-local-user-id") or headers.get(
            "X-Local-User-Id"
        )
        if isinstance(local_user_id, str) and local_user_id.strip():
            return local_user_id.strip()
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
                if key not in {"joinCode", "hostUid"}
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

        member = {
            "jarId": jar_id,
            "userId": user_id,
            "status": "pending",
            "displayName": _display_name(event, user_id),
            "requestedAt": datetime.now(timezone.utc).isoformat(),
        }
        members_table.put_item(
            Item=member,
            ConditionExpression="attribute_not_exists(userId) OR #status = :rejected",
            ExpressionAttributeNames={"#status": "status"},
            ExpressionAttributeValues={":rejected": "rejected"},
        )
        return response(201, member)
    except ClientError as error:
        if _client_error_code(error) == "ConditionalCheckFailedException":
            return response(409, {"message": "A membership request already exists"})
        logger.exception("Could not create membership request for jar %s", jar_id)
        return response(500, {"message": "Could not request membership"})
    except BotoCoreError:
        logger.exception("Could not create membership request for jar %s", jar_id)
        return response(500, {"message": "Could not request membership"})


def _list_members(jar_id, user_id):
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
            }
            for member in members
            if member.get("status") == "approved"
        ]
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

    user_jars_match = re.fullmatch(r"/users/([^/]+)/jars", path)
    if method == "GET" and user_jars_match:
        return _list_user_jars(user_id, user_jars_match.group(1))

    member_route = re.fullmatch(r"/jars/([^/]+)/members", path)
    if method == "GET" and member_route:
        return _list_members(member_route.group(1), user_id)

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
