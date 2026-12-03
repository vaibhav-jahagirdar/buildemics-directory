import { createHash } from 'node:crypto';
import type { PublicProfile } from '@buildemics/contracts/profile';

export const shareImageSize = { width: 1200, height: 630 };

export function shareImageAlt(profile: Pick<PublicProfile, 'displayName' | 'headline' | 'cardProject'>) {
  return [profile.displayName, profile.headline, profile.cardProject?.title].filter(Boolean).join('. ');
}

export function shareImageUrl(canonical: string, profile: PublicProfile) {
  const { displayName, headline, cardProject, isBuildemicsResearcher } = profile;
  const version = createHash('sha256').update(JSON.stringify([displayName, headline, cardProject, isBuildemicsResearcher]))
    .digest('hex').slice(0, 16);
  return `${canonical}/share-image?v=${version}`;
}
