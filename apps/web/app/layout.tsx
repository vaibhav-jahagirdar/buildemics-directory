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
        <header className="site-header">
          <nav className="site-nav" aria-label="Main navigation">
            <Link className="site-brand" href="/">Buildemics<span aria-hidden="true">.</span></Link>
            <div className="site-nav-actions">
              <Link href="/students">Browse students</Link>
              <Link className="auth-button" href="/sign-in">Student sign-in</Link>
            </div>
          </nav>
        </header>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
