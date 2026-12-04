'use client';

import { useFormContext, useWatch } from 'react-hook-form';
import type { DraftFields } from './fields';
import { splitTags } from './fields';
import { PublicProfileCard } from './public-profile';
import styles from '../styles.module.css';

export function CardSettings({ disabled }: { disabled: boolean }) {
  const { control, register, setValue } = useFormContext<DraftFields>();
  const [showInstitution, showGrade, settings, skills, projects] = useWatch({
    control, name: ['showInstitution', 'showGradeLevel', 'cardPreferences', 'skills', 'projects'],
  });
  const featuredIndex = projects.findIndex(({ isPublic, isCardFeatured }) => isPublic && isCardFeatured);
  const availableSkills = [...new Set(splitTags(skills))];
  const customSkills = settings.skills;
  const selectedSkills = customSkills?.filter((skill) => availableSkills.includes(skill)) ?? [];
  const eligibleProjects = projects.some(({ isPublic, title }) => isPublic && title.trim());

  return (
    <fieldset id="card-settings" className={`profile-section ${styles.cardSettings}`} disabled={disabled} aria-labelledby="card-settings-heading">
      <h2 id="card-settings-heading">Directory card settings</h2>
      <div className="profile-items">
        <p className="profile-note">These settings control your card. Education details must also be public in your profile.</p>
        <label className="profile-toggle">
          <input type="checkbox" disabled={!showInstitution} {...register('cardPreferences.showInstitution')} />Show school or college on my card
        </label>
        <label className="profile-toggle">
          <input type="checkbox" disabled={!showGrade} {...register('cardPreferences.showGradeLevel')} />Show grade on my card
        </label>
        <label className="profile-field">Skills to display
          <select value={customSkills === null ? 'automatic' : 'custom'} onChange={({ target }) => {
            setValue('cardPreferences.skills', target.value === 'automatic' ? null : availableSkills.slice(0, 4), { shouldDirty: true });
          }}>
            <option value="automatic">First four profile skills</option>
            <option value="custom">Choose skills and order</option>
          </select>
        </label>
        {customSkills !== null && <>
          {availableSkills.length ? <div className="profile-grid">
            {availableSkills.slice(0, 4).map((_, index) => <label className="profile-field" key={index}>Card skill {index + 1}
              <select value={selectedSkills[index] ?? ''} disabled={index > selectedSkills.length} onChange={({ target }) => {
                const next = [...selectedSkills];
                if (!target.value) next.splice(index, 1);
                else {
                  const previous = next.indexOf(target.value);
                  if (previous >= 0 && next[index]) next[previous] = next[index];
                  next[Math.min(index, next.length)] = target.value;
                }
                setValue('cardPreferences.skills', next, { shouldDirty: true });
              }}>
                <option value="">None</option>
                {availableSkills.filter((skill) => selectedSkills[index] || !selectedSkills.includes(skill))
                  .map((skill) => <option key={skill} value={skill}>{skill}</option>)}
              </select>
            </label>)}
          </div> : <p className="profile-note">Add skills in Education and interests to choose them here.</p>}
          {selectedSkills.length > 0 && <div>
            <button type="button" className="platform-secondary" onClick={() => setValue('cardPreferences.skills', [], { shouldDirty: true })}>
              Hide skills on card
            </button>
          </div>}
        </>}
        <label className="profile-toggle">
          <input type="checkbox" {...register('cardPreferences.showWork')} />Show a project or research on my card
        </label>
        {settings.showWork && <label className="profile-field">Work to feature
          <select
            value={featuredIndex >= 0 ? String(featuredIndex) : ''}
            disabled={!eligibleProjects && featuredIndex < 0}
            onChange={({ target: { value } }) => {
              projects.forEach((project, index) => {
                const featured = String(index) === value;
                if (project.isCardFeatured !== featured) {
                  setValue(`projects.${index}.isCardFeatured`, featured, { shouldDirty: true });
                }
              });
            }}
          >
            <option value="">Use my first public project</option>
            {projects.map(({ title, isPublic }, index) =>
              isPublic && (title.trim() || index === featuredIndex) ?
                <option key={index} value={index}>{title.trim() || 'Untitled project'}</option> : null)}
          </select>
        </label>}
        {settings.showWork && !eligibleProjects &&
          <p className="profile-note">Add a public project or research item to feature your work here.</p>}
      </div>
    </fieldset>
  );
}

export function LiveCard({ isBuildemicsResearcher }: { isBuildemicsResearcher: boolean }) {
  const { control } = useFormContext<DraftFields>();
  const [name, headline, institution, grade, showInstitution, showGrade, skills, projects, preferences] = useWatch({
    control,
    name: ['displayName', 'headline', 'institutionName', 'gradeLevel', 'showInstitution', 'showGradeLevel', 'skills', 'projects', 'cardPreferences'],
  });
  const publicProjects = projects.filter(({ isPublic, title }) => isPublic && title.trim());
  const featured = publicProjects.find(({ isCardFeatured }) => isCardFeatured) ?? publicProjects[0];
  const profileSkills = splitTags(skills);
  const cardSkills = preferences.skills?.filter((skill) => profileSkills.includes(skill)) ?? profileSkills;

  return <PublicProfileCard profile={{
    displayName: name.trim(),
    headline: headline.trim(),
    institutionName: showInstitution && preferences.showInstitution ? institution.trim() || null : null,
    gradeLevel: showGrade && preferences.showGradeLevel && grade ? Number(grade) : null,
    skills: [...new Set(cardSkills)],
    isBuildemicsResearcher,
    project: featured && preferences.showWork ? { kind: featured.kind, title: featured.title.trim(), researchQuestion: featured.researchQuestion.trim() || null,
      contribution: featured.contribution.trim() || null, description: featured.description.trim() || null,
      resultOrDeliverable: featured.resultOrDeliverable.trim() || null,
      artifactKinds: [...new Set(featured.links.filter(({ isPublic, url }) => isPublic && url.trim()).map(({ kind }) => kind))] } : null,
  }} />;
}
