import styles from './styles.module.css';

export function ResearchNotebook() {
  return <svg className={styles.notebook} viewBox="0 0 440 335" role="img"
    aria-label="A research notebook opens from Question to Investigation to Outcome.">
    <defs>
      <linearGradient id="notebook-paper" x1="0" y1="0" x2="1" y2="1" gradientUnits="objectBoundingBox">
        <stop stopColor="white" /><stop offset="1" stopColor="#f4f2ff" />
      </linearGradient>
      <pattern id="notebook-dots" width="11" height="11" patternUnits="userSpaceOnUse">
        <circle cx="3" cy="3" r="1" fill="#ba8cee" opacity=".52" />
      </pattern>
    </defs>
    <g transform="rotate(-6 220 168)">
      <g className={styles.questionSheet}>
        <rect x="45" y="28" width="280" height="160" rx="15" fill="#dcd2f4" stroke="#b6a3db" />
        <rect x="59" y="38" width="92" height="32" rx="7" fill="#f5effc" />
        <text x="68" y="60">Question</text>
      </g>
      <g className={styles.investigationSheet}>
        <rect x="70" y="86" width="280" height="160" rx="15" fill="#eee7fbdc" stroke="#bdaedd" />
        <rect x="84" y="96" width="120" height="32" rx="7" fill="#faf7ff" />
        <text x="93" y="118">Investigation</text>
      </g>
      <g>
        <rect x="95" y="144" width="282" height="161" rx="15" fill="url(#notebook-paper)" stroke="#bdaedd" />
        <rect x="96" y="145" width="281" height="160" rx="15" fill="url(#notebook-dots)" />
        <path d="M116 204h239" stroke="#d5cbe6" />
        <rect x="109" y="154" width="94" height="32" rx="7" fill="#f4f2ff" />
        <text x="118" y="176">Outcome</text>
        <g fill="none" stroke="#b4a5d0" strokeWidth="3" strokeLinecap="round">
          <path d="M119 229h114m-114 11h87m-87 11h103" />
          <rect x="257" y="221" width="89" height="55" rx="5" strokeWidth="1.5" />
          <path d="m266 262 17-15 13 6 23-21 15 5" stroke="#5c1fd0" />
        </g>
      </g>
      <path className={styles.inkStroke} d="m118 192 29-5.1" stroke="#5c1fd0" strokeWidth="5" strokeLinecap="round" />
    </g>
  </svg>;
}
