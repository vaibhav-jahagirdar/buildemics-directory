import type { PublicProfile } from '@buildemics/contracts/profile';

export async function getPublicProfile(slug: string): Promise<PublicProfile | null> {
  const origin = process.env.API_ORIGIN || 'http://127.0.0.1:4000';
  const response = await fetch(`${origin}/api/profiles/public/${encodeURIComponent(slug)}`, { cache: 'no-store' });
  if (response.status === 404) return null;
  if (!response.ok) throw new Error('Could not load the public profile.');
  return response.json();
}
