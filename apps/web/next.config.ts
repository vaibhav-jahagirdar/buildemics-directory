import type { NextConfig } from 'next';

const apiOrigin = process.env.API_ORIGIN || 'http://127.0.0.1:4000';

const nextConfig: NextConfig = {
  // Keep canonical and robots tags in the HTML head for crawlers with no JavaScript.
  htmlLimitedBots: /.*/,
  experimental: { proxyClientMaxBodySize: '22mb' },
  async rewrites() {
    return [
      { source: '/api/:path*', destination: `${apiOrigin}/api/:path*` },
      { source: '/sitemap-:range([a-z0-9~-]+).xml', destination: '/sitemaps/:range.xml' },
    ];
  },
};

export default nextConfig;
