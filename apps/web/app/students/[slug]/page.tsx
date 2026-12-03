import type { Metadata } from 'next';
import { cache } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getPublicProfile } from '../../../features/profile/api.server';
import { publicSiteOrigin, publicStudentPath } from '../../../lib/discovery.server';
import { profileStructuredData, serializeJsonLd } from '../../../features/profile/discovery';
import { shareImageAlt, shareImageSize, shareImageUrl } from '../../../features/profile/share';
import { ProfileShare } from '../../../features/profile/components/profile-share';
import { PublicProfileContent } from '../../../features/profile/components/public-profile';

export const dynamic = 'force-dynamic';

type Props = { params: Promise<{ slug: string }> };

const loadPublishedProfile = cache(async (slug: string) => {
  const profile = await getPublicProfile(slug);
  if (!profile?.slug) notFound();
  return { profile, canonical: publicSiteOrigin() + publicStudentPath(profile.slug) };
});

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { profile, canonical } = await loadPublishedProfile((await params).slug);
  const title = `${profile.displayName} | Buildemics Student Directory`;
  const description = profile.headline;
  const image = { url: shareImageUrl(canonical, profile), ...shareImageSize, type: 'image/png', alt: shareImageAlt(profile) };
  return {
    title, description,
    alternates: { canonical },
    openGraph: { type: 'profile', siteName: 'Buildemics Student Directory', url: canonical, title, description, images: [image] },
    twitter: { card: 'summary_large_image', title, description, images: [image] },
  };
}

export default async function StudentProfilePage({ params }: Props) {
  const { profile, canonical } = await loadPublishedProfile((await params).slug);
  return <main className="content-page public-profile-page page-enter">
    <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: serializeJsonLd(profileStructuredData(profile, canonical)) }} />
    <p className="public-profile-back"><Link href="/students">← Back to student directory</Link></p>
    <PublicProfileContent profile={profile} afterHeader={
      <ProfileShare title={profile.displayName} headline={profile.headline} canonical={canonical}
        image={{ src: shareImageUrl(canonical, profile), alt: shareImageAlt(profile), ...shareImageSize }} />
    } />
  </main>;
}
