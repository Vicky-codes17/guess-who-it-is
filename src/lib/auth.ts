import type { CognitoAuth as CognitoAuthClient } from 'amazon-cognito-identity-js';
import { UserManager } from 'oidc-client-ts';

export interface AuthUser {
  id: string;
  email: string;
  name: string;
}

const {
  VITE_COGNITO_REGION,
  VITE_COGNITO_USER_POOL_ID,
  VITE_COGNITO_USER_POOL_CLIENT_ID,
} = import.meta.env;
const COGNITO_HOSTED_UI_DOMAIN =
  'https://ap-south-1tmcujv2gi.auth.ap-south-1.amazoncognito.com';
const redirectUri = `${window.location.origin}/`;

let cognitoAuthPromise: Promise<CognitoAuthClient> | undefined;

function getCognitoAuth(): Promise<CognitoAuthClient> {
  cognitoAuthPromise ??= import('amazon-cognito-identity-js').then(
    ({ CognitoAuth }) =>
      new CognitoAuth({
        userPoolId: VITE_COGNITO_USER_POOL_ID,
        clientId: VITE_COGNITO_USER_POOL_CLIENT_ID,
        region: VITE_COGNITO_REGION,
      }),
  );
  return cognitoAuthPromise;
}

export const userManager = new UserManager({
  authority: `https://cognito-idp.${VITE_COGNITO_REGION}.amazonaws.com/${VITE_COGNITO_USER_POOL_ID}`,
  client_id: VITE_COGNITO_USER_POOL_CLIENT_ID,
  redirect_uri: redirectUri,
  response_type: 'code',
  scope: 'email openid profile phone',
});

export async function getAuthenticatedUser(): Promise<AuthUser | null> {
  const oidcUser = await userManager.getUser();
  if (oidcUser && !oidcUser.expired && typeof oidcUser.profile.sub === 'string') {
    const email = typeof oidcUser.profile.email === 'string' ? oidcUser.profile.email : '';
    return {
      id: oidcUser.profile.sub,
      email,
      name:
        (typeof oidcUser.profile.name === 'string' && oidcUser.profile.name) ||
        email.split('@')[0] ||
        'Friend',
    };
  }

  const session = await (await getCognitoAuth()).fetchAuthSession();
  const payload = session.tokens?.idToken?.payload;
  if (!payload || typeof payload.sub !== 'string') return null;

  const email = typeof payload.email === 'string' ? payload.email : '';
  return {
    id: payload.sub,
    email,
    name:
      (typeof payload.name === 'string' && payload.name) ||
      email.split('@')[0] ||
      'Friend',
  };
}

export async function getIdToken(): Promise<string> {
  const oidcUser = await userManager.getUser();
  if (oidcUser && !oidcUser.expired && oidcUser.id_token) return oidcUser.id_token;

  const session = await (await getCognitoAuth()).fetchAuthSession();
  const token = session.tokens?.idToken?.toString();
  if (!token) {
    throw new Error('No authenticated Cognito session was found.');
  }
  return token;
}

async function getRequiredAuthenticatedUser(): Promise<AuthUser> {
  const user = await getAuthenticatedUser();
  if (!user) throw new Error('Cognito did not return an authenticated user.');
  return user;
}

export async function registerAccount(
  email: string,
  name: string,
): Promise<boolean> {
  const cognitoAuth = await getCognitoAuth();
  const result = await cognitoAuth.signUp({
    username: email,
    options: {
      userAttributes: { email, name },
      autoSignIn: { authFlowType: 'USER_AUTH', preferredChallenge: 'EMAIL_OTP' },
    },
  });
  if (result.nextStep.signUpStep === 'CONFIRM_SIGN_UP') return true;
  if (result.nextStep.signUpStep === 'COMPLETE_AUTO_SIGN_IN') {
    const signIn = await cognitoAuth.autoSignIn();
    if (!signIn.isSignedIn) {
      throw new Error(`Cognito sign-in needs another step: ${signIn.nextStep.signInStep}`);
    }
  }
  return false;
}

export async function confirmAccount(email: string, code: string): Promise<AuthUser> {
  const cognitoAuth = await getCognitoAuth();
  const confirmation = await cognitoAuth.confirmSignUp({
    username: email,
    confirmationCode: code,
  });
  if (confirmation.nextStep.signUpStep !== 'COMPLETE_AUTO_SIGN_IN') {
    throw new Error('Email confirmed. Return to sign in to request a one-time code.');
  }

  const signIn = await cognitoAuth.autoSignIn();
  if (!signIn.isSignedIn) {
    throw new Error(`Cognito sign-in needs another step: ${signIn.nextStep.signInStep}`);
  }
  return getRequiredAuthenticatedUser();
}

export async function signInAccount(
  email: string,
  password: string,
): Promise<AuthUser> {
  const cognitoAuth = await getCognitoAuth();
  let result = await cognitoAuth.signIn({
    username: email,
    password,
    options: { authFlowType: 'USER_AUTH' },
  });

  if (
    result.nextStep.signInStep ===
    'CONTINUE_SIGN_IN_WITH_FIRST_FACTOR_SELECTION'
  ) {
    result = await cognitoAuth.confirmSignIn({
      challengeResponse: 'PASSWORD',
    });
  }

  if (!result.isSignedIn) {
    throw new Error(
      `Sign-in needs another step: ${result.nextStep.signInStep}`,
    );
  }

  return getRequiredAuthenticatedUser();
}

export async function requestSignInCode(email: string): Promise<boolean> {
  const cognitoAuth = await getCognitoAuth();
  const result = await cognitoAuth.signIn({
    username: email,
    options: { authFlowType: 'USER_AUTH', preferredChallenge: 'EMAIL_OTP' },
  });
  if (result.isSignedIn) return false;
  if (result.nextStep.signInStep === 'CONFIRM_SIGN_IN_WITH_EMAIL_CODE') return true;
  if (result.nextStep.signInStep === 'CONFIRM_SIGN_UP') {
    throw new Error('Confirm your email address by creating an account first.');
  }
  throw new Error(`Cognito sign-in needs another step: ${result.nextStep.signInStep}`);
}

export async function confirmSignInCode(code: string): Promise<AuthUser> {
  const cognitoAuth = await getCognitoAuth();
  const result = await cognitoAuth.confirmSignIn({ challengeResponse: code });
  if (!result.isSignedIn) {
    throw new Error(`Cognito sign-in needs another step: ${result.nextStep.signInStep}`);
  }
  return getRequiredAuthenticatedUser();
}

export async function signInWithGoogle(): Promise<void> {
  await userManager.signinRedirect({
    extraQueryParams: { identity_provider: 'Google' },
  });
}

export async function signOutAccount(): Promise<void> {
  const oidcUser = await userManager.getUser();
  const cognitoAuth = await getCognitoAuth();
  const session = await cognitoAuth.fetchAuthSession();
  if (session.tokens) await cognitoAuth.signOut();

  if (oidcUser) {
    await userManager.removeUser();
    const logoutUrl = new URL('/logout', COGNITO_HOSTED_UI_DOMAIN);
    logoutUrl.searchParams.set('client_id', VITE_COGNITO_USER_POOL_CLIENT_ID);
    logoutUrl.searchParams.set('logout_uri', redirectUri);
    window.location.assign(logoutUrl);
    return;
  }

  await userManager.removeUser();
}
