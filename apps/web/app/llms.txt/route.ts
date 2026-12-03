import { discoveryUnavailable, getDiscoveryProfiles, publicSiteOrigin, publicStudentPath } from '../../lib/discovery.server';

export const dynamic = 'force-dynamic';

function markdownLabel(name: string) {
  return name.replace(/[\p{C}\p{Z}]+/gu, ' ').trim().replace(/[\\[\]<>`*_&!]/g, '\\$&');
}

export async function GET() {
  try {
    const origin = publicSiteOrigin();
    const { profiles } = await getDiscoveryProfiles({ limit: 12 });
    const lines = [
      '# Buildemics Student Directory', '',
      '> A public directory of student research, projects, and skills that students have chosen to publish.', '',
      'Each student has a canonical profile page with their public work. Use that page when citing a student or project. The Buildemics Researcher badge identifies students marked by Buildemics as having completed its research programme.', '',
      '## Directory', '',
      `- [Browse students](${origin}/students): Search published profiles and filter by skill, subject, grade, or project title.`,
      `- [Profile sitemap](${origin}/sitemap.xml): Discover all currently published profile URLs.`,
    ];
    if (profiles.length) {
      lines.push('', '## Sample published profiles', '',
        ...profiles.map(({ slug, displayName }) => `- [${markdownLabel(displayName) || slug}](${origin}${publicStudentPath(slug)})`));
    }
    return new Response(lines.join('\n') + '\n', {
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
    });
  } catch (error) {
    console.error('Could not render llms.txt.', error);
    return discoveryUnavailable();
  }
}
