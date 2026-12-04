'use client';

import { BadgeCheck, LogOut, ShieldCheck, UsersRound } from 'lucide-react';
import { ApiError } from '../../../lib/api';
import styles from '../styles.module.css';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { FormEvent } from 'react';
import { platformSessionKey } from '../../../lib/query-keys';
import { useSignOut } from '../../auth/hooks';
import { GoogleSignIn, SignInScreen } from '../../auth/components/sign-in-screen';
import { EmailSignIn } from '../../auth/components/email-sign-in';
import { acceptInvitation, updateResearcherBadge } from '../api';
import { usePlatformSession } from '../hooks';

import { TeamAccess } from './team-access';

export function PlatformPortal({ loginFailed }: { loginFailed: boolean }) {
  const client = useQueryClient();
  const session = usePlatformSession();
  const role = session.data?.role;
  const action = useMutation({
    mutationFn: (work: () => Promise<string>) => work(),
    onError: (error) => {
      if (error instanceof ApiError && [401, 403].includes(error.status ?? 0)) void session.refetch();
    },
  });
  const logout = useSignOut();
  const busy = action.isPending || logout.isPending;

  function submit(work: (values: FormData) => Promise<string>) {
    return (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      const values = new FormData(event.currentTarget);
      if (!busy) action.mutate(() => work(values));
    };
  }

  if (session.isPending || session.isError && !session.data || session.data === null) {
    return <SignInScreen audience="staff">
      {session.isPending && <p role="status">Checking your access…</p>}
      {session.isError && !session.data && <p role="alert">
        Staff sign-in is unavailable. <button type="button" className="text-button" onClick={() => void session.refetch()}>Try again</button>
      </p>}
      {session.data === null && <>
        {loginFailed && <p role="alert">Google sign-in did not complete. Please try again.</p>}
        <GoogleSignIn staff />
        <EmailSignIn staff />
        <p>Staff access is by invitation.</p>
      </>}
    </SignInScreen>;
  }

  if (role === null) {
    return <SignInScreen audience="staff" invitation>
      <form className={styles.invitationForm} onSubmit={submit(async (values) => {
        await acceptInvitation(String(values.get('code') ?? '').trim());
        client.setQueryData(platformSessionKey, { role: 'admin' });
        return 'Admin access activated.';
      })}>
        <label className="profile-field">Invitation code
          <input className="form-control" name="code" type="password" required autoComplete="off" maxLength={43} />
        </label>
        <div className="profile-actions">
          <button className="auth-button" disabled={busy}>{action.isPending ? 'Accepting…' : 'Accept invitation'}</button>
          <button type="button" className="platform-secondary" disabled={busy} onClick={() => logout.mutate()}>
            {logout.isPending ? 'Signing out…' : 'Use another account'}
          </button>
        </div>
      </form>
      {(action.error || logout.error) && <p role="alert">{(action.error || logout.error)?.message}</p>}
    </SignInScreen>;
  }

  if (role !== 'owner' && role !== 'admin') return null;
  const owner = role === 'owner';
  return (
    <main className={`content-page ${styles.portal} page-enter`}>
      <header className={styles.heading}>
        <div>
          <span className={styles.role}><ShieldCheck size={16} />{owner ? 'Owner' : 'Admin'}</span>
          <h1>Staff workspace</h1>
          <p>{owner ? 'Manage programme badges and the people who can award them.' : 'Manage programme badges on student profiles.'}</p>
        </div>
        <button className="platform-secondary" disabled={busy} onClick={() => logout.mutate()}>
          <LogOut size={16} />{logout.isPending ? 'Signing out…' : 'Sign out'}
        </button>
      </header>
      {logout.error && <p className="profile-message" role="alert">{logout.error.message}</p>}
      <div className={styles.layout}>
        <nav className={styles.nav} aria-label="Staff workspace">
          <a href="#programme-badges"><BadgeCheck size={18} />Researcher badges</a>
          {owner && <a href="#team-access"><UsersRound size={18} />Team access</a>}
        </nav>
        <div className={styles.panels}>
          <section id="programme-badges" className={styles.panel} aria-labelledby="badge-heading">
            <h2 id="badge-heading">Researcher badges</h2>
            <p>Award the Buildemics Researcher badge when a student completes a Buildemics programme.</p>
            <form className={styles.form} onSubmit={submit(async (values) => {
              const input = String(values.get('profile') ?? '').trim();
              let slug = input;
              if (input.includes('/')) {
                const url = URL.parse(input, window.location.origin);
                slug = url?.origin === window.location.origin ? /^\/students\/([^/]+)\/?$/.exec(url.pathname)?.[1] ?? '' : '';
              }
              if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(slug) || slug.length > 80) {
                throw new Error('Enter a student profile link from this directory or its slug.');
              }
              const grant = values.get('badge') === 'grant';
              await updateResearcherBadge({ slug, isResearcher: grant });
              return `Badge ${grant ? 'granted to' : 'removed from'} ${slug}.`;
            })}>
              <label>Student profile<input className="form-control" name="profile" placeholder="Paste a profile link or slug" required /></label>
              <label>Badge action<select className="form-control" name="badge">
                <option value="grant">Grant badge</option><option value="remove">Remove badge</option>
              </select></label>
              <button className="auth-button" disabled={busy}>{action.isPending ? 'Updating…' : 'Update badge'}</button>
            </form>
            {action.error && <p className="profile-message" role="alert">{action.error.message}</p>}
            {action.data && <p className="profile-message" role="status">{action.data}</p>}
          </section>
          {owner && <TeamAccess />}
        </div>
      </div>
    </main>
  );
}
