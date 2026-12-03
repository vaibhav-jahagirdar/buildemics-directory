import type { Metadata } from 'next';
import { SignInScreen } from '../../features/auth/components/sign-in-screen';
import { StudentSession } from '../../features/auth/components/student-session';

export const metadata: Metadata = {
  title: 'Student sign-in | Buildemics',
  robots: { index: false, follow: false },
};

export default async function SignInPage({ searchParams }: { searchParams: Promise<{ auth?: string | string[] }> }) {
  const { auth } = await searchParams;
  return <SignInScreen audience="student"><StudentSession loginFailed={auth === 'failed'} /></SignInScreen>;
}
