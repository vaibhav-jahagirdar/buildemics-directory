'use client';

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

export function ProfileEditor() {
  const profile = useProfileEditor();

  return <main className="content-page page-enter">
    <header className="page-heading">
      <h1>My profile</h1>
      <p>Build a student profile around your research, projects, and skills.</p>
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
  const [runId, setRunId] = useState<string | null>(null);
  const editorSection = useRef<HTMLDivElement>(null);
  const usedRun = useRef<string | null>(null);
  const { isDirty } = form.formState;
  const generation = useQuery({
    queryKey: [...profileGenerationKey, runId],
    queryFn: ({ signal }) => getProfileGeneration(runId, signal),
    refetchInterval: (query) => ['queued', 'processing'].includes(query.state.data?.state ?? '') ? 2000 : false,
  });

  const { saveDraft, updateConsent, publish } = useProfileMutations();

  useEffect(() => {
    const run = generation.data;
    if (!run?.result || run.parentRunId || usedRun.current === run.id || revision > 0 || isDirty || saveDraft.isPending) return;
    usedRun.current = run.id;
    form.reset(draftToFields(run.result), { keepDefaultValues: true });
    setNotice('AI filled the editor. Review the details, then save your private draft.');
  }, [form, generation.data, isDirty, revision, saveDraft.isPending]);

  function applySuggestion(run: ProfileGenerationRun) {
    if (!run.result || busy) return;
    usedRun.current = run.id;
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
    setNotice('Suggestion loaded into the editor. Review it before saving.');
    editorSection.current?.focus();
  }

  function clearFeedback() {
    setNotice('');
    setFailure('');
  }

  function save(values: DraftFields) {
    if (busy) return;
    clearFeedback();
    saveDraft.mutate({ content: fieldsToDraft(values), revision }, {
      onSuccess: (state) => {
        form.reset(draftToFields(state.draft?.content));
        setRevision(state.draft?.revision ?? 0);
        setNotice('Private draft saved.');
      },
      onError: (error) => setFailure(error.message),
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
    <section className={`profile-section ${styles.visibilityPanel}`} aria-labelledby="profile-visibility">
      <div>
        <h2 id="profile-visibility">Directory visibility</h2>
        <p className="profile-note">{publication.publishedAt ? 'Published' : 'Private'}
          {publication.publishedAt && publication.slug &&
            <> · <a href={`/students/${publication.slug}`}>Open public profile</a></>}
        </p>
      </div>
      <label className={`profile-toggle ${styles.consentToggle}`}>
        <input type="checkbox" disabled={busy} checked={publication.consent}
          onChange={(event) => changeConsent(event.target.checked)} />
        Show my profile in the Buildemics public directory
      </label>
    </section>
    <ProfileMaterials run={generation.data} waitingForRun={generation.isPending && !generation.isError}
      statusError={generation.isError} onRetryStatus={() => void generation.refetch()}
      canApply={!busy} replacesEdits={isDirty || revision > 0} onQueued={setRunId} onApply={applySuggestion} />
    {failure && <p className="profile-message" role="alert">{failure}</p>}
    {notice && <p className="profile-message" role="status">{notice}</p>}
    <FormProvider {...form}>
      <div id="manual-profile" className={styles.editorLayout} ref={editorSection} tabIndex={-1}>
        <form onSubmit={form.handleSubmit(save)}>
          <ProfileFields disabled={busy} />
          <CardSettings disabled={busy} />
          <div className="profile-actions">
            <button className="auth-button" disabled={busy || (!isDirty && !!draft)}>
              {saveDraft.isPending ? 'Saving…' : 'Save draft'}
            </button>
            <span className="profile-note">{isDirty ? 'Unsaved changes' : draft ? 'Draft saved' : ''}</span>
          </div>
        </form>
        <section className="profile-preview" aria-labelledby="preview-heading">
          <h2 id="preview-heading">Directory card preview</h2>
          <p className="profile-note">Changes appear here as you edit. Publish a saved draft to update the public card.</p>
          <p className="profile-note"><a href="#card-settings">Edit card settings</a></p>
          <LiveCard isBuildemicsResearcher={publication.isBuildemicsResearcher} />
          {preview &&
            <details className="profile-section"><summary>Full profile preview from saved draft</summary>
              <PublicProfileContent profile={preview} preview />
            </details>}
          <button type="button" className="auth-button" disabled={busy || !readyToPublish} onClick={publishDraft}>
            {publish.isPending ? 'Publishing…' : publication.publishedAt ? 'Publish changes' : 'Publish profile'}
          </button>
          {!readyToPublish && <p className="profile-note">Save a display name and headline, then turn on directory consent to publish.</p>}
        </section>
      </div>
    </FormProvider>
  </>;
}
