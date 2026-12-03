import type { PublicProfile } from '@buildemics/contracts/profile';

export function profileStructuredData(profile: PublicProfile, canonical: string) {
  const personId = canonical + '#student';
  const topics = [...new Set([...profile.subjects, ...profile.skills])];
  const identities = profile.profileLinks.filter(({ kind }) => kind === 'github' || kind === 'linkedin').map(({ url }) => url);
  return {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    '@id': canonical,
    url: canonical,
    mainEntity: {
      '@type': 'Person',
      '@id': personId,
      name: profile.displayName,
      url: canonical,
      description: profile.headline,
      ...(topics.length ? { knowsAbout: topics } : {}),
      ...(identities.length ? { sameAs: [...new Set(identities)] } : {}),
    },
    ...(profile.projects.length ? { hasPart: profile.projects.map((project) => ({
      '@type': 'CreativeWork',
      name: project.title,
      ...(project.description ? { description: project.description } : {}),
      ...(project.topics.length ? { keywords: project.topics } : {}),
    })) } : {}),
  };
}

export function serializeJsonLd(value: unknown): string {
  // Text belongs inside a script element. Escape the character that could open a closing HTML tag.
  return JSON.stringify(value).replace(/</g, '\\u003c');
}
