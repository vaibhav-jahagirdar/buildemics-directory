import { discoveryUnavailable, getDiscoveryProfiles, getSitemapBoundaries, publicSiteOrigin,
  sitemapIndexResponse, sitemapResponse } from '../../lib/discovery.server';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const origin = publicSiteOrigin();
    const { profiles, hasMore } = await getDiscoveryProfiles();
    if (!hasMore) return sitemapResponse(origin, profiles, true);

    const { boundaries } = await getSitemapBoundaries();
    if (boundaries.length) return sitemapIndexResponse(origin, boundaries);
    // The directory shrank between the two reads.
    const refreshed = await getDiscoveryProfiles();
    if (!refreshed.hasMore) return sitemapResponse(origin, refreshed.profiles, true);
  } catch (error) {
    console.error('Could not render the public sitemap.', error);
  }
  return discoveryUnavailable();
}
