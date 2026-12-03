import type { MetadataRoute } from 'next';
import { publicSiteOrigin } from '../lib/discovery.server';

export const dynamic = 'force-dynamic';

export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: '*', allow: '/', disallow: '/api/' },
      { userAgent: 'OAI-SearchBot', allow: '/', disallow: '/api/' },
      { userAgent: 'GPTBot', disallow: '/' },
    ],
    sitemap: `${publicSiteOrigin()}/sitemap.xml`,
  };
}
