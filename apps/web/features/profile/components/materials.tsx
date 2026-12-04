'use client';

import { CloudUpload, Files, FileText, ShieldCheck } from 'lucide-react';
import { useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { FormProvider, useForm } from 'react-hook-form';
import { useMutation } from '@tanstack/react-query';
import type { ProfileGenerationRun } from '@buildemics/contracts/profile';
import { submitProfileGeneration } from '../api';
import styles from '../styles.module.css';
import { draftToFields, ProfileFields } from './fields';

type Pdf = { file: File; sourceId?: never; filename: string } | { file?: never; sourceId: string; filename: string };
type Document = Pdf & { context: string };

function PdfPicker({ title, supporting = false, disabled, onPick }: {
  title: string; supporting?: boolean; disabled: boolean; onPick: (files: File[]) => void;
}) {
  const [dragging, setDragging] = useState(false);
  const Icon = supporting ? Files : CloudUpload;
  return <label className={styles.picker} data-dragging={dragging && !disabled}
    onDragOver={(event) => { event.preventDefault(); setDragging(true); }}
    onDragLeave={() => setDragging(false)}
    onDrop={(event) => {
      event.preventDefault();
      setDragging(false);
      if (!disabled) onPick(Array.from(event.dataTransfer.files));
    }}>
    <span className={styles.pickerIcon}><Icon size={23} /></span>
    <strong>{title}</strong>
    <span>{supporting ? 'Up to 3 PDFs · 5 MB each' : 'One text-readable PDF · 5 MB max'}</span>
    <span className={styles.pickAction}>Choose {supporting ? 'files' : 'file'} or drop here</span>
    <input aria-label={title} type="file" multiple={supporting} accept=".pdf,application/pdf" disabled={disabled}
      onChange={(event) => { onPick(Array.from(event.target.files ?? [])); event.target.value = ''; }} />
  </label>;
}

function SuggestionPreview({ result }: { result: NonNullable<ProfileGenerationRun['result']> }) {
  const form = useForm({ defaultValues: draftToFields(result) });
  return <FormProvider {...form}><ProfileFields disabled /></FormProvider>;
}

const maxTextForGeneration = 6000;

const phaseText = {
  queued: 'Queued',
  extracting: 'Reading your PDFs',
  generating: 'Generating your draft',
  verifying: 'Checking the draft against your sources',
  finished: 'Finishing',
};
const failureText = {
  unreadable_pdf: 'A PDF has no readable text. Try a PDF with selectable text, or paste the relevant text.',
  pdf_missing: 'An uploaded PDF is no longer available. Select it and try again.',
  pdf_integrity_failed: 'An uploaded PDF could not be verified. Select it again.',
  invalid_model_output: 'The suggestion could not be validated. Your saved draft is safe. Try again or enter details manually.',
  generation_unavailable: 'Generation could not finish. Your saved draft is safe. Try again later.',
};

export function ProfileMaterials({ run, waitingForRun, statusError, onRetryStatus, applied, canApply, replacesEdits, onQueued, onApply }: {
  run?: ProfileGenerationRun | null;
  waitingForRun: boolean;
  statusError: boolean;
  onRetryStatus: () => void;
  applied: boolean;
  canApply: boolean;
  replacesEdits: boolean;
  onQueued: (runId: string) => void;
  onApply: (run: ProfileGenerationRun) => void;
}) {
  const [resume, setResume] = useState<Pdf | null>(null);
  const [documents, setDocuments] = useState<Document[]>([]);
  const [text, setText] = useState('');
  const [links, setLinks] = useState('');
  const [parentRunId, setParentRunId] = useState<string | null>(null);
  const [guidance, setGuidance] = useState('');
  const [unavailablePdfs, setUnavailablePdfs] = useState<string[]>([]);
  const [previewRunId, setPreviewRunId] = useState<string | null>(null);
  const [confirmRunId, setConfirmRunId] = useState<string | null>(null);
  const [fileError, setFileError] = useState('');
  const key = useRef<string | null>(null);
  const submit = useMutation({ mutationFn: submitProfileGeneration, onSuccess: ({ runId }) => {
    key.current = null;
    setParentRunId(null);
    setResume(null);
    setDocuments([]);
    setText('');
    setLinks('');
    setGuidance('');
    setUnavailablePdfs([]);
    setPreviewRunId(null);
    setConfirmRunId(null);
    onQueued(runId);
  } });
  const processing = run?.state === 'queued' || run?.state === 'processing';
  const locked = submit.isPending || waitingForRun || statusError || processing;
  const preview = Boolean(run && previewRunId === run.id);
  const confirming = Boolean(run && confirmRunId === run.id);

  function accepts(file: File) { return /\.pdf$/i.test(file.name) && file.size > 0 && file.size <= 5 * 1024 * 1024; }
  function change() { key.current = null; setFileError(''); submit.reset(); }

  function refine(previous: ProfileGenerationRun) {
    change();
    setConfirmRunId(null);
    setParentRunId(previous.id);
    setGuidance(previous.guidance ?? '');
    setText(previous.sources.find(({ kind }) => kind === 'text')?.text ?? '');
    setLinks(previous.sources.flatMap(({ url }) => url === null ? [] : [url]).join('\n'));
    const pdfs = previous.sources.filter(({ kind }) => kind === 'resume' || kind === 'document');
    setUnavailablePdfs(pdfs.filter(({ canReuse }) => !canReuse).map(({ filename }) => filename ?? 'PDF'));
    const previousResume = pdfs.find(({ kind, canReuse }) => kind === 'resume' && canReuse);
    setResume(previousResume ? { sourceId: previousResume.id, filename: previousResume.filename ?? 'Resume.pdf' } : null);
    setDocuments(pdfs.filter(({ kind, canReuse }) => kind === 'document' && canReuse).map(({ id, filename, context }) => ({
      sourceId: id, filename: filename ?? 'Document.pdf', context: context ?? '',
    })));
  }

  function generate(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (locked) return;
    if (text.length > maxTextForGeneration) {
      setFileError('Shorten your pasted text to 6,000 characters so the AI can read all of it.');
      return;
    }
    const urls = links.split('\n').map((link) => link.trim()).filter(Boolean);
    if (urls.length > 8) { setFileError('Add up to eight links.'); return; }
    const invalidLink = urls.findIndex((value) => {
      const url = URL.parse(value);
      return !url || !['http:', 'https:'].includes(url.protocol) || Boolean(url.username || url.password) ||
        Math.max(url.href.length, value.length) > 2048;
    });
    if (invalidLink >= 0) {
      setFileError(`Link ${invalidLink + 1} must be a full HTTP or HTTPS URL without login credentials.`);
      return;
    }
    setFileError('');
    key.current ??= crypto.randomUUID();
    const form = new FormData();
    const retainedDocuments = documents.flatMap(({ sourceId, context }) => sourceId ? [{ sourceId, context }] : []);
    if (resume?.sourceId) retainedDocuments.unshift({ sourceId: resume.sourceId, context: '' });
    form.set('materials', JSON.stringify({
      requestId: key.current, text, links: urls, contexts: documents.flatMap(({ file, context }) => file ? [context] : []),
      parentRunId: parentRunId ?? undefined, guidance, retainedDocuments,
    }));
    if (resume?.file) form.set('resume', resume.file);
    for (const { file } of documents) if (file) form.append('documents', file);
    submit.mutate(form);
  }

  const hasMaterial = Boolean(resume || documents.length || text.trim() || links.trim());
  const finished = run?.state === 'ready' || run?.state === 'failed';
  return <section id="source-materials" className={`profile-section ${styles.materials}`} aria-labelledby="materials-heading">
    <header className={styles.materialsHeader}>
      <div>
        <h2 id="materials-heading">AI profile draft</h2>
        <p>Add your résumé, supporting PDFs, or a short description of your work.</p>
      </div>
      <a href="#manual-profile">Edit profile manually</a>
    </header>
    {((!finished && !processing) || parentRunId) && <form onSubmit={generate}>
      {unavailablePdfs.length > 0 && <p className="profile-message">Upload these PDFs again to include them: {unavailablePdfs.join(', ')}.</p>}
      <fieldset className={`profile-fields ${styles.materialFields}`} disabled={locked}>
        <div className="profile-grid">
          <PdfPicker title={resume ? 'Replace resume PDF' : 'Resume PDF'} disabled={locked} onPick={(files) => {
            if (!files.length) return;
            change();
            const [file] = files;
            if (files.length !== 1 || !file || !accepts(file)) { setFileError('Choose one PDF up to 5 MB.'); return; }
            setResume({ file, filename: file.name });
          }} />
          <PdfPicker title="Supporting PDFs" supporting disabled={locked} onPick={(files) => {
            if (!files.length) return;
            change();
            if (files.length + documents.length > 3 || files.some((file) => !accepts(file))) {
              setFileError('Choose up to three supporting PDFs, each up to 5 MB.');
            } else {
              setDocuments([...documents, ...files.map((file) => ({ file, filename: file.name, context: '' }))]);
            }
          }} />
        </div>
        {resume && <div className={styles.fileRow}><FileText size={18} /><strong>{resume.filename}</strong>
          <button type="button" className="text-button" onClick={() => { change(); setResume(null); }}>Remove resume</button>
        </div>}
        {documents.map(({ filename, context }, index) => <div className="profile-item" key={index}>
          <strong>{filename}</strong>
          <label className="profile-field">Replace supporting PDF <input type="file" accept=".pdf,application/pdf" onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (!file) return;
            change();
            if (!accepts(file)) { setFileError('Choose a PDF up to 5 MB.'); return; }
            setDocuments(documents.map((document, position) => position === index
              ? { file, filename: file.name, context: '' } : document));
          }} /></label>
          <label className="profile-field">What is this, and what did you contribute?
            <input value={context} maxLength={500} onChange={(event) => {
              change();
              setDocuments(documents.map((document, position) => position === index ? { ...document, context: event.target.value } : document));
            }} />
          </label>
          <button type="button" className="platform-secondary" onClick={() => {
            change(); setDocuments(documents.filter((_, position) => position !== index));
          }}>Remove document</button>
        </div>)}
        <div className="profile-grid">
          <label className="profile-field">Describe your work or paste resume text
            <textarea rows={4} maxLength={maxTextForGeneration} value={text} onChange={(event) => { change(); setText(event.target.value); }}
              placeholder="I cleaned rainfall data and built charts for our team project." />
            <span className="profile-note">Up to 6,000 characters. Include the work you want to highlight.</span>
          </label>
          <label className="profile-field">Links (one per line)
            <textarea rows={4} maxLength={16500} placeholder="https://github.com/your-project" value={links} onChange={(event) => { change(); setLinks(event.target.value); }} />
            <span className="profile-note">Up to eight links. Describe your contribution above because linked pages aren’t read by the AI.</span>
          </label>
        </div>
        {parentRunId && <label className="profile-field">What should the AI change?
          <textarea rows={3} maxLength={1500} value={guidance} onChange={(event) => { change(); setGuidance(event.target.value); }}
            placeholder="Lead with my rainfall research and leave out the hackathon." />
          <span className="profile-note">Add new facts under your work or PDF notes so the AI can cite them.</span>
        </label>}
        <div className={styles.materialFooter}>
          <p><ShieldCheck size={18} />Private materials. Azure stores AI responses for follow-up requests.</p>
          <button className="auth-button" disabled={!hasMaterial || locked}>
            {submit.isPending ? 'Uploading…' : parentRunId ? 'Rerun AI draft' : 'Generate draft'}
          </button>
        </div>
      </fieldset>
    </form>}
    {(fileError || submit.error) && <p className="profile-message" role="alert">{fileError || submit.error?.message}</p>}
    {statusError && <p className="profile-message" role="alert">Could not check generation status.{' '}
      <button type="button" className="text-button" onClick={onRetryStatus}>Check again</button>
    </p>}
    {(waitingForRun || processing) && <div className={styles.progress} role="status">
      <strong>{processing ? phaseText[run.stage] : 'Checking generation status'}</strong>
      {processing && <p>You can keep editing your profile or come back later.</p>}
    </div>}
    {run?.state === 'failed' && <p className="profile-message" role="alert">
      {run.failureCode ? failureText[run.failureCode] : 'Generation could not finish. Try again or edit your profile manually.'}
    </p>}
    {run?.state === 'ready' && run.result && <div className={styles.review}>
      <div>
        <strong>AI draft ready</strong>
        <p className="profile-note">{applied ? 'This AI draft is loaded in Profile details. Review it there before publishing.' :
          'Review the suggestion, then use it in Profile details. Save draft stores those edits privately.'}</p>
      </div>
      {run.omittedClaims > 0 && <p className="profile-note">Some details were left out because the materials didn’t support them.</p>}
      {run.evidence.length > 0 && <p className="profile-note">Sources used: {run.sources
        .filter(({ id }) => run.evidence.some(({ sourceId }) => id === sourceId))
        .map(({ kind, filename }) => filename ?? (kind === 'text' ? 'Pasted text' : 'Submitted link')).join(', ')}</p>}
      <div className="profile-actions">
        <button className="platform-secondary" type="button" aria-expanded={preview} onClick={() => setPreviewRunId(preview ? null : run.id)}>
          {preview ? 'Hide AI draft' : 'Review AI draft'}
        </button>
        {applied && <a className="auth-button" href="#manual-profile">Go to profile details</a>}
        {!applied && !confirming && <button className="auth-button" type="button" disabled={!canApply} onClick={() => {
          if (replacesEdits) setConfirmRunId(run.id);
          else onApply(run);
        }}>{replacesEdits ? 'Replace editor fields with AI draft' : 'Use AI draft'}</button>}
      </div>
      {confirming && <div className="profile-message">
        <p>This replaces the fields in the editor and discards any unsaved edits. Your saved draft stays as it is until you save again.</p>
        <div className="profile-actions">
          <button type="button" className="auth-button" disabled={!canApply} onClick={() => {
            onApply(run);
            setConfirmRunId(null);
          }}>Replace editor fields</button>
          <button type="button" className="platform-secondary" onClick={() => setConfirmRunId(null)}>Keep editing</button>
        </div>
      </div>}
      {preview && <SuggestionPreview key={run.id} result={run.result} />}
    </div>}
    {finished && !parentRunId && <div className="profile-actions">
      <button className="platform-secondary" type="button" disabled={locked} onClick={() => refine(run)}>Refine and rerun</button>
    </div>}
  </section>;
}
