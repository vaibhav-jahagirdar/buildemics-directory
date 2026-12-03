'use client';

import Image from 'next/image';
import { useEffect, useId, useRef, useState } from 'react';
import styles from './profile-share.module.css';

export function ProfileShare({ title, headline, canonical, image }: {
  title: string;
  headline: string;
  canonical: string;
  image: { src: string; alt: string; width: number; height: number };
}) {
  const headingId = useId();
  const previewId = useId();
  const manualLink = useRef<HTMLInputElement>(null);
  const [copyStatus, setCopyStatus] = useState<'idle' | 'copied' | 'manual'>('idle');
  const [showPreview, setShowPreview] = useState(false);

  useEffect(() => {
    if (copyStatus === 'manual') manualLink.current?.focus();
  }, [copyStatus]);

  async function copyLink() {
    if (copyStatus === 'manual' && manualLink.current) {
      manualLink.current.focus();
      manualLink.current.select();
    }
    try {
      await navigator.clipboard.writeText(canonical);
      setCopyStatus('copied');
    } catch {
      setCopyStatus('manual');
    }
  }

  async function share() {
    if (typeof navigator.share !== 'function') {
      await copyLink();
      return;
    }
    try {
      await navigator.share({ title, text: headline, url: canonical });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return;
      await copyLink();
    }
  }

  return (
    <section className={`profile-section ${styles.panel}`} aria-labelledby={headingId}>
      <div className={styles.heading}>
        <div>
          <h2 id={headingId}>Share this profile</h2>
          <p>Anyone with the link can open this published profile.</p>
        </div>
        <div className={styles.actions}>
          <button type="button" className="auth-button" onClick={() => void share()}>Share</button>
          <button type="button" className="platform-secondary" onClick={() => void copyLink()}>Copy link</button>
        </div>
      </div>

      <p role="status" className={styles.feedback}>
        {copyStatus === 'copied' ? 'Link copied.' : copyStatus === 'manual' ? 'Copy the selected link manually.' : ''}
      </p>
      {copyStatus === 'manual' && (
        <label className="profile-field">Public profile link
          <input ref={manualLink} value={canonical} readOnly onFocus={(event) => event.currentTarget.select()} />
        </label>
      )}

      <button
        type="button"
        className={styles.previewToggle}
        aria-expanded={showPreview}
        aria-controls={previewId}
        onClick={() => setShowPreview((open) => !open)}
      >
        {showPreview ? 'Hide link preview' : 'View link preview'}
        <span aria-hidden="true">{showPreview ? '−' : '+'}</span>
      </button>
      <div id={previewId} hidden={!showPreview}>
        {showPreview && <Image {...image} className={styles.previewImage} unoptimized />}
      </div>
    </section>
  );
}
