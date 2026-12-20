import React, { useState } from 'react';
import { motion } from 'motion/react';
import { KeyRound } from 'lucide-react';

type AuthMode = 'signIn' | 'signUp' | 'confirmSignUp' | 'confirmSignIn';

interface AuthPanelProps {
  busy: boolean;
  onSignIn: (email: string) => Promise<boolean>;
  onSignUp: (email: string, name: string) => Promise<boolean>;
  onConfirmSignUp: (email: string, code: string) => Promise<void>;
  onConfirmSignIn: (code: string) => Promise<void>;
}

export const AuthPanel: React.FC<AuthPanelProps> = ({
  busy,
  onSignIn,
  onSignUp,
  onConfirmSignUp,
  onConfirmSignIn,
}) => {
  const [mode, setMode] = useState<AuthMode>('signIn');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    try {
      if (mode === 'signIn') {
        if (await onSignIn(email.trim())) setMode('confirmSignIn');
      } else if (mode === 'signUp') {
        if (await onSignUp(email.trim(), name.trim())) setMode('confirmSignUp');
      } else if (mode === 'confirmSignUp') {
        await onConfirmSignUp(email.trim(), code.trim());
      } else {
        await onConfirmSignIn(code.trim());
      }
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Authentication failed.');
    }
  };

  return (
    <motion.form
      initial={{ opacity: 0, y: 12, rotate: -0.6 }}
      animate={{ opacity: 1, y: 0, rotate: -0.3 }}
      onSubmit={handleSubmit}
      className="paper-surface mt-7 w-full max-w-sm rounded-2xl p-6 text-left text-[#1e2442]"
    >
      <div className="flex items-center gap-2 mb-1">
        <KeyRound className="w-4 h-4 text-[#b87b0f]" />
        <h2 className="font-serif text-xl font-bold">
          {mode === 'confirmSignUp' || mode === 'confirmSignIn'
            ? 'Check your email'
            : mode === 'signUp'
              ? 'Create your account'
              : 'Sign in to your jar'}
        </h2>
      </div>
      <p className="text-xs text-[#4c5372] mb-4">
        {mode === 'confirmSignUp'
          ? `Enter the account confirmation code sent to ${email}.`
          : mode === 'confirmSignIn'
            ? `Enter the sign-in code sent to ${email}.`
            : mode === 'signUp'
              ? 'Enter your name and email to create your account.'
              : 'Enter your email and we will send you a sign-in code.'}
      </p>

      <div className="space-y-3">
        {mode === 'signUp' && (
          <label className="block text-xs font-medium text-[#4c5372]">
            Your name
            <input
              type="text"
              maxLength={40}
              required
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="mt-1 w-full rounded-xl bg-white/85 border-2 border-[#1e2442]/18 px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#d69824]"
            />
          </label>
        )}
        {mode !== 'confirmSignUp' && mode !== 'confirmSignIn' && (
          <label className="block text-xs font-medium text-[#4c5372]">
            Email
            <input
              type="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="mt-1 w-full rounded-xl bg-white/85 border-2 border-[#1e2442]/18 px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#d69824]"
            />
          </label>
        )}
        {(mode === 'confirmSignUp' || mode === 'confirmSignIn') && (
          <label className="block text-xs font-medium text-[#4c5372]">
            Email code
            <input
              type="text"
              inputMode="numeric"
              autoComplete="one-time-code"
              required
              value={code}
              onChange={(event) => setCode(event.target.value)}
              className="mt-1 w-full rounded-xl bg-white/85 border-2 border-[#1e2442]/18 px-3.5 py-2.5 text-sm tracking-widest focus:outline-none focus:border-[#d69824]"
            />
          </label>
        )}
      </div>

      <button
        type="submit"
        disabled={busy}
        className="btn-gold mt-5 w-full min-h-[46px] rounded-xl px-4 py-2.5 text-sm font-semibold cursor-pointer disabled:opacity-60"
      >
        {busy
          ? 'One moment…'
          : mode === 'confirmSignUp'
            ? 'Confirm account'
            : mode === 'confirmSignIn'
              ? 'Verify and sign in'
            : mode === 'signUp'
              ? 'Get sign-up code'
              : 'Get sign-in code'}
      </button>

      {error && <p className="mt-3 text-xs text-red-700">{error}</p>}

      {(mode === 'confirmSignUp' || mode === 'confirmSignIn') && (
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setCode('');
            setError(null);
            setMode('signIn');
          }}
          className="mt-3 w-full min-h-[40px] text-xs text-[#4c5372] hover:text-[#1e2442] underline underline-offset-4 cursor-pointer disabled:opacity-60"
        >
          Back to sign in
        </button>
      )}

      {mode === 'signIn' && (
        <button
          type="button"
          disabled={busy}
          onClick={() => {
            setError(null);
            setMode('signUp');
          }}
          className="mt-3 w-full min-h-[40px] text-xs text-[#4c5372] hover:text-[#1e2442] underline underline-offset-4 cursor-pointer disabled:opacity-60"
        >
          New here? Create an account
        </button>
      )}

      {mode === 'signUp' && (
        <>
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setError(null);
              setMode('signIn');
            }}
            className="mt-3 w-full min-h-[40px] text-xs text-[#4c5372] hover:text-[#1e2442] underline underline-offset-4 cursor-pointer disabled:opacity-60"
          >
            Already have an account? Sign in
          </button>
        </>
      )}
    </motion.form>
  );
};
