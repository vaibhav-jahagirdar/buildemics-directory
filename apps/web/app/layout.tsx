import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import '@fontsource-variable/inter';
import './globals.css';
import { Providers } from './providers';

export const metadata: Metadata = {
  title: 'Buildemics Student Directory',
  description: 'A public directory for students to share their research, projects, and skills.',
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="en">
      <body>
        <a className="skip-link" href="#page-content">Skip to content</a>
        <header className="site-header">
          <nav className="site-nav" aria-label="Main navigation">
            <Link className="site-brand" href="/"><i className="brand-mark" aria-hidden="true" />Buildemics<span aria-hidden="true">.</span></Link>
            <div className="site-nav-actions">
              <Link href="/students">Directory</Link>
              <Link className="auth-button" href="/sign-in">Student sign-in</Link>
            </div>
          </nav>
        </header>
        <div id="page-content" tabIndex={-1}><Providers>{children}</Providers></div>
      </body>
    </html>
  );
}
