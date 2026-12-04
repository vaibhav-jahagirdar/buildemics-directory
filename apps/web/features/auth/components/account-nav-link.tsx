'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import styles from '../styles.module.css';
import { useSession, useSignOut } from '../hooks';

export function AccountNavLink() {
  const session = useSession();
  const logout = useSignOut();
  const pathname = usePathname();
  if (!session.data) return <Link className="auth-button" href="/sign-in">Student sign-in</Link>;
  return pathname === '/profile'
    ? <div className={styles.profileNav}>
        <Link href="/profile" aria-current="page">My profile</Link>
        <button className="platform-secondary" disabled={logout.isPending} onClick={() => logout.mutate()}>
          {logout.isPending ? 'Signing out…' : 'Sign out'}
        </button>
        {logout.isError && <span role="alert" className="profile-note"> {logout.error.message}</span>}
      </div>
    : <Link className="auth-button" href="/profile">My profile</Link>;
}
