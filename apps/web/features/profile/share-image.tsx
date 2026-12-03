import { ImageResponse } from 'next/og';
import type { PublicProfile } from '@buildemics/contracts/profile';
import { shareImageSize } from './share';

const palette = {
  ink: '#252829', spark: '#5c1fd0', deep: '#2f1aa3', lilac: '#ba8cee', lavender: '#f4f2ff', chalk: '#f1f5f6',
};

export function createProfileShareImage(profile: PublicProfile) {
  const { cardProject, displayName, headline, isBuildemicsResearcher } = profile;
  return new ImageResponse(
    <div style={{
      width: '100%', height: '100%', display: 'flex', flexDirection: 'column', background: palette.chalk,
      color: palette.ink, padding: '49px 65px 48px', borderLeft: `14px solid ${palette.spark}`,
    }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', height: 44 }}>
        <div style={{ display: 'flex', alignItems: 'center', fontSize: 34, fontWeight: 700, color: palette.deep, letterSpacing: '-1px' }}>
          Buildemics<span style={{ color: palette.spark }}>.</span>
        </div>
        {isBuildemicsResearcher && <div style={{
          display: 'flex', background: palette.lavender, color: palette.deep, border: `1px solid ${palette.lilac}`,
          borderRadius: 24, padding: '8px 19px', fontSize: 19, fontWeight: 700,
        }}>Buildemics Researcher</div>}
      </div>
      <div style={{
        display: 'flex', flexDirection: 'column', justifyContent: 'center', flex: 1, gap: 16,
        padding: '22px 0', overflow: 'hidden',
      }}>
        <div style={{
          fontSize: displayName.length > 45 ? 49 : 70, letterSpacing: '-2px', lineHeight: 1.08,
          fontWeight: 700, lineClamp: 2, overflow: 'hidden', overflowWrap: 'break-word',
        }}>{displayName}</div>
        <div style={{ fontSize: 31, lineHeight: 1.28, lineClamp: 2, overflow: 'hidden', overflowWrap: 'break-word' }}>{headline}</div>
      </div>
      {cardProject && <div style={{
        display: 'flex', flexDirection: 'column', borderRadius: 18, padding: '21px 26px', gap: 7,
        background: palette.lavender, border: `1px solid ${palette.lilac}`,
      }}>
        <div style={{ fontSize: 18, fontWeight: 700, color: palette.deep }}>
          {cardProject.kind === 'research' ? 'Featured research' : 'Featured project'}
        </div>
        <div style={{
          fontSize: 30, lineHeight: 1.22, fontWeight: 700, lineClamp: 2, overflow: 'hidden', overflowWrap: 'break-word',
        }}>{cardProject.title}</div>
      </div>}
    </div>,
    { ...shareImageSize, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } },
  );
}
