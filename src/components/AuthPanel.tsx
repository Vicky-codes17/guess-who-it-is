import React, { useState } from 'react';
import { motion } from 'motion/react';
import { KeyRound } from 'lucide-react';

type AuthMode = 'signIn' | 'signUp' | 'confirm';

interface AuthPanelProps {
  busy: boolean;
  onSignIn: (email: string, password: string) => Promise<void>;
  onSignUp: (email: string, password: string, name: string) => Promise<boolean>;
  onConfirm: (email: string, password: string, code: string) => Promise<void>;
}

export const AuthPanel: React.FC<AuthPanelProps> = ({
  busy,
  onSignIn,
  onSignUp,
  onConfirm,
}) => {
  const [mode, setMode] = useState<AuthMode>('signIn');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    try {
      if (mode === 'signIn') {
        await onSignIn(email.trim(), password);
      } else if (mode === 'signUp') {
        const needsConfirmation = await onSignUp(email.trim(), password, name.trim());
        if (needsConfirmation) setMode('confirm');
      } else {
        await onConfirm(email.trim(), password, code.trim());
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
          {mode === 'confirm'
            ? 'Confirm your email'
            : mode === 'signUp'
              ? 'Create your account'
              : 'Sign in to your jar'}
        </h2>
      </div>
      <p className="text-xs text-[#4c5372] mb-4">
        {mode === 'confirm'
          ? `Enter the confirmation code sent to ${email}.`
          : 'Your account keeps your jars and memories private.'}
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
        {mode !== 'confirm' && (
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
        {mode !== 'confirm' && (
          <label className="block text-xs font-medium text-[#4c5372]">
            Password
            <input
              type="password"
              autoComplete={mode === 'signIn' ? 'current-password' : 'new-password'}
              minLength={8}
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="mt-1 w-full rounded-xl bg-white/85 border-2 border-[#1e2442]/18 px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#d69824]"
            />
          </label>
        )}
        {mode === 'confirm' && (
          <label className="block text-xs font-medium text-[#4c5372]">
            Confirmation code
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

      {error && <p className="mt-3 text-xs text-red-700">{error}</p>}

      <button
        type="submit"
        disabled={busy}
        className="btn-gold mt-5 w-full min-h-[46px] rounded-xl px-4 py-2.5 text-sm font-semibold cursor-pointer disabled:opacity-60"
      >
        {busy
          ? 'One moment…'
          : mode === 'confirm'
            ? 'Confirm and sign in'
            : mode === 'signUp'
              ? 'Create account'
              : 'Sign in'}
      </button>

      {mode !== 'confirm' && (
        <button
          type="button"
          onClick={() => {
            setError(null);
            setMode(mode === 'signIn' ? 'signUp' : 'signIn');
          }}
          className="mt-3 w-full min-h-[40px] text-xs text-[#4c5372] hover:text-[#1e2442] underline underline-offset-4 cursor-pointer"
        >
          {mode === 'signIn'
            ? 'New here? Create an account'
            : 'Already have an account? Sign in'}
        </button>
      )}
    </motion.form>
  );
};
