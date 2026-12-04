import { BadgeCheck, Paperclip } from 'lucide-react';
import type { ReactNode } from 'react';
import type { DirectoryCard } from '@buildemics/contracts/directory';
import type { PublicProfile } from '@buildemics/contracts/profile';

function Monogram({ name }: { name: string }) {
  const words = name.replace(/\s*\((?:sample|synthetic demo)\)$/iu, '').trim().split(/\s+/u);
  const initials = [words[0], ...(words.length > 1 ? [words[words.length - 1]] : [])]
    .map((word) => Array.from(word ?? '')[0]).join('').toUpperCase();
  return <span className="student-monogram" aria-hidden="true">{initials || 'B'}</span>;
}

function Tags({ tags }: { tags: string[] }) {
  return <ul className="profile-tags">{tags.map((tag) => <li key={tag}>{tag}</li>)}</ul>;
}

function Links({ links }: { links: PublicProfile['profileLinks'] }) {
  if (!links.length) return null;
  return <ul className="profile-links">{links.map(({ label, url }) => (
    <li key={url}><a href={url} rel="noreferrer" target="_blank">{label}</a></li>
  ))}</ul>;
}

type PublishedProject = PublicProfile['projects'][number];

const resourceTypes: Record<string, string> = {
  paper: 'Paper', poster: 'Poster', repository: 'Code', demo: 'Demo',
  dataset: 'Dataset', presentation: 'Presentation', reference: 'Reference',
};

const badgeMeaning = 'Completed a Buildemics research programme';
const cardArtifactOrder = ['paper', 'poster', 'repository', 'dataset', 'demo', 'presentation'] as const;

function ProjectDetails({ project }: { project: PublishedProject }) {
  return <>
    {(project.researchQuestion || project.contribution) && <dl className="work-details">
      {project.researchQuestion && <div><dt>Research question</dt><dd>{project.researchQuestion}</dd></div>}
      {project.contribution && <div><dt>What I did</dt><dd>{project.contribution}</dd></div>}
    </dl>}
    {project.description && <dl className="work-details"><div>
      <dt>{project.kind === 'research' && project.resultOrDeliverable ? 'Method and data' : 'Project description'}</dt>
      <dd>{project.description}</dd>
    </div></dl>}
    {project.resultOrDeliverable && <dl className="work-details">
      <div><dt>Result or deliverable</dt><dd>{project.resultOrDeliverable}</dd></div>
    </dl>}
    {project.topics.length > 0 && <Tags tags={project.topics} />}
    {project.links.length > 0 && <ul className="profile-links work-links" aria-label="Project resources">
      {project.links.map(({ kind, label, url }) => <li key={url}>
        <a href={url} rel="noreferrer" target="_blank">
          {resourceTypes[kind] && resourceTypes[kind].toLowerCase() !== label.toLowerCase() &&
            <span className="work-link-type">{resourceTypes[kind]}</span>}
          {label}
        </a>
      </li>)}
    </ul>}
  </>;
}

export function PublicProfileCard({ profile }: { profile: Omit<DirectoryCard, 'slug'> }) {
  const { project, skills, institutionName, gradeLevel } = profile;
  const artifacts = cardArtifactOrder.filter((kind) => project?.artifactKinds.includes(kind)).slice(0, 2);
  const education = [institutionName, gradeLevel ? `Grade ${gradeLevel}` : null].filter(Boolean).join(' · ');

  const workTitle = project?.researchQuestion || project?.title;
  const normalized = (text?: string | null) => text?.trim().toLowerCase();
  const showHeadline = profile.headline && ![workTitle, project?.title].some(
    (title) => normalized(title) === normalized(profile.headline),
  );

  const detail = [project?.contribution, project?.resultOrDeliverable, project?.description].find(
    (value) => value?.trim() && ![workTitle, project?.title, profile.headline].some(
      (shown) => normalized(shown) === normalized(value),
    ),
  );

  return <article className="student-card">
    <header className="student-card-header">
      <Monogram name={profile.displayName} />
      <div className="student-card-identity">
        <h3>{profile.displayName || 'Your public name'}</h3>
        <div className="student-card-meta">
          {education && <span>{education}</span>}
          {profile.isBuildemicsResearcher && <span className="profile-badge" title={badgeMeaning}><BadgeCheck size={14} aria-hidden="true" /> Buildemics Researcher</span>}
        </div>
      </div>
    </header>
    {!project && <p className="student-card-headline">{profile.headline || 'Your headline'}</p>}
    {project && <div className="student-card-work">
      <strong>{workTitle}</strong>
      {project.researchQuestion && normalized(project.researchQuestion) !== normalized(project.title) &&
        <p className="profile-note">{project.title}</p>}
      {(detail || showHeadline) && <p className="student-card-detail">{detail || profile.headline}</p>}
      {artifacts.length > 0 && <p className="student-card-artifacts"><Paperclip size={14} aria-hidden="true" />{artifacts.map((kind) => resourceTypes[kind]).join(' · ')}</p>}
    </div>}
    {!!skills.length && <Tags tags={skills.slice(0, 4)} />}
  </article>;
}

export function PublicProfileContent({ profile, preview = false, afterHeader }: {
  profile: PublicProfile;
  preview?: boolean;
  afterHeader?: ReactNode;
}) {
  const Title = preview ? 'h3' : 'h1';
  const SectionHeading = preview ? 'h4' : 'h2';
  const WorkTitle = preview ? 'h5' : 'h3';
  const featured = profile.cardProject && profile.projects.find((project) =>
    project.kind === profile.cardProject?.kind && project.title === profile.cardProject.title);
  const otherProjects = profile.projects.filter((project) => project !== featured);
  const featuredId = preview ? 'featured-work-preview' : 'featured-work';
  return <article className="public-profile">
    <header>
      <Monogram name={profile.displayName} />
      {profile.isBuildemicsResearcher && <div className="profile-programme-badge">
        <span className="profile-badge" title={badgeMeaning}>Buildemics Researcher</span>
        <span className="profile-note">{badgeMeaning}</span>
      </div>}
      <Title>{profile.displayName || 'Your public name'}</Title>
      <p>{profile.headline || 'Your headline'}</p>
      {(profile.institutionName || profile.gradeLevel || profile.degreeName || profile.majors.length > 0) && <p className="profile-note">
        {[profile.institutionName, profile.gradeLevel ? `Grade ${profile.gradeLevel}` : null, profile.degreeName, ...profile.majors].filter(Boolean).join(' · ')}
      </p>}
      <Links links={profile.profileLinks} />
    </header>
    {afterHeader}
    {featured && <section className="featured-work" aria-labelledby={featuredId}>
      <SectionHeading id={featuredId} className="featured-work-label">
        {featured.kind === 'research' ? 'Featured research' : 'Featured project'}
      </SectionHeading>
      <WorkTitle className="featured-work-title">{featured.title}</WorkTitle>
      {featured.completedOn && <p className="profile-note">Completed <time dateTime={featured.completedOn}>{featured.completedOn}</time></p>}
      <ProjectDetails project={featured} />
    </section>}
    {([{ label: 'Skills', tags: profile.skills }, { label: 'Subjects', tags: profile.subjects }, { label: 'Career interests', tags: profile.careerInterests }]).map(({ label, tags }) => (
      tags.length > 0 && <section key={label}><SectionHeading>{label}</SectionHeading><Tags tags={tags} /></section>
    ))}
    {otherProjects.length > 0 && <section>
      <SectionHeading>Projects and research</SectionHeading>
      {otherProjects.map((project) => <div className="profile-item" key={JSON.stringify([project.kind, project.title])}>
        <p className="profile-note">{project.kind === 'research' ? 'Research' : 'Project'}{project.completedOn ? ` · ${project.completedOn}` : ''}</p>
        <p><strong>{project.title}</strong></p>
        <ProjectDetails project={project} />
      </div>)}
    </section>}
    {profile.achievements.length > 0 && <section>
      <SectionHeading>Achievements and highlights</SectionHeading>
      {profile.achievements.map((achievement) => <div className="profile-item" key={JSON.stringify([achievement.kind, achievement.title, achievement.issuerOrEvent, achievement.occurredOn])}>
        <p><strong>{achievement.title}</strong></p>
        <p className="profile-note">{[achievement.issuerOrEvent, achievement.result, achievement.occurredOn].filter(Boolean).join(' · ')}</p>
        {achievement.description && <p>{achievement.description}</p>}
        {achievement.evidenceUrl && <a href={achievement.evidenceUrl} rel="noreferrer" target="_blank">View evidence</a>}
      </div>)}
    </section>}
  </article>;
}
