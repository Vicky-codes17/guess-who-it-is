# Guess Who It Is?

A December memory jar for friends. Everyone drops secret notes,
and on New Year's Eve the jar opens and friends guess who wrote
each one.

Built during Winter Hacks (Bharat Builds Tour) on AWS.

## Run the frontend

1. Deploy the SAM stack from `backend/jar-backend` and set `WebOrigin` to the
   origin where the app runs (for local Vite, `http://localhost:3000`). The
   template uses the existing Cognito pool and public app client; override
   `CognitoUserPoolArn` and `CognitoUserPoolClientId` if deploying elsewhere.
2. Copy `.env.example` to `.env.local`. Set `VITE_API_BASE_URL` to the stack's
   `JarApiUrl` output and set the Cognito variables from `CognitoRegion`,
   `CognitoUserPoolId`, and `CognitoUserPoolClientId`. The Cognito app client is
   public; do not add a client secret or AWS credentials to the frontend.
3. Run `npm ci` and `npm run dev`. Sign in with an email and password, or
   create an account with your name, email, and password, then confirm the
   code sent by Cognito.

The existing Cognito pool must allow password sign-in and email verification.
Its public app client must allow the `USER_AUTH` flow; the SAM template does
not create or configure Cognito resources.

The deployed stack creates a private, encrypted S3 bucket. Photos are sent
directly to S3 using short-lived, authenticated upload forms; downloads use
short-lived URLs after the API checks membership and note visibility. To change
the frontend hostname, redeploy with that origin as `WebOrigin` so API and S3
CORS stay aligned.

## Host the frontend

For AWS Amplify Hosting, connect the GitHub repository and use its root
directory (the `guess-who-it-is` project). Use `npm ci` as the install command,
`npm run build` as the build command, and `dist` as the artifact directory.
Set the same four `VITE_...` variables from `.env.local` in Amplify's build
environment variables. These are public app configuration values, not AWS
credentials.

After Amplify assigns the final site URL, redeploy the SAM stack with
`WebOrigin` set to that exact origin (scheme and hostname, no path), then update
`VITE_API_BASE_URL` in Amplify with the stack's `JarApiUrl` output. Rebuild the
frontend and verify sign-up, join/approval, note/photo flows, and opening/
guessing from the hosted URL. For a custom domain, use that domain as
`WebOrigin`.

## Verify changes

- Frontend type-check/build: `npm run lint` and `npm run build`
- Backend: from `backend/jar-backend`, run `sam validate --lint`,
  `sam build --no-use-container`, and `python3 -m pytest tests/ -v`

SAM Local can exercise the API/DynamoDB development flow. Cognito sign-in and
private S3 photo uploads require the deployed AWS stack for end-to-end testing.
Review the CloudFormation change set before confirming deployment; the S3
bucket is retained when the stack is deleted.