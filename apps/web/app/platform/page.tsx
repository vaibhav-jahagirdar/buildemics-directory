import type { Metadata } from 'next';
import { PlatformPortal } from '../../features/platform/components/portal';

export const metadata: Metadata = {
  title: 'Buildemics Platform',
  robots: { index: false, follow: false },
};

export default async function PlatformPage({ searchParams }: { searchParams: Promise<{ auth?: string | string[] }> }) {
  const { auth } = await searchParams;
  return <PlatformPortal loginFailed={auth === 'failed'} />;
}
