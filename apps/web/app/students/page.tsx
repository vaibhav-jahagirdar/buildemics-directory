import type { Metadata } from 'next';
import { publicSiteOrigin } from '../../lib/discovery.server';
import { Search, SlidersHorizontal, ArrowUpRight } from 'lucide-react';
import Link from 'next/link';
import {
  directoryFields, directoryHref, getDirectory, maxDirectoryPage, parseDirectorySearch,
  type DirectorySearchParams,
} from '../../features/directory/api.server';
import { PublicProfileCard } from '../../features/profile/components/public-profile';
import styles from '../../features/directory/styles.module.css';

type Props = { searchParams: Promise<DirectorySearchParams> };

export async function generateMetadata({ searchParams }: Props): Promise<Metadata> {
  const { filters, page } = parseDirectorySearch(await searchParams);
  return {
    title: 'Student directory | Buildemics',
    description: 'Explore published Buildemics student profiles, research, projects, and skills.',
    alternates: { canonical: publicSiteOrigin() + directoryHref(new URLSearchParams(), filters.size ? 1 : page) },
    robots: filters.size ? { index: false, follow: true } : undefined,
  };
}

export default async function Students({ searchParams }: Props) {
  const { filters, page } = parseDirectorySearch(await searchParams);
  const result = await getDirectory(filters, page);
  const suggestedSkills = new Map<string, string>();
  if (!filters.size) {
    for (const skill of result?.students.flatMap(({ skills }) => skills) ?? []) {
      const name = skill.trim();
      if (name) suggestedSkills.set(name.toLowerCase(), name);
      if (suggestedSkills.size === 3) break;
    }
  }
  const canGoBack = page > 1;
  const canGoForward = page < maxDirectoryPage && Boolean(result?.hasNextPage);

  return (
    <main className={`content-page ${styles.directory} page-enter`}>
      <div className={styles.hero}>
        <header>
          <h1>Explore student <span>work</span></h1>
          <p>Search by student, skill, or research question.</p>
        </header>
        <form action="/students" method="get" role="search" className={styles.search}>
          <div className={styles.searchRow}>
            <label className={`${styles.searchBox} research-search`}><Search aria-hidden="true" size={20} />
              <span className={styles.srOnly}>Search students</span>
              <input type="search" name="q" defaultValue={filters.get('q') ?? ''} maxLength={180}
                placeholder="Search the directory…" />
            </label>
            <button type="submit" className="auth-button">Search</button>
          </div>
          <details className={styles.filterPanel}>
            <summary><SlidersHorizontal size={16} />Filters</summary>
            <div className={styles.filters}>
              <label className="profile-field">Skill
                <input name="skill" defaultValue={filters.get('skill') ?? ''} maxLength={100} placeholder="e.g. Python" />
              </label>
              <label className="profile-field">Subject
                <input name="subject" defaultValue={filters.get('subject') ?? ''} maxLength={100} placeholder="e.g. Biology" />
              </label>
              <label className="profile-field">Grade
                <select name="grade" defaultValue={filters.get('grade') ?? ''}>
                  <option value="">Any grade</option>
                  {Array.from({ length: 12 }, (_, index) => index + 1).map((grade) =>
                    <option key={grade} value={grade}>Grade {grade}</option>)}
                </select>
              </label>
              <label className="profile-field">Project title
                <input name="project" defaultValue={filters.get('project') ?? ''} maxLength={160} placeholder="e.g. Urban heat" />
              </label>
              <button className="auth-button" type="submit">Apply filters</button>
            </div>
          </details>
        </form>
        {suggestedSkills.size > 0 && <nav className={styles.skillRow} aria-label="Suggested skills">
          <span>Try a skill</span>
          {Array.from(suggestedSkills.values(), (skill) =>
            <Link key={skill} href={directoryHref(new URLSearchParams({ skill }))}>{skill}</Link>)}
        </nav>}
        {filters.size > 0 && (
          <ul className={styles.activeFilters} aria-label="Active search and filters">
            {directoryFields.flatMap(({ name, label }) => {
              const value = filters.get(name);
              if (!value) return [];
              const remaining = new URLSearchParams(filters);
              remaining.delete(name);
              return <li key={name}><Link href={directoryHref(remaining)}
                aria-label={`Remove ${label.toLowerCase()} filter: ${value}`}>
                {label}: {value} <span aria-hidden="true">×</span>
              </Link></li>;
            })}
          </ul>
        )}
      </div>

      <section aria-labelledby="directory-results">
        <div className={styles.resultHeader}>
          <div className={styles.resultTitle}><h2 id="directory-results">{filters.size > 0 ? 'Search results' : 'Browse students'}</h2>
            {result && <span>{result.students.length} {result.students.length === 1 ? 'profile' : 'profiles'}{(canGoBack || canGoForward) && ' on this page'}</span>}
          </div>
          {filters.size > 0 ? <Link href="/students">Clear search and filters</Link> :
            <span className={styles.badgeKey}>Buildemics Researcher · Programme completed</span>}
        </div>
        {!result && <div className={styles.empty} role="status">
          <h3>The directory is temporarily unavailable</h3>
          <p><a href={directoryHref(filters, page)}>Try again</a></p>
        </div>}
        {result && result.students.length === 0 && <div className={styles.empty}>
          <h3>{filters.size > 0 ? 'No matching students' : canGoBack ? 'No students on this page' : 'No published profiles yet'}</h3>
          {filters.size > 0 && <p>Try a different search or remove a filter.</p>}
          {!filters.size && !canGoBack && <p><Link href="/sign-in">Create a student profile</Link></p>}
        </div>}
        {!!result?.students.length && <ul className={styles.cards}>
          {result.students.map((student) => (
            <li key={student.slug}>
              <Link prefetch={false} className={styles.cardLink} href={`/students/${encodeURIComponent(student.slug)}`}
                aria-label={`View ${student.displayName}’s profile`}>
                <PublicProfileCard profile={student} />
                <span className={styles.cardAction} aria-hidden="true">View profile <ArrowUpRight size={17} /></span>
              </Link>
            </li>
          ))}
        </ul>}
        {result && (canGoBack || canGoForward) && (
          <nav className={styles.pages} aria-label="Directory pagination">
            {canGoBack && <Link href={directoryHref(filters, page - 1)} className="platform-secondary" rel="prev">Previous</Link>}
            <span aria-current="page">Page {page}</span>
            {canGoForward && <Link href={directoryHref(filters, page + 1)} className="platform-secondary" rel="next">Next</Link>}
          </nav>
        )}
      </section>
    </main>
  );
}
