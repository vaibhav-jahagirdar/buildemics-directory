'use client';

import { useState } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { platformAccessKey, platformSessionKey } from '../../../lib/query-keys';
import { ApiError } from '../../../lib/api';
import { cancelInvitation, createInvitation, revokeAdmin } from '../api';
import { usePlatformAccess } from '../hooks';
import styles from '../styles.module.css';

type Removal = { id: string; email: string; kind: 'invite' | 'admin' };

export function TeamAccess() {
  const client = useQueryClient();
  const access = usePlatformAccess(true);
  const [issued, setIssued] = useState<Awaited<ReturnType<typeof createInvitation>> | null>(null);
  const [removal, setRemoval] = useState<Removal | null>(null);
  const action = useMutation({
    mutationFn: (work: () => Promise<string>) => work(),
    onSuccess: () => client.invalidateQueries({ queryKey: platformAccessKey }),
    onError: (error) => {
      if (error instanceof ApiError && [401, 403].includes(error.status ?? 0)) {
        setIssued(null);
        void client.invalidateQueries({ queryKey: platformSessionKey });
      }
    },
  });

  function row(person: Removal, detail: string) {
    const invite = person.kind === 'invite';
    const confirming = removal?.kind === person.kind && removal.id === person.id;
    return <li key={person.id}>
      <div><strong>{person.email}</strong><small>{detail}</small></div>
      {confirming ? <div className={styles.confirm}>
        <span>{invite ? 'Invalidate this invitation code?' : 'End this admin’s staff access immediately?'}</span>
        <button className={styles.danger} disabled={action.isPending} onClick={() => action.mutate(async () => {
          if (invite) await cancelInvitation(person.id);
          else await revokeAdmin(person.id);
          if (issued?.invitation.id === person.id) setIssued(null);
          setRemoval(null);
          return invite ? `Invitation cancelled for ${person.email}.` : `Access revoked for ${person.email}.`;
        })}>Confirm {invite ? 'cancellation' : 'revocation'}</button>
        <button className="platform-secondary" disabled={action.isPending} onClick={() => setRemoval(null)}>Keep {invite ? 'invitation' : 'access'}</button>
      </div> : <button className={styles.rowAction} disabled={action.isPending} onClick={() => setRemoval(person)}>
        {invite ? 'Cancel invitation' : 'Revoke access'}
      </button>}
    </li>;
  }

  return <section className={styles.panel} id="team-access" aria-labelledby="team-heading">
    <h2 id="team-heading">Team access</h2>
    <p>Invite admins to manage researcher badges. Only owners can change staff access.</p>
    <form className={styles.invite} onSubmit={(event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const email = String(new FormData(form).get('email') ?? '').trim();
      action.mutate(async () => {
        const result = await createInvitation(email);
        setIssued(result);
        form.reset();
        return `Invitation created for ${result.invitation.email}.`;
      });
    }}>
      <label>Admin email<input className="form-control" type="email" name="email" placeholder="colleague@example.org" required maxLength={254} /></label>
      <button className="auth-button" disabled={action.isPending}>Create invitation</button>
    </form>
    {issued && <div className={styles.code}>
      <label>One-time code for {issued.invitation.email}
        <input className="form-control" readOnly value={issued.code} onFocus={(event) => event.currentTarget.select()} />
      </label>
      <p>Share this code privately. The recipient enters it at /platform after signing in with the invited email.</p>
    </div>}
    {action.error && <p className="profile-message" role="alert">{action.error.message}</p>}
    {action.data && <p className="profile-message" role="status">{action.data}</p>}
    {access.isPending && <p role="status">Loading team access…</p>}
    {access.isError ? <p role="alert">Could not load team access. <button className="text-button" onClick={() => void access.refetch()}>Try again</button></p> : access.data && <>
      <h3>Pending invitations <span>{access.data.invitations.length}</span></h3>
      {access.data.invitations.length ? <ul>{access.data.invitations.map(({ id, email, expires_at }) =>
        row({ id, email, kind: 'invite' }, `Expires ${new Date(expires_at).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}`))}</ul> : <p>No pending invitations.</p>}
      <h3>Active admins <span>{access.data.admins.length}</span></h3>
      {access.data.admins.length ? <ul>{access.data.admins.map(({ user_id, email }) =>
        row({ id: user_id, email, kind: 'admin' }, 'Admin'))}</ul> : <p>No active admins.</p>}
    </>}
  </section>;
}
