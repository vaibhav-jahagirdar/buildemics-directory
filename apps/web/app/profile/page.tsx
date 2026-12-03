import type { Metadata } from 'next';
import { ProfileEditor } from '../../features/profile/components/editor';

export const metadata: Metadata = { title: 'My profile | Buildemics', robots: { index: false, follow: false } };

export default function ProfileEditorPage() {
  return <ProfileEditor />;
}
