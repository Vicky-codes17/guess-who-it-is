import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import type { User } from 'oidc-client-ts';
import { AuthProvider } from 'react-oidc-context';
import App from './App';
import { userManager } from './lib/auth';
import './index.css';

function handleSigninCallback(user?: User): void {
  const state = user?.state;
  const returnTo =
    typeof state === 'object' &&
    state !== null &&
    'returnTo' in state &&
    typeof state.returnTo === 'string' &&
    state.returnTo.startsWith('/') &&
    !state.returnTo.startsWith('//')
      ? state.returnTo
      : '/';
  window.history.replaceState({}, document.title, returnTo);
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <AuthProvider userManager={userManager} onSigninCallback={handleSigninCallback}>
      <App />
    </AuthProvider>
  </StrictMode>,
);
