import { ArrowUpRight } from 'lucide-react';
import { getDirectory } from '../features/directory/api.server';
import Link from 'next/link';
import styles from '../features/landing/styles.module.css';

export default async function Home() {
  const directory = await getDirectory(new URLSearchParams(), 1);
  const projects = directory?.students.filter((student) => student.project).slice(0, 3) ?? [];
  return (
    <main className={styles.page}>
      <section className={`${styles.hero} page-enter`} aria-labelledby="landing-title">
        <div className={styles.intro}>
          <p className={styles.eyebrow}>Student research directory</p>
          <h1 id="landing-title">Discover the work behind the <em>researcher.</em></h1>
          <p className={styles.description}>Explore the questions students are asking, the projects they’re building, and the evidence behind their work.</p>
          <div className={styles.actions}>
            <Link className="auth-button" href="/students">Explore the directory</Link>
            <Link className="platform-secondary" href="/sign-in">Create your profile</Link>
          </div>
        </div>
        {projects.length > 0 && <section className={styles.showcase} aria-labelledby="student-work-title">
          <h2 id="student-work-title">From the directory</h2>
          <ul>{projects.map(({ slug, displayName, project }) => (
            <li key={slug}><Link href={`/students/${encodeURIComponent(slug)}`}>
              <span><small>{displayName}</small><strong>{project?.researchQuestion || project?.title}</strong></span>
              <ArrowUpRight size={18} aria-hidden="true" />
            </Link></li>
          ))}</ul>
        </section>}
      </section>
      <section className={styles.process} aria-labelledby="process-title">
        <h2 id="process-title">From first draft to public profile</h2>
        <dl className={styles.steps}>
          <div><dt>Bring your work</dt><dd>Upload a résumé or add project links and notes to start a private draft.</dd></div>
          <div><dt>Make it yours</dt><dd>Review the AI draft, edit the details, and choose the work your card leads with.</dd></div>
          <div><dt>Publish on your terms</dt><dd>Give consent when you’re ready to share. You can withdraw your profile anytime.</dd></div>
        </dl>
      </section>
      <footer className={styles.footer}><span>Buildemics Student Directory</span><Link href="/platform">Staff sign-in</Link></footer>
    </main>
  );
}
