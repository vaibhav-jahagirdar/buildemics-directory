'use client';

import styles from '../styles.module.css';
import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import type { FormEvent } from 'react';
import { platformAccessKey, platformSessionKey } from '../../../lib/query-keys';
import { useSignOut } from '../../auth/hooks';
import { GoogleSignIn, SignInScreen } from '../../auth/components/sign-in-screen';
import { EmailSignIn } from '../../auth/components/email-sign-in';
import { acceptInvitation, cancelInvitation, createInvitation, revokeAdmin, updateResearcherBadge } from '../api';
import { usePlatformAccess, usePlatformSession } from '../hooks';

export function PlatformPortal({ loginFailed }: { loginFailed: boolean }) {
  const client = useQueryClient();
  const session = usePlatformSession();
  const role = session.data?.role;
  const access = usePlatformAccess(role === 'owner');
  const [invitationCode, setInvitationCode] = useState('');
  const [message, setMessage] = useState('');
  const action = useMutation({
    mutationFn: (work: () => Promise<void>) => work(),
    onMutate: () => { setMessage(''); },
  });
  const logout = useSignOut();
  const busy = action.isPending || logout.isPending;

  function refreshAccess() {
    return client.invalidateQueries({ queryKey: platformAccessKey });
  }

  function submit(work: (values: FormData) => Promise<void>) {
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
        setMessage('Admin access activated.');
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

  return (
    <main className={`content-page ${styles.portal} page-enter`}>
      <header className="page-heading"><h1>Buildemics Platform</h1></header>
      {(role === 'owner' || role === 'admin') && (
        <form onSubmit={submit(async (values) => {
          await updateResearcherBadge({
            slug: String(values.get('slug') ?? '').trim(),
            isResearcher: values.get('badge') === 'grant',
          });
          setMessage('Researcher badge updated.');
        })}>
          <h2>Researcher badge</h2>
          <label>Profile slug<input className="form-control" name="slug" placeholder="asha-rao" required maxLength={80} /></label>
          <label>Action<select className="form-control" name="badge"><option value="grant">Grant badge</option><option value="remove">Remove badge</option></select></label>
          <button className="auth-button" disabled={busy}>Update badge</button>
        </form>
      )}
      {role === 'owner' && (
        <section aria-labelledby="admin-access">
          <h2 id="admin-access">Admin access</h2>
          <form onSubmit={submit(async (values) => {
            setInvitationCode('');
            const { code } = await createInvitation(String(values.get('email') ?? ''));
            setInvitationCode(code);
            await refreshAccess();
          })}>
            <label>Admin email<input className="form-control" name="email" type="email" required maxLength={254} /></label>
            <button className="auth-button" disabled={busy}>Create invitation</button>
          </form>
          {invitationCode && (
            <label>Share this one-time code with the invitee for <code>/platform</code>
              <input className="form-control" readOnly value={invitationCode} onFocus={(event) => event.currentTarget.select()} />
            </label>
          )}
          {access.data && (
            <>
              <h3>Pending invitations</h3>
              {access.data.invitations.length === 0 ? <p>No pending invitations.</p> : (
                <ul>
                  {access.data.invitations.map(({ id, email }) => (
                    <li key={id}>{email}{' '}
                      <button className="platform-secondary" disabled={busy} onClick={() => action.mutate(async () => {
                        await cancelInvitation(id);
                        setInvitationCode('');
                        await refreshAccess();
                      })}>Cancel invitation</button>
                    </li>
                  ))}
                </ul>
              )}
              <h3>Active admins</h3>
              {access.data.admins.length === 0 ? <p>No admins yet.</p> : (
                <ul>
                  {access.data.admins.map(({ user_id, email }) => (
                    <li key={user_id}>{email}{' '}
                      <button className="platform-secondary" disabled={busy} onClick={() => action.mutate(async () => {
                        await revokeAdmin(user_id);
                        await refreshAccess();
                      })}>Revoke access</button>
                    </li>
                  ))}
                </ul>
              )}
            </>
          )}
        </section>
      )}
      {(role === 'owner' || role === 'admin') && (
        <button className="platform-secondary" disabled={busy} onClick={() => {
          setMessage('');
          logout.mutate(undefined, { onSuccess: () => setInvitationCode('') });
        }}>{logout.isPending ? 'Signing out…' : 'Sign out'}</button>
      )}
      {(session.error || access.error || action.error || logout.error) &&
        <p className="profile-message" role="alert">{(session.error || access.error || action.error || logout.error)?.message}</p>}
      {message && <p role="status">{message}</p>}
    </main>
  );
}
