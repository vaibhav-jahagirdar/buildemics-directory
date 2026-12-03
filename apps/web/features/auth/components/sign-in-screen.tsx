import Link from 'next/link';
import type { ReactNode } from 'react';
import styles from '../styles.module.css';

export function SignInScreen({ audience, invitation = false, children }: {
  audience: 'student' | 'staff';
  invitation?: boolean;
  children: ReactNode;
}) {
  const staff = audience === 'staff';

  return (
    <main className={`${styles.shell} page-enter`}>
      <div className={styles.panel}>
        <div className={styles.intro}>
          <p className={styles.label}>{staff ? 'Buildemics Platform' : 'Buildemics Student Directory'}</p>
          <h1>{invitation ? 'Accept your invitation' : staff ? 'Staff sign-in' : 'Student sign-in'}</h1>
          <p>{invitation
            ? 'Enter your invitation code after signing in with the Google account it was issued to.'
            : staff
              ? 'Use the Google account associated with your Buildemics staff access or invitation.'
              : 'Use your Google account to create or manage your student profile.'}</p>
        </div>
        <div className={styles.controls}>{children}</div>
      </div>
      <nav className={styles.links} aria-label="Sign-in navigation">
        <Link href="/">Back to home</Link>
        <Link href={staff ? '/sign-in' : '/platform'}>{staff ? 'Student sign-in' : 'Staff sign-in'}</Link>
      </nav>
    </main>
  );
}

export function GoogleSignIn({ staff = false }: { staff?: boolean }) {
  return <a className={`platform-secondary ${styles.google}`} href={staff ? '/api/auth/login?portal=platform' : '/api/auth/login'}>
    Continue with Google
  </a>;
}
