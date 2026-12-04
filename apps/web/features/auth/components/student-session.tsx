'use client';

import Link from 'next/link';
import { LockKeyhole } from 'lucide-react';
import styles from '../styles.module.css';
import { useSession, useSignOut } from '../hooks';
import { GoogleSignIn } from './sign-in-screen';
import { EmailSignIn } from './email-sign-in';

export function StudentSession({ loginFailed }: { loginFailed: boolean }) {
  const session = useSession();
  const logout = useSignOut();

  if (session.isPending) return <p role="status">Checking your session…</p>;
  if (session.isError && !session.data) return <p role="alert">
    Sign-in is unavailable. <button type="button" className="text-button" onClick={() => void session.refetch()}>Try again</button>
  </p>;
  if (!session.data) return <>
    {loginFailed && <p role="alert">Google sign-in did not complete. Please try again.</p>}
    <GoogleSignIn />
    <EmailSignIn />
    <p className={styles.privacy}><LockKeyhole size={15} aria-hidden="true" />Your profile stays private until you publish it.</p>
  </>;

  return <>
    <div className="profile-actions">
      <Link className="auth-button" href="/profile">Open my profile</Link>
      <button className="platform-secondary" type="button" onClick={() => logout.mutate()} disabled={logout.isPending}>
        {logout.isPending ? 'Signing out…' : 'Sign out'}
      </button>
    </div>
    {logout.isError && <p role="alert">{logout.error.message}</p>}
  </>;
}
