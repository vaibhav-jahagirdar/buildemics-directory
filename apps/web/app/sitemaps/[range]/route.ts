import { discoveryUnavailable, getDiscoveryProfiles, publicSiteOrigin, sitemapResponse } from '../../../lib/discovery.server';

export const dynamic = 'force-dynamic';

const rangeSlug = /^(?:[a-z0-9]+(?:-[a-z0-9]+)*)?$/;

export async function GET(_request: Request, { params }: { params: Promise<{ range: string }> }) {
  const { range } = await params;
  const [from, until, extra] = range.slice(0, -4).split('~');
  if (!range.endsWith('.xml') || from === undefined || until === undefined || (!from && !until) || extra !== undefined || !rangeSlug.test(from) ||
      !rangeSlug.test(until) || from.length > 80 || until.length > 80 || (from && until && from >= until)) {
    return new Response(null, { status: 404 });
  }
  try {
    const origin = publicSiteOrigin();
    // Leave room for profiles published between a crawler reading the index and a shard.
    const { profiles, hasMore } = await getDiscoveryProfiles({ from, until, limit: 49998 });
    if (!hasMore) return sitemapResponse(origin, profiles, !from);
  } catch (error) {
    console.error('Could not render the public sitemap range.', error);
  }
  return discoveryUnavailable();
}
