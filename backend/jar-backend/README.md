# Guess Who It Is API

This AWS SAM project backs the Guess Who It Is app with a Python Lambda and API Gateway. Phase 2 adds a DynamoDB `Jars` table and the `POST /jars` and `GET /jars/{jarId}` routes. Cognito, members, notes, guesses, and S3 will be added in later phases.

The API is currently unauthenticated, and `hostUid` is accepted from the request body for local testing only. Do not deploy or expose these routes publicly until Cognito authentication and authorization checks are implemented.

## Requirements

- AWS SAM CLI
- Python 3.12
- Docker

## Start DynamoDB Local

If the `dynamodb-local` container is not already running:

```bash
docker run --name dynamodb-local -p 8000:8000 -d amazon/dynamodb-local:latest -jar DynamoDBLocal.jar -sharedDb -inMemory
```

Set dummy credentials for AWS CLI commands. These are only for the local emulator:

```bash
export AWS_ACCESS_KEY_ID=local
export AWS_SECRET_ACCESS_KEY=local
export AWS_DEFAULT_REGION=ap-south-1
```

Create the table if it does not already exist:

```bash
aws dynamodb create-table \
  --table-name Jars \
  --attribute-definitions AttributeName=jarId,AttributeType=S \
  --key-schema AttributeName=jarId,KeyType=HASH \
  --billing-mode PAY_PER_REQUEST \
  --endpoint-url http://127.0.0.1:8000
```

If the command reports `ResourceInUseException`, the table already exists. Confirm its key:

```bash
aws dynamodb describe-table --table-name Jars --endpoint-url http://127.0.0.1:8000
```

## Build and validate

From this directory:

```bash
sam validate --lint
sam build --no-use-container
```

## Test locally

If SAM cannot find Docker even though Docker is running, point it to the active Docker context. Run this in the terminal before starting SAM:

```bash
export DOCKER_HOST="$(docker context inspect "$(docker context show)" --format '{{.Endpoints.docker.Host}}')"
```

Start the API on port 3001 (the frontend uses port 3000), loading the local DynamoDB endpoint:

```bash
sam local start-api --port 3001 --env-vars env.local.example.json
```

In another terminal, call the health endpoint:

```bash
curl --fail http://127.0.0.1:3001/health
```

Expected response:

```json
{"status": "ok", "service": "guess-who-it-is-api"}
```

Create a sample jar:

```bash
curl --fail-with-body -i \
  -X POST http://127.0.0.1:3001/jars \
  -H 'Content-Type: application/json' \
  -d '{"title":"December memories","hostName":"Vicky","hostUid":"local-user"}'
```

The response should be HTTP `201` and include the generated `jarId`. Copy that ID to read it:

```bash
curl --fail-with-body -i http://127.0.0.1:3001/jars/<jarId>
```

Confirm the record was stored:

```bash
aws dynamodb scan --table-name Jars --endpoint-url http://127.0.0.1:8000
```

The local endpoint is supplied only by the SAM local environment file. On AWS, no DynamoDB endpoint override is set, so boto3 uses the real DynamoDB table provisioned by the SAM template. Do not send real AWS credentials to DynamoDB Local.

Use `sam build --use-container` instead when adding native dependencies that need to be built in Lambda's Linux environment.

Run the Lambda unit test in a virtual environment:

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r tests/requirements.txt
python3 -m pytest tests/ -v
```

The deployed API integration test is skipped unless `AWS_SAM_STACK_NAME` is set. Unit tests run without AWS credentials.

## Deploy later

Deployment requires AWS credentials and creates AWS resources that may incur charges. When ready, review the CloudFormation change set before confirming:

```bash
sam deploy --guided
```
