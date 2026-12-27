import { useEffect, useId, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import type { AuthResponse } from '../../shared/types';
import { api, ApiError } from './api';
import { CloseIcon, EyeIcon, EyeOffIcon } from './icons';

interface AuthModalProps {
  initialMode: 'login' | 'signup';
  onClose: () => void;
  onAuth: (auth: AuthResponse) => void;
}

export function AuthModal({ initialMode, onClose, onAuth }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'signup'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const firstFieldRef = useRef<HTMLInputElement>(null);
  const titleId = useId();
  const errorId = useId();

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    firstFieldRef.current?.focus();
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  useEffect(() => {
    firstFieldRef.current?.focus();
  }, [mode]);

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Escape') {
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key !== 'Tab' || !dialogRef.current) return;
    const focusable = dialogRef.current.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), [href], [tabindex]:not([tabindex="-1"])',
    );
    if (focusable.length === 0) return;
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    if (event.shiftKey && document.activeElement === first) {
      event.preventDefault();
      last.focus();
    } else if (!event.shiftKey && document.activeElement === last) {
      event.preventDefault();
      first.focus();
    }
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (busy) return;
    setError(null);
    setBusy(true);
    try {
      const auth = mode === 'signup'
        ? await api.signup({ name: name.trim(), email: email.trim(), password })
        : await api.login({ email: email.trim(), password });
      onAuth(auth);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <div
        className="auth-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        ref={dialogRef}
        onKeyDown={onKeyDown}
      >
        <button type="button" className="icon-button modal-close" onClick={onClose} aria-label="Close sign in dialog">
          <CloseIcon width={20} height={20} />
        </button>
        <div className="auth-brand">
          <span className="auth-brand-dot" aria-hidden="true" />
          Krikbuzz Live
        </div>
        <h2 id={titleId} className="auth-title">
          {mode === 'login' ? 'Welcome back to the stands' : 'Join the match centre'}
        </h2>
        <p className="auth-sub">
          {mode === 'login'
            ? 'Sign in to predict overs, join fan chat and climb the leaderboard.'
            : 'Create a free fan account. Predict overs, chat live and track your points.'}
        </p>

        <div className="auth-tabs" role="tablist" aria-label="Account action">
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            className={`auth-tab ${mode === 'login' ? 'is-active' : ''}`}
            onClick={() => { setMode('login'); setError(null); }}
          >
            Log in
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'signup'}
            className={`auth-tab ${mode === 'signup' ? 'is-active' : ''}`}
            onClick={() => { setMode('signup'); setError(null); }}
          >
            Sign up
          </button>
        </div>

        <form className="auth-form" onSubmit={submit} noValidate>
          {mode === 'signup' && (
            <label className="field">
              <span className="field-label">Display name</span>
              <input
                ref={firstFieldRef}
                className="text-input"
                type="text"
                autoComplete="name"
                required
                maxLength={60}
                placeholder="e.g. Asha"
                value={name}
                onChange={(event) => setName(event.target.value)}
              />
            </label>
          )}
          <label className="field">
            <span className="field-label">Email</span>
            <input
              ref={mode === 'login' ? firstFieldRef : undefined}
              className="text-input"
              type="email"
              autoComplete="email"
              required
              placeholder="you@example.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          <label className="field">
            <span className="field-label">Password</span>
            <div className="password-field">
              <input
                className="text-input"
                type={showPassword ? 'text' : 'password'}
                autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                required
                minLength={mode === 'signup' ? 6 : undefined}
                maxLength={128}
                placeholder={mode === 'signup' ? 'At least 6 characters' : 'Your password'}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                aria-describedby={error ? errorId : undefined}
              />
              <button
                type="button"
                className="password-toggle"
                onClick={() => setShowPassword((value) => !value)}
                aria-label={showPassword ? 'Hide password' : 'Show password'}
                aria-pressed={showPassword}
              >
                {showPassword ? <EyeOffIcon width={18} height={18} /> : <EyeIcon width={18} height={18} />}
              </button>
            </div>
          </label>

          {error && (
            <div className="form-error" role="alert" id={errorId}>
              {error}
            </div>
          )}

          <button type="submit" className="button button-primary auth-submit" disabled={busy}>
            {busy ? 'Please wait…' : mode === 'login' ? 'Log in' : 'Create fan account'}
          </button>
        </form>
        <p className="auth-foot">
          Fan accounts can predict and chat. Match simulation is admin-only and enforced by the server.
        </p>
      </div>
    </div>
  );
}
