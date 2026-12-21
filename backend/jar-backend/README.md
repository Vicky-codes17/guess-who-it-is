# Guess Who It Is API

The AWS SAM backend provides authenticated memory-jar, membership, note, and
guessing APIs using Python Lambda, API Gateway, Cognito, and DynamoDB.

## Requirements

- AWS SAM CLI
- Python 3.12
- Docker
- AWS CLI (for local DynamoDB inspection)

## Local setup

Start DynamoDB Local if it is not already running:

```bash
docker run --name dynamodb-local -p 8000:8000 -d amazon/dynamodb-local:latest -jar DynamoDBLocal.jar -sharedDb -inMemory
```

Install the test dependencies and create or update the local tables and indexes.
The setup script preserves the existing in-memory `Jars` records:

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r tests/requirements.txt
python scripts/setup_local_dynamodb.py
```

The local API uses the fixed `local-test-user` identity when
`LOCAL_TEST_MODE=true` and a DynamoDB endpoint are configured in
`env.local.example.json`. This mode is disabled when running in AWS Lambda;
never enable it for an AWS deployment. To simulate multiple users locally,
send `X-Local-User-Id` with a test-only identity; if omitted, the fixed
`local-test-user` identity is used.

If SAM cannot find Docker despite it running, set the active Docker endpoint:

```bash
export DOCKER_HOST="$(docker context inspect "$(docker context show)" --format '{{.Endpoints.docker.Host}}')"
```

Build and validate, then start the API on port 3001:

```bash
sam validate --lint
sam build --no-use-container
sam local start-api --port 3001 --env-vars env.local.example.json --disable-authorizer
```

The local gateway skips Cognito validation. Local test mode supplies a default
identity, so a test identity header is optional:

```bash
curl --fail http://127.0.0.1:3001/health

curl --fail-with-body -i \
  -X POST http://127.0.0.1:3001/jars \
  -H 'Content-Type: application/json' \
  -d '{"title":"December memories","hostName":"Vicky","unlockDate":"2026-12-31"}'
```

Use the returned `jarId` and `joinCode` to exercise the other routes. Set
`X-Local-User-Id` to a different value to test owner/member authorization. Local
test data is in memory and will be lost if the DynamoDB Local container is
recreated.

Run the unit tests:

```bash
python3 -m pytest tests/ -v
```

## API routes

All routes except `GET /health` require a Cognito-authenticated user. The
owner's ID is taken from the verified Cognito `sub` claim, never from the
request body or URL.

| Method | Route | Purpose |
| --- | --- | --- |
| `GET` | `/health` | Unauthenticated service health |
| `POST` | `/jars` | Create a jar and reserve a unique join code |
| `GET` | `/jars/{jarId}` | Get a jar (join code visible to its owner only) |
| `GET` | `/users/{userId}/jars` | List the caller's owned and approved-member jars |
| `PUT` | `/jars/{jarId}` | Update title and/or unlock date (owner only) |
| `DELETE` | `/jars/{jarId}` | Delete jar, join code, and memberships (owner only) |
| `POST` | `/jars/{jarId}/join` | Request membership with the jar's join code |
| `POST` | `/join` | Find a jar by join code and request membership (repeats resume pending or approved membership) |
| `GET` | `/jars/{jarId}/members` | List approved members |
| `GET` | `/jars/{jarId}/membership` | Get the caller's own membership request |
| `GET` | `/jars/{jarId}/requests` | List pending requests (owner only) |
| `PUT` | `/jars/{jarId}/members/{userId}` | Approve or reject a pending request (owner only) |
| `POST` | `/jars/{jarId}/notes` | Create a note |
| `GET` | `/jars/{jarId}/notes` | List notes visible to the caller |
| `PUT` | `/notes/{noteId}` | Update an authored note before opening |
| `DELETE` | `/notes/{noteId}` | Delete an authored note before opening |
| `POST` | `/jars/{jarId}/open` | Open the jar (owner only, after unlock date) |
| `POST` | `/notes/{noteId}/guess` | Submit one guess for a visible note |
| `GET` | `/jars/{jarId}/results` | Get current scores and caller-visible results |
| `POST` | `/notes/{noteId}/photo-upload` | Get a short-lived private S3 upload form |
| `POST` | `/notes/{noteId}/photo` | Verify and attach an uploaded photo |
| `GET` | `/notes/{noteId}/photo-url` | Get a short-lived URL for an authorized photo |

Join requests are unique per jar and user while pending or approved. A rejected
user may submit a new request. Only approved members and the owner can view jar
details or the approved member list.

## Notes and guessing

Create a note with `content` (1–2,000 characters), `visibility` (`everyone` or
`recipients`), and `recipientIds` when using recipient visibility:

```json
{
  "content": "The day we got caught in the rain...",
  "visibility": "recipients",
  "recipientIds": ["cognito-user-sub"]
}
```

Only the jar owner and approved members can write notes. `recipientIds` must
identify approved participants. Authors can read their own notes before the jar
opens; other participants cannot retrieve notes until it opens. After opening,
`everyone` notes are visible to all approved participants and recipient notes
are visible only to the author and selected recipients. Note authorship is
hidden in note listings until the caller has guessed that note. Authors may
edit or delete their own notes only before opening.

Only the owner can open the jar. Opening is blocked until `unlockDate` (UTC);
an empty unlock date allows immediate opening. Each approved participant may
guess once per visible note, but cannot guess their own note. A correct guess is
worth one point. The guess response reveals the actual author to that guesser.
The results endpoint is available after opening and returns the current
scoreboard plus note details visible to the caller.

## Cognito and deployment

The SAM template provisions a Cognito user pool and public app client, and
configures API Gateway to validate Cognito tokens on protected routes. The pool
supports email OTP and password sign-in; email OTP requires the Cognito user
pool to use the Essentials tier or higher. Deploy the updated template before
using passwordless email sign-in. The
deployment outputs include the pool ID, app client ID, API base URL, and
private photo bucket name. Send the Cognito ID token directly in the
`Authorization` header when calling protected routes (the frontend API client
does this automatically). Photo access is checked by the API before it returns
short-lived S3 upload/download URLs.

Deployment requires AWS credentials and creates resources that may incur
charges. Review the CloudFormation change set before confirming:

```bash
sam deploy --guided
```

Do not set the local DynamoDB endpoint or `LOCAL_TEST_MODE` in an AWS
deployment. The local environment file is for DynamoDB Local and SAM Local
only.

## Phase 9 test checklist

Run the local automated suite with `python3 -m pytest tests/ -v`. Unit tests
cover jar CRUD, membership, verified user identity, note visibility and
ownership, unlock-date enforcement, one-guess scoring, photo access, and
unauthenticated requests. The deployed API integration tests are skipped
unless `AWS_SAM_STACK_NAME` is set; they check the health route and rejection
of a request without a token.

For the full multi-user demo, deploy the stack and use two separate browser
profiles/accounts. Join with the invite code, approve from the owner account,
then verify note visibility, photo upload, opening date, guesses, and results.
Use a future `unlockDate` to check early opening is rejected; use an empty date
for an immediate-open demo.
