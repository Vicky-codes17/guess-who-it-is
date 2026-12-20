export interface AuthUser {
  id: string;
  email: string;
  name: string;
}

let configured = false;

export async function configureAuth(): Promise<void> {
  if (configured) return;

  const { VITE_COGNITO_REGION, VITE_COGNITO_USER_POOL_ID, VITE_COGNITO_USER_POOL_CLIENT_ID } =
    import.meta.env;
  if (!VITE_COGNITO_REGION || !VITE_COGNITO_USER_POOL_ID || !VITE_COGNITO_USER_POOL_CLIENT_ID) {
    throw new Error('Set the Cognito values in .env.local before signing in.');
  }

  const { Amplify } = await import('aws-amplify');
  Amplify.configure({
    Auth: {
      Cognito: {
        userPoolId: VITE_COGNITO_USER_POOL_ID,
        userPoolClientId: VITE_COGNITO_USER_POOL_CLIENT_ID,
        loginWith: { email: true },
      },
    },
  });
  configured = true;
}

export async function getAuthenticatedUser(): Promise<AuthUser | null> {
  await configureAuth();
  const { fetchAuthSession } = await import('aws-amplify/auth');
  const session = await fetchAuthSession();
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

export async function registerAccount(
  email: string,
  password: string,
  name: string,
): Promise<boolean> {
  await configureAuth();
  const { signUp } = await import('aws-amplify/auth');
  const result = await signUp({
    username: email,
    password,
    options: { userAttributes: { email, name } },
  });
  return result.nextStep.signUpStep !== 'DONE';
}

export async function confirmAccount(email: string, code: string): Promise<void> {
  await configureAuth();
  const { confirmSignUp } = await import('aws-amplify/auth');
  await confirmSignUp({ username: email, confirmationCode: code });
}

export async function signInAccount(email: string, password: string): Promise<AuthUser> {
  await configureAuth();
  const { signIn } = await import('aws-amplify/auth');
  const result = await signIn({ username: email, password });
  if (!result.isSignedIn) {
    throw new Error(`Sign-in needs another step: ${result.nextStep.signInStep}`);
  }
  const user = await getAuthenticatedUser();
  if (!user) throw new Error('Cognito did not return an authenticated user.');
  return user;
}

export async function signOutAccount(): Promise<void> {
  await configureAuth();
  const { signOut } = await import('aws-amplify/auth');
  await signOut();
}
