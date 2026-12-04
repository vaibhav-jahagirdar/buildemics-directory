import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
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
          <p className={styles.label}><span className="brand-mark" aria-hidden="true" />{staff ? 'Buildemics Platform' : 'Buildemics Student Directory'}</p>
          <h1>{invitation ? 'Accept your invitation' : staff ? 'Staff sign-in' : 'Student sign-in'}</h1>
          <p>{invitation
            ? 'Enter your invitation code after signing in with the email address it was issued to.'
            : staff
              ? 'Sign in with the email address associated with your staff access or invitation.'
              : 'Sign in to create or manage your student profile.'}</p>
        </div>
        <div className={styles.controls}>{children}</div>
      </div>
      <nav className={styles.links} aria-label="Sign-in navigation">
        <Link href={staff ? '/' : '/students'}><ArrowLeft size={15} aria-hidden="true" />{staff ? 'Back to home' : 'Browse student work'}</Link>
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
