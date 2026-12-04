import Image from 'next/image';
import Link from 'next/link';
import styles from '../features/landing/styles.module.css';

export default function Home() {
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
        <figure className={styles.showcase}>
          <div className={styles.photo}>
            <Image src="/images/research-lab.jpg" alt="" fill sizes="(max-width: 800px) 100vw, 540px" preload />
            <span className={styles.caption}>Example profile</span>
          </div>
          <figcaption className={styles.example}>
            <p className={styles.category}>Geography</p>
            <h2>Does tree canopy keep city streets cooler?</h2>
            <div className={styles.byline}><span className="student-monogram" aria-hidden="true">AM</span><span>Anika Mehta <small>Grade 11</small></span></div>
          </figcaption>
        </figure>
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
