import { getPublicProfile } from '../../../../features/profile/api.server';
import { createProfileShareImage } from '../../../../features/profile/share-image';

export const dynamic = 'force-dynamic';

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const profile = await getPublicProfile(slug);
  if (!profile) return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });
  return createProfileShareImage(profile);
}
