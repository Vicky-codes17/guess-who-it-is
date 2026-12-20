import copy

import pytest
from boto3.dynamodb.types import TypeDeserializer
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
        if ConditionExpression and "authorId = :author" in ConditionExpression:
            if not item or item.get("authorId") != values.get(":author"):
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
    notes = MemoryTable(("noteId",))
    guesses = MemoryTable(("jarId", "guessKey"))
    monkeypatch.setattr(api_app, "jars_table", jars)
    monkeypatch.setattr(api_app, "join_codes_table", join_codes)
    monkeypatch.setattr(api_app, "members_table", members)
    monkeypatch.setattr(api_app, "notes_table", notes)
    monkeypatch.setattr(api_app, "guesses_table", guesses)
    deserialize = TypeDeserializer().deserialize

    def fake_transaction(operations):
        for operation in operations:
            if "Put" in operation:
                put = operation["Put"]
                if put["TableName"] != api_app.NOTES_TABLE:
                    raise AssertionError(f"Unexpected transaction: {put['TableName']}")
                notes.put_item(
                    Item={key: deserialize(value) for key, value in put["Item"].items()},
                    ConditionExpression=put.get("ConditionExpression"),
                )
            elif "ConditionCheck" in operation:
                check = operation["ConditionCheck"]
                jar_id = check["Key"]["jarId"]["S"]
                jar = jars.items.get((jar_id,))
                if not jar or jar.get("phase") != "door":
                    raise ClientError(
                        {
                            "Error": {
                                "Code": "TransactionCanceledException",
                                "Message": "Jar is not editable",
                            }
                        },
                        "TransactWriteItems",
                    )
            elif "Update" in operation:
                update = operation["Update"]
                if update["TableName"] == api_app.JARS_TABLE:
                    jar_id = update["Key"]["jarId"]["S"]
                    jar = jars.items.get((jar_id,))
                    if not jar or jar.get("phase") != "door":
                        raise ClientError(
                            {
                                "Error": {
                                    "Code": "TransactionCanceledException",
                                    "Message": "Jar is not editable",
                                }
                            },
                            "TransactWriteItems",
                        )
                    values = {
                        key: deserialize(value)
                        for key, value in update["ExpressionAttributeValues"].items()
                    }
                    delta = values.get(":minusOne", values.get(":one"))
                    jar["noteCount"] += delta
                elif update["TableName"] == api_app.NOTES_TABLE:
                    note_id = update["Key"]["noteId"]["S"]
                    note = notes.items.get((note_id,))
                    values = {
                        key: deserialize(value)
                        for key, value in update["ExpressionAttributeValues"].items()
                    }
                    if not note or note.get("authorId") != values.get(":author"):
                        raise ClientError(
                            {
                                "Error": {
                                    "Code": "TransactionCanceledException",
                                    "Message": "Note ownership changed",
                                }
                            },
                            "TransactWriteItems",
                        )
                    names = update.get("ExpressionAttributeNames", {})
                    expression = update["UpdateExpression"]
                    set_expression, _, remove_expression = expression.partition(" REMOVE ")
                    for assignment in set_expression.removeprefix("SET ").split(", "):
                        name, value = (part.strip() for part in assignment.split(" = "))
                        note[names.get(name, name)] = values[value]
                    if remove_expression:
                        for token in remove_expression.split():
                            note.pop(names.get(token, token), None)
            elif "Delete" in operation:
                delete = operation["Delete"]
                if delete["TableName"] != api_app.NOTES_TABLE:
                    raise AssertionError(f"Unexpected transaction: {delete['TableName']}")
                note_id = delete["Key"]["noteId"]["S"]
                note = notes.items.get((note_id,))
                author_id = delete["ExpressionAttributeValues"][":author"]["S"]
                if not note or note.get("authorId") != author_id:
                    raise ClientError(
                        {
                            "Error": {
                                "Code": "TransactionCanceledException",
                                "Message": "Note ownership changed",
                            }
                        },
                        "TransactWriteItems",
                    )
                notes.delete_item(Key={"noteId": note_id})
            else:
                raise AssertionError(f"Unexpected transaction operation: {operation}")

    monkeypatch.setattr(api_app, "_transact_write", fake_transaction)
    return {
        "jars": jars,
        "join_codes": join_codes,
        "members": members,
        "notes": notes,
        "guesses": guesses,
    }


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
