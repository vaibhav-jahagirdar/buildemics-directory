import { ArrowRight, ArrowUpRight, FileUp, NotebookPen, Search, Send } from 'lucide-react';
import Image from 'next/image';
import Link from 'next/link';
import { getDirectory } from '../features/directory/api.server';
import styles from '../features/landing/styles.module.css';

async function PublishedWork() {
  const directory = await getDirectory(new URLSearchParams(), 1);
  const projects = directory?.students.flatMap(({ slug, displayName, project }) =>
    project ? [{ slug, displayName, project }] : []).slice(0, 3) ?? [];
  if (!projects.length) return null;

  return <section className={styles.work} aria-labelledby="student-work-title">
    <div className={styles.sectionHead}>
      <h2 id="student-work-title">From the directory</h2>
      <Link href="/students">View all students <ArrowRight size={16} /></Link>
    </div>
    <ul className={styles.cards}>
      {projects.map(({ slug, displayName, project }) => (
        <li key={slug}>
          <Link href={`/students/${encodeURIComponent(slug)}`} prefetch={false}>
            <span className={styles.category}>{project.kind === 'research' ? 'Research' : 'Student project'}</span>
            <h3>{project.researchQuestion || project.title}</h3>
            <span className={styles.byline}>{displayName}<ArrowUpRight size={18} /></span>
          </Link>
        </li>
      ))}
    </ul>
  </section>;
}

export default function Home() {
  return (
    <main className={styles.page}>
      <section className={`${styles.hero} page-enter`} aria-labelledby="landing-title">
        <Image src="/images/charles-river-aerial.webp" fill preload alt="Aerial view of the Charles River between Boston and Cambridge, Massachusetts" sizes="(max-width: 76rem) 100vw, 76rem" />
        <div className={styles.intro}>
          <p className={styles.eyebrow}>Buildemics student directory</p>
          <h1 id="landing-title">Meet the students<br />behind the <em>research.</em></h1>
          <p className={styles.description}>Explore their questions, read about their contributions, and follow the work from a first idea to a paper or project.</p>
          <form className={styles.search} role="search" action="/students">
            <Search size={20} aria-hidden="true" />
            <input type="search" name="q" aria-label="Search student research" placeholder="Search by name, skill, or research topic" maxLength={180} />
            <button className="auth-button" type="submit">Search</button>
          </form>
          <Link className={styles.browse} href="/students">Explore the directory <ArrowRight size={17} /></Link>
        </div>
        <a className={styles.credit} href="https://www.usgs.gov/programs/national-geospatial-program/national-map">Charles River · USDA / USGS</a>
      </section>

      <PublishedWork />

      <section className={styles.process} aria-labelledby="process-title">
        <div>
          <h2 id="process-title">Share your research.</h2>
          <p>Give your projects a public home you control.</p>
          <Link className="auth-button" href="/sign-in">Create your profile</Link>
        </div>
        <dl className={styles.steps}>
          <div><dt><FileUp />Bring your materials</dt><dd>Add a résumé, project links, or notes to start a private draft.</dd></div>
          <div><dt><NotebookPen />Edit your profile</dt><dd>Review the AI draft and choose which work to feature.</dd></div>
          <div><dt><Send />Publish when ready</dt><dd>Give consent to share your profile. You can withdraw it anytime.</dd></div>
        </dl>
      </section>
      <footer className={styles.footer}><span>Buildemics Student Directory</span><Link href="/platform">Staff sign-in</Link></footer>
    </main>
  );
}
