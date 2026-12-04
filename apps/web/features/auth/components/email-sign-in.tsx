'use client';

import { useState, type FormEvent } from 'react';
import { confirmEmail, requestPasswordReset, resendConfirmation, resetPassword, signInWithEmail, signUpWithEmail } from '../api';
import styles from '../styles.module.css';

const labels = {
  login: 'Sign in with email',
  signup: 'Create account',
  confirm: 'Confirm email',
  recover: 'Send reset code',
  reset: 'Reset password',
};
type Mode = keyof typeof labels;

export function EmailSignIn({ staff = false }: { staff?: boolean }) {
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const destination = staff ? '/platform' : '/profile';
  const newPassword = mode === 'signup' || mode === 'reset';
  const needsCode = mode === 'confirm' || mode === 'reset';

  function show(next: Mode, message = '') {
    setMode(next);
    setStatus(message);
    setError('');
  }

  async function run(work: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    setStatus('');
    try {
      await work();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : 'Something went wrong. Please try again.');
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const password = String(values.get('password') ?? '');
    const token = String(values.get('token') ?? '');

    void run(async () => {
      if (newPassword && password !== values.get('repeatPassword')) {
        setError('The passwords do not match.');
        return;
      }
      switch (mode) {
        case 'login':
          await signInWithEmail(email, password);
          window.location.assign(destination);
          break;
        case 'signup':
          if (await signUpWithEmail(email, password)) window.location.assign(destination);
          else show('confirm', 'Check your email for a confirmation code. If you already have an account, sign in.');
          break;
        case 'confirm':
          await confirmEmail(email, token);
          window.location.assign(destination);
          break;
        case 'recover':
          await requestPasswordReset(email);
          show('reset', 'If this email is registered, a password reset code will arrive shortly.');
          break;
        case 'reset':
          await resetPassword(email, token, password);
          show('login', 'Password updated. Sign in with your new password.');
          break;
      }
    });
  }

  return (
    <section aria-label="Email and password" className={styles.emailSection}>
      {(mode === 'login' || mode === 'signup') && <div className={styles.modePicker} role="group" aria-label="Email account options">
        <button type="button" aria-pressed={mode === 'login'} disabled={busy} onClick={() => show('login')}>Sign in</button>
        <button type="button" aria-pressed={mode === 'signup'} disabled={busy} onClick={() => show('signup')}>Create an account</button>
      </div>}
      {needsCode && <h2 className={styles.modeHeading}>{labels[mode]}</h2>}
      {mode === 'recover' && <h2 className={styles.modeHeading}>Reset your password</h2>}
      <form key={mode} className={styles.emailForm} onSubmit={submit}>
        <label className="profile-field">Email
          <input className="form-control" type="email" name="email" autoComplete="username" required maxLength={254}
            value={email} onChange={(event) => setEmail(event.target.value)} />
        </label>
        {needsCode && <label className="profile-field">{mode === 'reset' ? 'Password reset code' : 'Confirmation code'}
          <input className="form-control" name="token" inputMode="numeric" pattern="[0-9]{6,10}"
            autoComplete="one-time-code" required maxLength={10} />
        </label>}
        {(mode === 'login' || newPassword) && <label className="profile-field">{mode === 'reset' ? 'New password' : 'Password'}
          <input className="form-control" type="password" name="password" required
            minLength={newPassword ? 12 : undefined} maxLength={newPassword ? 72 : 256}
            autoComplete={newPassword ? 'new-password' : 'current-password'} />
          {newPassword && <small>Use at least 12 characters.</small>}
        </label>}
        {newPassword && <label className="profile-field">Confirm password
          <input className="form-control" type="password" name="repeatPassword" required autoComplete="new-password" maxLength={72} />
        </label>}
        <button className="auth-button" disabled={busy}>{busy ? 'Please wait…' : labels[mode]}</button>
        {mode === 'confirm' && <button className="text-button" type="button" disabled={busy}
          onClick={(event) => {
            const form = event.currentTarget.form;
            const input = form?.elements.namedItem('email');
            if (!(input instanceof HTMLInputElement) || !input.reportValidity()) return;
            void run(async () => {
              await resendConfirmation(email);
              setStatus('If your email is awaiting confirmation, a new code will arrive shortly.');
            });
          }}>Resend confirmation code</button>}
      </form>
      {status && <p role="status">{status}</p>}
      {error && <p role="alert">{error}</p>}
      <div className={styles.emailLinks}>
        {mode === 'login' ? <>
          <button className="text-button" type="button" disabled={busy} onClick={() => show('recover')}>Forgot password?</button>
          <button className="text-button" type="button" disabled={busy} onClick={() => show('confirm')}>Have a confirmation code?</button>
        </> : <>
          {mode === 'reset' && <button className="text-button" type="button" disabled={busy} onClick={() => show('recover')}>Request another code</button>}
          {mode === 'recover' && <button className="text-button" type="button" disabled={busy} onClick={() => show('reset')}>Have a reset code?</button>}
          <button className="text-button" type="button" disabled={busy} onClick={() => show('login')}>Back to sign-in</button>
        </>}
      </div>
    </section>
  );
}
