import os
import time

import boto3
from botocore.exceptions import ClientError

ENDPOINT = os.environ.get("DYNAMODB_LOCAL_ENDPOINT", "http://127.0.0.1:8000")
REGION = os.environ.get("AWS_DEFAULT_REGION", "ap-south-1")

client = boto3.client(
    "dynamodb",
    endpoint_url=ENDPOINT,
    region_name=REGION,
    aws_access_key_id="local",
    aws_secret_access_key="local",
)

TABLES = (
    {
        "name": "Jars",
        "attributes": [
            {"AttributeName": "jarId", "AttributeType": "S"},
            {"AttributeName": "hostUid", "AttributeType": "S"},
            {"AttributeName": "createdAt", "AttributeType": "S"},
        ],
        "keys": [{"AttributeName": "jarId", "KeyType": "HASH"}],
        "indexes": [
            {
                "name": "HostUidIndex",
                "attributes": [
                    {"AttributeName": "hostUid", "AttributeType": "S"},
                    {"AttributeName": "createdAt", "AttributeType": "S"},
                ],
                "keys": [
                    {"AttributeName": "hostUid", "KeyType": "HASH"},
                    {"AttributeName": "createdAt", "KeyType": "RANGE"},
                ],
            }
        ],
    },
    {
        "name": "JoinCodes",
        "attributes": [{"AttributeName": "joinCode", "AttributeType": "S"}],
        "keys": [{"AttributeName": "joinCode", "KeyType": "HASH"}],
        "indexes": [],
    },
    {
        "name": "Members",
        "attributes": [
            {"AttributeName": "jarId", "AttributeType": "S"},
            {"AttributeName": "userId", "AttributeType": "S"},
        ],
        "keys": [
            {"AttributeName": "jarId", "KeyType": "HASH"},
            {"AttributeName": "userId", "KeyType": "RANGE"},
        ],
        "indexes": [
            {
                "name": "ByUserIdIndex",
                "attributes": [
                    {"AttributeName": "userId", "AttributeType": "S"},
                    {"AttributeName": "jarId", "AttributeType": "S"},
                ],
                "keys": [
                    {"AttributeName": "userId", "KeyType": "HASH"},
                    {"AttributeName": "jarId", "KeyType": "RANGE"},
                ],
            }
        ],
    },
    {
        "name": "Notes",
        "attributes": [
            {"AttributeName": "noteId", "AttributeType": "S"},
            {"AttributeName": "jarId", "AttributeType": "S"},
            {"AttributeName": "createdAt", "AttributeType": "S"},
        ],
        "keys": [{"AttributeName": "noteId", "KeyType": "HASH"}],
        "indexes": [
            {
                "name": "ByJarIdIndex",
                "attributes": [
                    {"AttributeName": "jarId", "AttributeType": "S"},
                    {"AttributeName": "createdAt", "AttributeType": "S"},
                ],
                "keys": [
                    {"AttributeName": "jarId", "KeyType": "HASH"},
                    {"AttributeName": "createdAt", "KeyType": "RANGE"},
                ],
            }
        ],
    },
    {
        "name": "Guesses",
        "attributes": [
            {"AttributeName": "jarId", "AttributeType": "S"},
            {"AttributeName": "guessKey", "AttributeType": "S"},
        ],
        "keys": [
            {"AttributeName": "jarId", "KeyType": "HASH"},
            {"AttributeName": "guessKey", "KeyType": "RANGE"},
        ],
        "indexes": [],
    },
)


def wait_until_active(table_name):
    deadline = time.monotonic() + 60
    while time.monotonic() < deadline:
        description = client.describe_table(TableName=table_name)["Table"]
        if description["TableStatus"] == "ACTIVE":
            return description
        time.sleep(1)
    raise TimeoutError(f"DynamoDB Local table {table_name} did not become active")


def ensure_table(spec):
    try:
        description = client.describe_table(TableName=spec["name"])["Table"]
        print(f"Using existing table {spec['name']}")
    except ClientError as error:
        if error.response.get("Error", {}).get("Code") != "ResourceNotFoundException":
            raise
        create = {
            "TableName": spec["name"],
            "AttributeDefinitions": spec["attributes"],
            "KeySchema": spec["keys"],
            "BillingMode": "PAY_PER_REQUEST",
        }
        if spec["indexes"]:
            create["GlobalSecondaryIndexes"] = [
                {
                    "IndexName": index["name"],
                    "KeySchema": index["keys"],
                    "Projection": {"ProjectionType": "ALL"},
                }
                for index in spec["indexes"]
            ]
        client.create_table(**create)
        description = wait_until_active(spec["name"])
        print(f"Created table {spec['name']}")

    existing_indexes = {
        index["IndexName"] for index in description.get("GlobalSecondaryIndexes", [])
    }
    for index in spec["indexes"]:
        if index["name"] in existing_indexes:
            continue
        client.update_table(
            TableName=spec["name"],
            AttributeDefinitions=index["attributes"],
            GlobalSecondaryIndexUpdates=[
                {
                    "Create": {
                        "IndexName": index["name"],
                        "KeySchema": index["keys"],
                        "Projection": {"ProjectionType": "ALL"},
                    }
                }
            ],
        )
        wait_until_active(spec["name"])
        print(f"Added {index['name']} to {spec['name']}")


if __name__ == "__main__":
    for table_spec in TABLES:
        ensure_table(table_spec)
