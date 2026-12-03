import Image from 'next/image';
import Link from 'next/link';
import styles from '../features/landing/styles.module.css';

export default function Home() {
  return (
    <main className={styles.page}>
      <section className={`${styles.hero} page-enter`} aria-labelledby="landing-title">
        <div className={styles.intro}>
          <p className={styles.eyebrow}>The Buildemics student directory</p>
          <h1 id="landing-title">Where student research <em>gets seen.</em></h1>
          <p className={styles.description}>Give your research, projects, and skills a home. Create a student profile you can share with mentors and peers.</p>
          <div className={styles.actions}>
            <Link className="auth-button" href="/sign-in">Create your profile <span aria-hidden="true">→</span></Link>
            <Link className="platform-secondary" href="/students">Browse students</Link>
          </div>
        </div>
        <div className={styles.heroVisual} id="profile-example">
          <Image src="/images/research-lab.jpg" alt="" fill sizes="(max-width: 800px) 100vw, 550px" preload />
          <article className={styles.example} aria-labelledby="example-name">
            <p className={styles.exampleLabel}>Example profile</p>
            <div className={styles.exampleHeader}>
              <span className={styles.initials} aria-hidden="true">AM</span>
              <div><h2 id="example-name">Anika Mehta</h2><p>Student researcher · Grade 11</p></div>
            </div>
            <div className={styles.exampleProject}>
              <p>Featured research</p>
              <h3>How does tree cover affect campus temperatures?</h3>
            </div>
            <ul className={styles.topics} aria-label="Skills">
              <li>Environmental science</li>
              <li>Data visualisation</li>
            </ul>
          </article>
        </div>
      </section>

      <section className={styles.process} aria-labelledby="process-title">
        <h2 id="process-title">From research to a shareable profile</h2>
        <div className={styles.steps}>
          <div><h3>Build your profile</h3><p>Add your research, projects, and the skills you used along the way.</p></div>
          <div><h3>Review your draft</h3><p>Edit the details and preview how your profile will appear.</p></div>
          <div><h3>Publish when ready</h3><p>Choose to go public, then share your profile link. You can take it down anytime.</p></div>
        </div>
      </section>

      <footer className={styles.footer}>
        <span>Buildemics Student Directory</span>
        <Link href="/platform">Staff sign-in</Link>
      </footer>
    </main>
  );
}
