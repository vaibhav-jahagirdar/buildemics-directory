'use client';

import { FolderOpen, GraduationCap, Link2, Trophy, UserRound } from 'lucide-react';
import { useFieldArray, useFormContext, useWatch } from 'react-hook-form';
import type { CardPreferences, ProfileDraft, ProjectDraft } from '@buildemics/contracts/profile';

type ProjectFields = Omit<ProjectDraft, 'topics' | 'researchQuestion' | 'resultOrDeliverable'> & { topics: string; researchQuestion: string; resultOrDeliverable: string };
export type DraftFields = Omit<ProfileDraft, 'majors' | 'subjects' | 'skills' | 'careerInterests' | 'projects' | 'cardPreferences'> & {
  majors: string;
  subjects: string;
  skills: string;
  careerInterests: string;
  projects: ProjectFields[];
  cardPreferences: CardPreferences;
};

const profileKinds = { github: 'GitHub', linkedin: 'LinkedIn', portfolio: 'Portfolio', website: 'Website', other: 'Other' };
const projectLinkKinds = { repository: 'Repository', demo: 'Demo', paper: 'Paper', poster: 'Poster', dataset: 'Dataset', presentation: 'Presentation', reference: 'Reference', other: 'Other' };
const achievementKinds = { hackathon: 'Hackathon', award: 'Award', certification: 'Certification', scholarship: 'Scholarship', leadership: 'Leadership', other: 'Other' };

export function draftToFields(draft: ProfileDraft | undefined): DraftFields {
  return {
    displayName: draft?.displayName ?? '', headline: draft?.headline ?? '',
    institutionName: draft?.institutionName ?? '', gradeLevel: draft?.gradeLevel ?? null,
    degreeName: draft?.degreeName ?? '', majors: draft?.majors.join(', ') ?? '',
    subjects: draft?.subjects.join(', ') ?? '', skills: draft?.skills.join(', ') ?? '',
    careerInterests: draft?.careerInterests.join(', ') ?? '', showInstitution: draft?.showInstitution ?? false,
    showGradeLevel: draft?.showGradeLevel ?? false, profileLinks: draft?.profileLinks ?? [],
    achievements: draft?.achievements ?? [],
    cardPreferences: draft?.cardPreferences ?? { showInstitution: true, showGradeLevel: true, showWork: true, skills: null },
    projects: draft?.projects.map((project) => ({ ...project, researchQuestion: project.researchQuestion ?? '', resultOrDeliverable: project.resultOrDeliverable ?? '', topics: project.topics.join(', ') })) ?? [],
  };
}

export const splitTags = (value: string) => value.split(',').map((tag) => tag.trim()).filter(Boolean);

export function fieldsToDraft(values: DraftFields): ProfileDraft {
  const skills = splitTags(values.skills);
  return {
    ...values,
    cardPreferences: {
      ...values.cardPreferences,
      skills: values.cardPreferences.skills?.filter((skill) => skills.includes(skill)) ?? null,
    },
    gradeLevel: values.gradeLevel === null ? null : Number(values.gradeLevel),
    majors: splitTags(values.majors), subjects: splitTags(values.subjects), skills,
    careerInterests: splitTags(values.careerInterests),
    projects: values.projects.map((project) => ({ ...project, topics: splitTags(project.topics) })),
  };
}

function Options({ items }: { items: Record<string, string> }) {
  return <>{Object.entries(items).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</>;
}

function Links({ name }: { name: 'profileLinks' | `projects.${number}.links` }) {
  const { control, register } = useFormContext<DraftFields>();
  const { fields, append, remove } = useFieldArray({ control, name });
  const profile = name === 'profileLinks';

  return <div className="profile-items">
    {fields.map(({ id }, index) => (
      <div className="profile-item" key={id}>
        <div className="profile-grid">
          <label className="profile-field">Link type<select {...register(`${name}.${index}.kind`)}>
            <Options items={profile ? profileKinds : projectLinkKinds} />
          </select></label>
          <label className="profile-field">Link label<input maxLength={100} required {...register(`${name}.${index}.label`)} /></label>
        </div>
        <label className="profile-field">URL<input type="url" maxLength={2048} required {...register(`${name}.${index}.url`)} /></label>
        <div className="profile-actions">
          <label className="profile-toggle"><input type="checkbox" {...register(`${name}.${index}.isPublic`)} />Show this link publicly</label>
          <button type="button" className="platform-secondary" onClick={() => remove(index)}>Remove link</button>
        </div>
      </div>
    ))}
    <button type="button" className="platform-secondary" disabled={fields.length >= (profile ? 12 : 8)}
      onClick={() => append({ kind: profile ? 'github' : 'repository', label: '', url: '', isPublic: false })}>
      {profile ? 'Add profile link' : 'Add project link'}
    </button>
  </div>;
}

function Education() {
  const { control, register, setValue } = useFormContext<DraftFields>();
  const [institution, grade] = useWatch({ control, name: ['institutionName', 'gradeLevel'] });
  return <details className="profile-section" open>
    <summary><GraduationCap />Education and interests</summary>
    <div className="profile-grid">
      <div className="education-setting">
        <label className="profile-field">School or college
          <input maxLength={180} {...register('institutionName', {
            onChange: (event) => {
              if (!event.target.value.trim()) setValue('showInstitution', false, { shouldDirty: true });
            },
          })} />
        </label>
        <label className="profile-toggle">
          <input type="checkbox" disabled={!institution.trim()} {...register('showInstitution')} />Show school or college on my public profile
        </label>
      </div>
      <div className="education-setting">
        <label className="profile-field">Grade
          <select {...register('gradeLevel', {
            setValueAs: (value: string) => value ? Number(value) : null,
            onChange: (event) => {
              if (!event.target.value) setValue('showGradeLevel', false, { shouldDirty: true });
            },
          })}>
            <option value="">None</option>
            {Array.from({ length: 12 }, (_, index) => index + 1).map((level) => <option key={level} value={level}>Grade {level}</option>)}
          </select>
        </label>
        <label className="profile-toggle">
          <input type="checkbox" disabled={!grade} {...register('showGradeLevel')} />Show grade on my public profile
        </label>
      </div>
      <label className="profile-field">Subjects<input {...register('subjects')} /></label>
      <label className="profile-field">Skills<input {...register('skills')} /></label>
      <label className="profile-field">Career interests<input {...register('careerInterests')} /></label>
    </div>
    <p className="profile-note">Separate tags with commas.</p>
    <details className="additional-education">
      <summary>Degree and majors</summary>
      <div className="profile-grid">
        <label className="profile-field">Degree or programme<input maxLength={180} {...register('degreeName')} /></label>
        <label className="profile-field">Majors<input {...register('majors')} /></label>
      </div>
    </details>
  </details>;
}

function Project({ index, remove }: { index: number; remove: () => void }) {
  const { register, setValue } = useFormContext<DraftFields>();
  const path = `projects.${index}` as const;
  return <div className="profile-item">
    <div className="profile-grid">
      <label className="profile-field">Work type<select {...register(`${path}.kind`)}><option value="project">Project</option><option value="research">Research</option></select></label>
      <label className="profile-field">Title<input maxLength={180} required {...register(`${path}.title`)} /></label>
    </div>
    <label className="profile-field">Research question (optional)
      <textarea rows={2} maxLength={360} {...register(`${path}.researchQuestion`)} />
    </label>
    <label className="profile-field">Method and data or project description<textarea rows={3} maxLength={3000} {...register(`${path}.description`)} /></label>
    <label className="profile-field">Your contribution<textarea rows={3} maxLength={1200}
      placeholder="I collected measurements, cleaned the data, or drafted the methods section."
      {...register(`${path}.contribution`)} /></label>
    <label className="profile-field">Result or deliverable (optional)<textarea rows={2} maxLength={1200}
      {...register(`${path}.resultOrDeliverable`)} /></label>
    <div className="profile-grid">
      <label className="profile-field">Topics, separated by commas<input {...register(`${path}.topics`)} /></label>
      <label className="profile-field">Completed on<input type="date" {...register(`${path}.completedOn`)} /></label>
    </div>
    <label className="profile-toggle"><input type="checkbox" {...register(`${path}.isPublic`, {
      onChange: (event) => {
        if (!event.target.checked) setValue(`${path}.isCardFeatured`, false, { shouldDirty: true });
      },
    })} />Show this work publicly</label>
    <Links key={path} name={`${path}.links`} />
    <button type="button" className="platform-secondary" onClick={remove}>Remove project</button>
  </div>;
}

function Projects() {
  const { control } = useFormContext<DraftFields>();
  const { fields, append, remove } = useFieldArray({ control, name: 'projects' });
  return <details className="profile-section" open>
    <summary><FolderOpen />Projects and research</summary>
    <div className="profile-items">
      {fields.map(({ id }, index) => <Project key={id} index={index} remove={() => remove(index)} />)}
      <button type="button" className="platform-secondary" disabled={fields.length >= 12} onClick={() => append({
        kind: 'project', title: '', description: '', contribution: '', researchQuestion: '', resultOrDeliverable: '', topics: '', completedOn: '',
        isPublic: true, isCardFeatured: false, links: [],
      })}>Add project or research</button>
    </div>
  </details>;
}

function Achievements() {
  const { control, register } = useFormContext<DraftFields>();
  const { fields, append, remove } = useFieldArray({ control, name: 'achievements' });
  return <details className="profile-section">
    <summary><Trophy />Achievements and highlights</summary>
    <div className="profile-items">
      {fields.map(({ id }, index) => {
        const path = `achievements.${index}` as const;
        return <div className="profile-item" key={id}>
          <div className="profile-grid">
            <label className="profile-field">Achievement type<select {...register(`${path}.kind`)}><Options items={achievementKinds} /></select></label>
            <label className="profile-field">Title<input maxLength={180} required {...register(`${path}.title`)} /></label>
            <label className="profile-field">Organisation or event<input maxLength={180} {...register(`${path}.issuerOrEvent`)} /></label>
            <label className="profile-field">Result<input maxLength={180} {...register(`${path}.result`)} /></label>
            <label className="profile-field">Date<input type="date" {...register(`${path}.occurredOn`)} /></label>
            <label className="profile-field">Evidence URL<input type="url" maxLength={2048} {...register(`${path}.evidenceUrl`)} /></label>
          </div>
          <label className="profile-field">Description<textarea rows={3} maxLength={2000} {...register(`${path}.description`)} /></label>
          <div className="profile-actions">
            <label className="profile-toggle"><input type="checkbox" {...register(`${path}.isPublic`)} />Show this achievement publicly</label>
            <button type="button" className="platform-secondary" onClick={() => remove(index)}>Remove achievement</button>
          </div>
        </div>;
      })}
      <button type="button" className="platform-secondary" disabled={fields.length >= 12} onClick={() => append({
        kind: 'other', title: '', issuerOrEvent: '', result: '', description: '', occurredOn: '', evidenceUrl: '', isPublic: false,
      })}>Add achievement</button>
    </div>
  </details>;
}

export function ProfileFields({ disabled }: { disabled: boolean }) {
  const { register } = useFormContext<DraftFields>();
  return <fieldset disabled={disabled} className="profile-fields">
    <section className="profile-section">
      <h2 className="field-heading"><UserRound />Introduction</h2>
      <div className="profile-grid">
        <label className="profile-field">Public display name<input placeholder="Your name or nickname" maxLength={120} {...register('displayName')} /></label>
        <label className="profile-field">Headline<input placeholder="What are you investigating or building?" maxLength={200} {...register('headline')} /></label>
      </div>
      <p className="profile-note">Add a display name and headline before publishing. You can use a nickname.</p>
    </section>
    <Education />
    <Projects />
    <details className="profile-section"><summary><Link2 />Profile links</summary><Links name="profileLinks" /></details>
    <Achievements />
  </fieldset>;
}
