export function publicSiteOrigin() {
  const configured = process.env.PUBLIC_SITE_URL?.trim();
  if (!configured && process.env.NODE_ENV === 'production') {
    throw new Error('Set PUBLIC_SITE_URL for production.');
  }
  const url = URL.parse(configured || 'http://localhost:3000');
  if (!url || url.username || url.password || url.search || url.hash || url.pathname !== '/' ||
      (url.protocol !== 'https:' && !(url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)))) {
    throw new Error('PUBLIC_SITE_URL must be the canonical HTTPS origin.');
  }
  return url.origin;
}

export const publicStudentPath = (slug: string) => `/students/${encodeURIComponent(slug)}`;

interface DiscoveryPage {
  profiles: { slug: string; displayName: string; lastModified: string }[];
  hasMore: boolean;
}

async function directoryDiscovery<T>(path: string): Promise<T> {
  const origin = process.env.API_ORIGIN || 'http://127.0.0.1:4000';
  const response = await fetch(`${origin}/api/directory/${path}`, { cache: 'no-store', signal: AbortSignal.timeout(6000) });
  if (!response.ok) throw new Error('Public profile discovery is temporarily unavailable.');
  return response.json() as Promise<T>;
}

export function getDiscoveryProfiles(input: { from?: string; until?: string; limit?: number } = {}) {
  const params = new URLSearchParams();
  if (input.from) params.set('from', input.from);
  if (input.until) params.set('until', input.until);
  if (input.limit) params.set('limit', String(input.limit));
  return directoryDiscovery<DiscoveryPage>(`discovery${params.size ? `?${params}` : ''}`);
}

export const getSitemapBoundaries = () => directoryDiscovery<{ boundaries: string[] }>('sitemap-boundaries');

export function discoveryUnavailable() {
  return new Response('Public profile discovery is temporarily unavailable.\n', {
    status: 503, headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'Retry-After': '60' },
  });
}

const xmlEscapes = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' };
const xmlText = (value: string) => value.replace(/[&<>"']/g, (character) => xmlEscapes[character as keyof typeof xmlEscapes]);

export function sitemapResponse(origin: string, profiles: DiscoveryPage['profiles'], includePublicPages: boolean) {
  const entries = [
    ...(includePublicPages ? ['/', '/students'].map((path) => ({ path, lastModified: null })) : []),
    ...profiles.map(({ slug, lastModified }) => ({ path: publicStudentPath(slug), lastModified })),
  ];
  return xmlResponse('urlset', entries.map(({ path, lastModified }) =>
    `  <url><loc>${xmlText(origin + path)}</loc>${lastModified ? `<lastmod>${xmlText(lastModified)}</lastmod>` : ''}</url>`));
}

// Slugs contain hyphens and ASCII letters/digits, while the range separator is a tilde.
export function sitemapIndexResponse(origin: string, boundaries: string[]) {
  const limits = ['', ...boundaries, ''];
  return xmlResponse('sitemapindex', limits.slice(0, -1).map((from, index) =>
    `  <sitemap><loc>${xmlText(`${origin}/sitemap-${from}~${limits[index + 1]}.xml`)}</loc></sitemap>`));
}

function xmlResponse(root: 'urlset' | 'sitemapindex', items: string[]) {
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<${root} xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${items.join('\n')}\n</${root}>\n`, {
    headers: { 'Content-Type': 'application/xml; charset=utf-8', 'Cache-Control': 'no-store' },
  });
}
