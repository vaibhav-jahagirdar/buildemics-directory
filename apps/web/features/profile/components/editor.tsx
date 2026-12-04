'use client';

import { FileInput, NotebookPen, PanelsTopLeft, Eye, LockKeyhole, Globe2 } from 'lucide-react';
import styles from '../styles.module.css';
import { useEffect, useRef, useState } from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import Link from 'next/link';
import type { ProfileEditorState, ProfileGenerationRun } from '@buildemics/contracts/profile';
import { useQuery } from '@tanstack/react-query';
import { useProfileEditor, useProfileMutations } from '../hooks';
import { draftToFields, fieldsToDraft, ProfileFields, type DraftFields } from './fields';
import { PublicProfileContent } from './public-profile';
import { getProfileGeneration } from '../api';
import { CardSettings, LiveCard } from './card-settings';
import { ProfileMaterials } from './materials';
import { profileGenerationKey } from '../../../lib/query-keys';

const sections = [
  { id: 'source-materials', label: 'Materials', Icon: FileInput },
  { id: 'manual-profile', label: 'Profile details', Icon: NotebookPen },
  { id: 'card-settings', label: 'Card settings', Icon: PanelsTopLeft },
  { id: 'publish-panel', label: 'Preview & publish', Icon: Eye },
] as const;

export function ProfileEditor() {
  const profile = useProfileEditor();

  return <main className={`content-page page-enter ${styles.workspace}`}>
    <header className="page-heading">
      <h1>My profile</h1>
      <p>Manage your materials, edit your research profile, and choose what appears in the directory.</p>
    </header>
    {profile.isPending && <p role="status">Opening your profile…</p>}
    {profile.isError && !profile.data && <p className="profile-message" role="alert">{profile.error.message}</p>}
    {profile.data === null && <p><Link href="/sign-in">Sign in</Link> to create your profile.</p>}
    {profile.data && <Editor editor={profile.data} />}
  </main>;
}

function Editor({ editor }: { editor: ProfileEditorState }) {
  const form = useForm<DraftFields>({ defaultValues: draftToFields(editor.draft?.content) });
  const [revision, setRevision] = useState(editor.draft?.revision ?? 0);
  const [notice, setNotice] = useState('');
  const [failure, setFailure] = useState('');
  const [draftFeedback, setDraftFeedback] = useState<{ message: string; error?: true } | null>(null);
  const [activeSection, setActiveSection] = useState<string>(sections[0].id);
  const [runId, setRunId] = useState<string | null>(null);
  const editorSection = useRef<HTMLDivElement>(null);
  const [appliedRunId, setAppliedRunId] = useState<string | null>(null);
  const { isDirty } = form.formState;
  const generation = useQuery({
    queryKey: [...profileGenerationKey, runId],
    queryFn: ({ signal }) => getProfileGeneration(runId, signal),
    refetchInterval: (query) => ['queued', 'processing'].includes(query.state.data?.state ?? '') ? 2000 : false,
  });

  const { saveDraft, updateConsent, publish } = useProfileMutations();

  useEffect(() => {
    function syncSection() {
      const section = sections.find(({ id }) => window.location.hash === `#${id}`);
      setActiveSection(section?.id ?? sections[0].id);
      return section;
    }

    // The editor mounts after its data loads, so a direct fragment may need a second scroll.
    const initial = syncSection();
    if (initial) document.getElementById(initial.id)?.scrollIntoView({ behavior: 'instant' });
    window.addEventListener('hashchange', syncSection);
    return () => window.removeEventListener('hashchange', syncSection);
  }, []);

  useEffect(() => {
    const run = generation.data;
    if (!run?.result || run.parentRunId || appliedRunId === run.id || revision > 0 || isDirty || saveDraft.isPending) return;
    setAppliedRunId(run.id);
    form.reset(draftToFields(run.result), { keepDefaultValues: true });
    setDraftFeedback({ message: 'AI draft loaded. Review the fields, then save your private draft.' });
  }, [appliedRunId, form, generation.data, isDirty, revision, saveDraft.isPending]);

  function applySuggestion(run: ProfileGenerationRun) {
    if (!run.result || busy) return;
    setAppliedRunId(run.id);
    clearFeedback();
    const previous = form.getValues();
    const next = draftToFields(run.result);
    next.cardPreferences = previous.cardPreferences;
    next.projects = next.projects.map((project) => {
      const match = previous.projects.find((item) => item.kind === project.kind &&
        item.title.trim().toLowerCase() === project.title.trim().toLowerCase());
      return {
        ...project,
        researchQuestion: match?.researchQuestion.trim() ? match.researchQuestion : project.researchQuestion,
        resultOrDeliverable: match?.resultOrDeliverable.trim() ? match.resultOrDeliverable : project.resultOrDeliverable,
        isCardFeatured: project.isPublic && Boolean(match?.isCardFeatured),
      };
    });
    form.reset(next, { keepDefaultValues: true });
    setDraftFeedback({ message: 'AI draft loaded. Review the fields, then save your private draft.' });
    if (window.location.hash === '#manual-profile') editorSection.current?.scrollIntoView();
    else window.location.hash = 'manual-profile';
    editorSection.current?.focus({ preventScroll: true });
  }

  function clearFeedback() {
    setNotice('');
    setFailure('');
  }

  function save(values: DraftFields) {
    if (busy) return;
    clearFeedback();
    setDraftFeedback(null);
    saveDraft.mutate({ content: fieldsToDraft(values), revision }, {
      onSuccess: (state) => {
        form.reset(draftToFields(state.draft?.content));
        setRevision(state.draft?.revision ?? 0);
        setDraftFeedback({ message: 'Private draft saved.' });
      },
      onError: (error) => setDraftFeedback({ message: error.message, error: true }),
    });
  }

  function changeConsent(consent: boolean) {
    clearFeedback();
    updateConsent.mutate({ consent }, {
      onSuccess: (publication) => setNotice(
        publication.consent ? 'Consent saved. Publish when your draft is ready.' : 'Your profile is private.',
      ),
      onError: (error) => setFailure(error.message),
    });
  }

  function publishDraft() {
    clearFeedback();
    publish.mutate({ revision }, {
      onSuccess: () => setNotice('Profile published.'),
      onError: (error) => setFailure(error.message),
    });
  }

  const busy = saveDraft.isPending || updateConsent.isPending || publish.isPending;
  const { publication, draft, preview } = editor;
  const readyToPublish = publication.consent && revision > 0 && revision === draft?.revision &&
    preview?.displayName && preview.headline && !isDirty;

  return <>
    <nav className={styles.workspaceNav} aria-label="Profile workspace">
      {sections.map(({ id, label, Icon }) => (
        <a key={id} href={`#${id}`} aria-current={activeSection === id ? 'location' : undefined}>
          <Icon aria-hidden="true" />{label}
        </a>
      ))}
    </nav>
    <FormProvider {...form}>
      <div className={styles.editorLayout}>
        <div className={styles.editorColumn}>
          <ProfileMaterials run={generation.data} waitingForRun={generation.isPending && !generation.isError}
            statusError={generation.isError} onRetryStatus={() => void generation.refetch()}
            applied={generation.data?.id === appliedRunId} canApply={!busy} replacesEdits={isDirty || revision > 0} onQueued={setRunId} onApply={applySuggestion} />
          <div id="manual-profile" ref={editorSection} tabIndex={-1}>
            <h2 className={styles.sectionTitle}>Profile details</h2>
            <form onSubmit={form.handleSubmit(save)} onInvalidCapture={(event) => {
              if (!(event.target instanceof HTMLElement)) return;
              for (let parent = event.target.parentElement; parent && parent !== event.currentTarget; parent = parent.parentElement) {
                if (parent instanceof HTMLDetailsElement) parent.open = true;
              }
              setDraftFeedback({ message: 'Check the highlighted fields before saving. Your edits are still in the editor.', error: true });
            }}>
              <ProfileFields disabled={busy} />
              <CardSettings disabled={busy} />
              <div className={styles.saveBar}>
                <button type="submit" className="auth-button" disabled={busy || (!isDirty && !!draft)}>
                  {saveDraft.isPending ? 'Saving…' : 'Save draft'}
                </button>
                <div>
                  <span className="profile-note">{isDirty ? 'Unsaved changes' : draft ? 'Draft saved' : ''}</span>
                  {draftFeedback && <p className={styles.draftFeedback} role={draftFeedback.error ? 'alert' : 'status'}>{draftFeedback.message}</p>}
                </div>
                {draft && !isDirty && <a href="#publish-panel">Preview &amp; publish</a>}
              </div>
            </form>
          </div>
        </div>
        <aside id="publish-panel" className={styles.inspector}>
          <section className="profile-preview" aria-labelledby="preview-heading">
            <h2 id="preview-heading">Directory card preview</h2>
            <p className="profile-note">Your directory card updates here as you edit.</p>
            <LiveCard isBuildemicsResearcher={publication.isBuildemicsResearcher} />
            <p className="profile-note"><a href="#card-settings">Edit card settings</a></p>
            {preview &&
              <details className="profile-section"><summary>Full profile preview from saved draft</summary>
                <PublicProfileContent profile={preview} preview />
              </details>}
          </section>
          <section className={`profile-section ${styles.visibilityPanel}`} aria-labelledby="profile-visibility">
            <div>
              <h2 id="profile-visibility">Directory visibility</h2>
              <p className={styles.visibilityStatus}>{publication.publishedAt ? <Globe2 size={15} /> : <LockKeyhole size={15} />}{publication.publishedAt ? 'Published' : 'Private'}
                {publication.publishedAt && publication.slug &&
                  <> · <a href={`/students/${publication.slug}`}>Open public profile</a></>}
              </p>
            </div>
            <label className={`profile-toggle ${styles.consentToggle}`}>
              <input type="checkbox" role="switch" disabled={busy} checked={publication.consent}
                onChange={(event) => changeConsent(event.target.checked)} />
              <span className={styles.switchTrack} aria-hidden="true" />
              <span>Show my profile in the Buildemics public directory</span>
            </label>

            <button type="button" className="auth-button" disabled={busy || !readyToPublish} onClick={publishDraft}>
              {publish.isPending ? 'Publishing…' : publication.publishedAt ? 'Publish changes' : 'Publish profile'}
            </button>
            {!readyToPublish && <p className="profile-note">{isDirty ? 'Save your changes before publishing.' :
              !draft || !preview?.displayName || !preview.headline ? 'Save a display name and headline before publishing.' :
                !publication.consent ? 'Turn on directory consent to publish.' : 'Review the latest saved draft before publishing.'}</p>}
            {failure && <p className="profile-message" role="alert">{failure}</p>}
            {notice && <p className="profile-message" role="status">{notice}</p>}
          </section>
        </aside>
      </div>
    </FormProvider>
  </>;
}
