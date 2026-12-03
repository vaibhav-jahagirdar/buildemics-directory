import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { setTimeout } from 'node:timers/promises';
import { emptyProfile } from '../dist/src/generation/model.js';
import { directoryQuery, searchDirectory } from '../dist/src/directory/search.js';
import { enqueueMissingEmbeddings, registerDirectoryEmbeddingWorker } from '../dist/src/directory/worker.js';

export async function testDirectory({ signIn, expect, visitor, pool, boss }) {
  async function publish(signedIn, draft, revision = 0) {
    const saved = await (await expect(await signedIn.request('/api/profiles/me/draft', 'PUT', { content: draft, revision }), 200)).json();
    await expect(await signedIn.request('/api/profiles/me/consent', 'PATCH', { consent: true }), 200);
    const publication = await (await expect(await signedIn.request('/api/profiles/me/publish', 'POST',
      { revision: saved.draft.revision }), 200)).json();
    return publication.slug;
  }

  const study = {
    kind: 'research', title: 'Mapping urban heat islands', researchQuestion: 'Does canopy density alter albedo?', description: 'Compared satellite surface temperatures and tree cover.',
    contribution: 'I analyzed temperature readings.', topics: ['Remote sensing'], completedOn: '',
    isPublic: true, isCardFeatured: true, links: [],
  };
  const atlas = { ...study, title: 'Street temperature atlas', isCardFeatured: false };
  const hidden = { ...study, title: 'Private estuary notes', researchQuestion: 'Do cetaceans migrate here?', description: 'Secret dolphin observation.',
    isPublic: false, isCardFeatured: false };
  const signatures = {
    climate: [1, 0, 0],
    software: [0, 1, 0],
    arts: [0, 0, 1],
  };
  const vector = (kind) => [...signatures[kind], ...Array(1533).fill(0)];
  const climate = await signIn(randomUUID());
  const software = await signIn(randomUUID());
  const arts = await signIn(randomUUID());
  const publicClimate = { ...emptyProfile(), displayName: 'Anika Mehta', headline: 'Student scientist',
    skills: ['Python', 'GIS'], subjects: ['Geography'], gradeLevel: 11, showGradeLevel: true,
    institutionName: 'Private Academy', showInstitution: false, projects: [study, atlas, hidden] };
  const anika = await publish(climate, publicClimate);
  const quinn = await publish(software, {
    ...emptyProfile(), displayName: 'Quinn Torres', headline: 'Simulator developer', skills: ['Python', 'Archival research'],
    gradeLevel: 11, showGradeLevel: false, projects: [{ ...study, kind: 'project', title: 'Sorting simulator',
      description: 'Shows bubble sort.', researchQuestion: '', contribution: 'I wrote the UI.', topics: [] }],
  });
  const zehra = await publish(arts, { ...emptyProfile(), displayName: 'Zehra Khan', headline: 'Watercolour illustrator and research enthusiast' });
  await pool.query('UPDATE user_profiles SET is_buildemics_researcher = true WHERE slug = ANY($1)', [[zehra, anika]]);

  async function directory(query = '') {
    return (await expect(await visitor('/api/directory' + query), 200)).json();
  }
  const browse = await directory();
  assert.deepEqual(browse.students.map(({ slug }) => slug), [anika, zehra, quinn]);
  assert.equal(browse.students[0].isBuildemicsResearcher, true);
  assert.equal(browse.students[0].institutionName, null);
  assert.deepEqual((await directory('?skill=python&subject=geography&grade=11')).students.map(({ slug }) => slug), [anika]);
  assert.deepEqual((await directory('?grade=11')).students.map(({ slug }) => slug), [anika], 'Hidden grades must never qualify for a public filter.');
  assert.deepEqual((await directory('?project=urban+heat')).students.map(({ project }) => project.title), [study.title]);
  assert.deepEqual((await directory('?q=Quinn+Torres')).students.map(({ slug }) => slug), [quinn]);
  assert.deepEqual((await directory('?q=python')).students.map(({ slug }) => slug), [anika, quinn]);
  assert.deepEqual((await directory('?q=Archival+research')).students.map(({ slug }) => slug), [quinn]);
  assert.deepEqual((await directory('?q=albedo')).students.map(({ slug }) => slug), [anika]);
  assert.deepEqual((await directory('?q=cetaceans')).students, []);
  assert.deepEqual((await directory('?q=private+academy')).students, []);
  assert.deepEqual((await directory('?q=dolphin')).students, []);
  assert.deepEqual((await directory('?project=estuary')).students, []);
  assert.deepEqual((await directory('?q=zzzzzzzzzzzzzzzzzz')).students, []);
  await expect(await visitor('/api/directory?grade=13'), 400);

  const preferred = { ...publicClimate, projects: [{ ...study, isCardFeatured: false }, { ...atlas, isCardFeatured: true }, hidden],
    cardPreferences: { showInstitution: true, showGradeLevel: false, showWork: true, skills: ['GIS', 'Python'] },
  };
  const invalidSkills = { ...preferred, cardPreferences: { ...preferred.cardPreferences, skills: ['Invented skill'] } };
  await expect(await climate.request('/api/profiles/me/draft', 'PUT', { content: invalidSkills, revision: 1 }), 400);
  await publish(climate, preferred, 1);
  const [customCard] = (await directory('?project=urban+heat&grade=11')).students;
  assert.equal(customCard.project.title, atlas.title);
  assert.deepEqual(customCard.skills, ['GIS', 'Python']);
  assert.equal(customCard.gradeLevel, null, 'A public grade can be omitted from the card while it remains available in the profile and filters.');
  const profile = await (await expect(await visitor('/api/profiles/public/' + anika), 200)).json();
  assert.equal(profile.gradeLevel, 11);
  assert.equal(profile.institutionName, null);

  const html = await (await expect(await visitor('/students?skill=python'), 200)).text();
  const anikaCard = html.indexOf('href="/students/' + anika + '"');
  const quinnCard = html.indexOf('href="/students/' + quinn + '"');
  assert.ok(anikaCard >= 0 && quinnCard > anikaCard, 'SSR must include ordered card links in the initial HTML.');
  assert.match(html.slice(anikaCard, quinnCard), /Buildemics Researcher/);
  assert.doesNotMatch(html, /Private Academy|Private estuary notes|Zehra Khan/);

  const calls = [];
  let unpause;
  let pastPause;
  const pause = new Promise((resolve) => { unpause = resolve; });
  const entered = new Promise((resolve) => { pastPause = resolve; });
  const provider = {
    model: 'fixture-embeddings',
    async embed(text) {
      calls.push(text);
      if (text.includes('Scheduled to withdraw')) {
        pastPause();
        await pause;
      }
      if (text.includes('urban heat islands')) return vector('climate');
      if (text.includes('Sorting simulator')) return vector('software');
      return vector('arts');
    },
  };
  await registerDirectoryEmbeddingWorker(boss, provider);
  await enqueueMissingEmbeddings(boss, provider.model);

  async function waitFor(check) {
    for (let attempt = 0; attempt < 150; attempt++) {
      if (await check()) return;
      await setTimeout(100);
    }
    throw new Error('Timed out waiting for directory embeddings.');
  }
  const indexed = () => pool.query('SELECT count(*)::int AS count FROM student_directory_documents WHERE embedding_model = $1',
    [provider.model]).then(({ rows: [row] }) => row.count);
  await waitFor(async () => await indexed() === 3);
  assert.equal(calls.length, 3);
  assert.match(calls.join('\n'), /Does canopy density alter albedo/);
  assert.doesNotMatch(calls.join('\n'), /Private Academy|Private estuary notes|dolphin|cetaceans/);

  const q = directoryQuery.parse({ q: 'students who studied how vegetation affected warming' });
  assert.equal((await searchDirectory(q, async () => null)).students.length, 0);
  const semantic = await searchDirectory(q, async () => ({ model: provider.model, vector: vector('climate') }));
  assert.deepEqual(semantic.students.map(({ slug }) => slug), [anika], 'A paraphrase should find the relevant profile without a keyword hit.');
  assert.deepEqual((await searchDirectory({ ...q, subject: 'Math' }, async () => ({ model: provider.model, vector: vector('climate') }))).students, []);
  assert.deepEqual((await searchDirectory(q, async () => ({ model: 'different-model', vector: vector('climate') }))).students, []);

  await publish(climate, { ...preferred, headline: 'Scheduled to withdraw',
    cardPreferences: { ...preferred.cardPreferences, showWork: false, skills: [] },
  }, 2);
  const [minimalCard] = (await directory('?q=Anika+Mehta')).students;
  assert.equal(minimalCard.project, null);
  assert.deepEqual(minimalCard.skills, []);
  assert.equal(await indexed(), 2, 'A republish should invalidate changed vectors without removing the keyword document.');
  assert.deepEqual((await directory('?q=Anika+Mehta')).students.map(({ slug }) => slug), [anika]);
  await enqueueMissingEmbeddings(boss, provider.model);
  try {
    await Promise.race([entered, setTimeout(15000, null, { ref: false }).then(() => { throw new Error('Timed out waiting for stale embedding fixture.'); })]);
    await expect(await climate.request('/api/profiles/me/consent', 'PATCH', { consent: false }), 200);
  } finally { unpause(); }
  assert.deepEqual((await directory('?q=Anika+Mehta')).students, []);
  assert.deepEqual((await searchDirectory(q, async () => ({ model: provider.model, vector: vector('climate') }))).students, []);
  assert.equal((await pool.query(
    'SELECT count(*)::int AS count FROM student_directory_documents d JOIN user_profiles p USING (user_id) WHERE p.slug = $1', [anika],
  )).rows[0].count, 0);
  await expect(await visitor('/students/' + anika), 404);
  await pool.query(`WITH added AS (
      INSERT INTO users (supabase_user_id) SELECT gen_random_uuid() FROM generate_series(1, 18) RETURNING id
    )
    INSERT INTO user_profiles (user_id, directory_consent, published_at, display_name, slug, headline)
    SELECT id, true, now(), 'Student ' || id, 'student-' || id, 'Directory pagination fixture' FROM added`);
  const first = await directory();
  const second = await directory('?page=2');
  assert.equal(first.hasNextPage, true);
  assert.equal(first.students.length, 18);
  assert.equal(second.students.length, 2);
  assert.equal(second.hasNextPage, false);
  assert.equal(new Set([...first.students, ...second.students].map(({ slug }) => slug)).size, 20);
  console.log('Passed: directory SSR, badge visibility and ordering, public filters, paraphrase retrieval, indexing, and withdrawal.');
}
