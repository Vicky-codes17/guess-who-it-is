
import json
import logging
import os
import uuid
from datetime import datetime, timezone
from decimal import Decimal

import boto3
from botocore.exceptions import BotoCoreError, ClientError

DYNAMODB_ENDPOINT = os.environ.get("DYNAMODB_ENDPOINT") or None
JARS_TABLE = os.environ.get("JARS_TABLE", "Jars")
REGION = os.environ.get("AWS_REGION") or os.environ.get("AWS_DEFAULT_REGION", "ap-south-1")

logger = logging.getLogger(__name__)


def json_default(value):
    if isinstance(value, Decimal):
        return (
            int(value)
            if value == value.to_integral_value()
            else float(value)
        )
    raise TypeError(f"Object of type {type(value).__name__} is not JSON serializable")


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
except (BotoCoreError, ClientError):
    logger.exception("Could not initialize DynamoDB table %s", JARS_TABLE)
    raise


def response(status_code, body):
    return {
        "statusCode": status_code,
        "headers": {"Content-Type": "application/json"},
        "body": json.dumps(body, default=json_default),
    }


def lambda_handler(event, context):
    method = event.get("httpMethod", "")
    path = event.get("path", "")

    if method == "GET" and path == "/health":
        return response(
            200,
            {
                "status": "ok",
                "service": "guess-who-it-is-api",
            },
        )

    if method == "POST" and path == "/jars":
        try:
            body = json.loads(event.get("body") or "{}")
        except json.JSONDecodeError:
            return response(400, {"message": "Invalid JSON body"})

        if not isinstance(body, dict):
            return response(400, {"message": "Request body must be a JSON object"})

        title = body.get("title")
        host_name = body.get("hostName")
        host_uid = body.get("hostUid")

        if not all(
            isinstance(value, str) and value.strip()
            for value in (title, host_name, host_uid)
        ):
            return response(400, {
                "message": "title, hostName and hostUid are required"
            })

        if len(title.strip()) > 80 or len(host_name.strip()) > 40 or len(host_uid.strip()) > 128:
            return response(400, {
                "message": "title, hostName or hostUid exceeds the allowed length"
            })

        unlock_date = body.get("unlockDate", "")
        if not isinstance(unlock_date, str):
            return response(400, {"message": "unlockDate must be a string"})

        jar = {
            "jarId": str(uuid.uuid4()),
            "title": title.strip(),
            "hostName": host_name.strip(),
            "hostUid": host_uid.strip(),
            "joinCode": uuid.uuid4().hex[:6].upper(),
            "phase": "door",
            "unlockDate": unlock_date,
            "noteCount": 0,
            "createdAt": datetime.now(timezone.utc).isoformat(),
        }

        try:
            jars_table.put_item(
                Item=jar,
                ConditionExpression="attribute_not_exists(jarId)",
            )
        except (BotoCoreError, ClientError):
            logger.exception("Could not save jar")
            return response(500, {"message": "Could not save jar"})
        return response(201, jar)

    if method == "GET" and path.startswith("/jars/"):
        jar_id = path.rsplit("/", 1)[-1]
        if not jar_id:
            return response(400, {"message": "jarId is required"})

        try:
            result = jars_table.get_item(Key={"jarId": jar_id})
        except (BotoCoreError, ClientError):
            logger.exception("Could not load jar %s", jar_id)
            return response(500, {"message": "Could not load jar"})
        jar = result.get("Item")

        if not jar:
            return response(404, {"message": "Jar not found"})

        return response(200, jar)

    return response(404, {"message": "Route not found"})
