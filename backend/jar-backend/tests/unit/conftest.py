import copy

import pytest
from botocore.exceptions import ClientError

from jar_api import app as api_app


class MemoryTable:
    def __init__(self, key_fields):
        self.key_fields = key_fields
        self.items = {}

    def _key(self, item):
        return tuple(item[field] for field in self.key_fields)

    def _conditional_error(self):
        raise ClientError(
            {
                "Error": {
                    "Code": "ConditionalCheckFailedException",
                    "Message": "Condition did not match",
                }
            },
            "TestOperation",
        )

    def put_item(self, *, Item, ConditionExpression=None, **kwargs):
        key = self._key(Item)
        existing = self.items.get(key)
        if ConditionExpression and existing:
            is_rejected_retry = (
                "OR" in ConditionExpression
                and existing.get("status")
                == kwargs.get("ExpressionAttributeValues", {}).get(":rejected")
            )
            if not is_rejected_retry:
                self._conditional_error()
        self.items[key] = copy.deepcopy(Item)
        return {}

    def get_item(self, *, Key, **kwargs):
        key = tuple(Key[field] for field in self.key_fields)
        item = self.items.get(key)
        return {"Item": copy.deepcopy(item)} if item else {}

    def query(self, *, KeyConditionExpression, **kwargs):
        expression = KeyConditionExpression.get_expression()
        attribute, expected = expression["values"]
        return {
            "Items": [
                copy.deepcopy(item)
                for item in self.items.values()
                if item.get(attribute.name) == expected
            ]
        }

    def update_item(
        self,
        *,
        Key,
        UpdateExpression,
        ConditionExpression=None,
        ExpressionAttributeNames=None,
        ExpressionAttributeValues=None,
        **kwargs,
    ):
        key = tuple(Key[field] for field in self.key_fields)
        item = self.items.get(key)
        values = ExpressionAttributeValues or {}
        names = ExpressionAttributeNames or {}
        if not item:
            self._conditional_error()
        if ConditionExpression and "hostUid = :owner" in ConditionExpression:
            if item.get("hostUid") != values.get(":owner"):
                self._conditional_error()
        if ConditionExpression and "#status = :pending" in ConditionExpression:
            if item.get("status") != values.get(":pending"):
                self._conditional_error()

        for assignment in UpdateExpression.removeprefix("SET ").split(", "):
            name, value = (part.strip() for part in assignment.split(" = "))
            item[names.get(name, name)] = values[value]
        self.items[key] = item
        return {"Attributes": copy.deepcopy(item)}

    def delete_item(
        self,
        *,
        Key,
        ConditionExpression=None,
        ExpressionAttributeValues=None,
        **kwargs,
    ):
        key = tuple(Key[field] for field in self.key_fields)
        item = self.items.get(key)
        values = ExpressionAttributeValues or {}
        if ConditionExpression and "hostUid = :owner" in ConditionExpression:
            if not item or item.get("hostUid") != values.get(":owner"):
                self._conditional_error()
        if ConditionExpression and "jarId = :jarId" in ConditionExpression:
            if not item or item.get("jarId") != values.get(":jarId"):
                self._conditional_error()
        self.items.pop(key, None)
        return {}

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc_value, traceback):
        return False


@pytest.fixture
def tables(monkeypatch):
    jars = MemoryTable(("jarId",))
    join_codes = MemoryTable(("joinCode",))
    members = MemoryTable(("jarId", "userId"))
    monkeypatch.setattr(api_app, "jars_table", jars)
    monkeypatch.setattr(api_app, "join_codes_table", join_codes)
    monkeypatch.setattr(api_app, "members_table", members)
    return {"jars": jars, "join_codes": join_codes, "members": members}


@pytest.fixture
def app():
    return api_app


def authenticated_event(user_id, method, path, body=None, name=None):
    claims = {"sub": user_id}
    if name:
        claims["name"] = name
    return {
        "httpMethod": method,
        "path": path,
        "body": body,
        "requestContext": {"authorizer": {"claims": claims}},
    }


@pytest.fixture
def auth_event():
    return authenticated_event
