import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { createHash, generateKeyPairSync, randomUUID, sign } from 'node:crypto';
import { once } from 'node:events';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from 'node:http';
import { setTimeout } from 'node:timers/promises';
import { testDiscovery } from './discovery.integration.mjs';
import { testDirectory } from './directory.integration.mjs';

const workspace = fileURLToPath(new URL('../../../', import.meta.url)).replace(/\/$/, '');
if (!/^buildemics_generation_test_[0-9]+$/.test(process.env.PGDATABASE ?? '')) {
  throw new Error('Use npm run test:generation to start an isolated test database.');
}
const reserver = createServer().listen(0, '127.0.0.1');
await once(reserver, 'listening');
const port = String(reserver.address().port);
await new Promise((resolve) => reserver.close(resolve));
const origin = 'http://127.0.0.1:' + port;
const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const jwk = { ...publicKey.export({ format: 'jwk' }), kid: 'profile-test', alg: 'RS256', use: 'sig' };
const exchanges = new Map();
const azureRequests = [];
const embeddingRequests = [];
const emailUser = { id: randomUUID(), email: 'student@example.test', email_confirmed_at: '2026-01-01T00:00:00Z' };
const emailCalls = [];
let emailPassword = 'a-test-password-123';
const platformAccounts = Object.fromEntries(['owner', 'admin', 'student'].map((role) => [
  role, { id: randomUUID(), email: role + '@platform.example.test', email_confirmed_at: '2026-01-01T00:00:00Z' },
]));

function authSession(user) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString('base64url');
  const claims = { iss: process.env.SUPABASE_URL + '/auth/v1', aud: 'authenticated', role: 'authenticated',
    sub: user.id, exp: Math.floor(Date.now() / 1000) + 600 };
  const unsigned = [encode({ alg: 'RS256', kid: jwk.kid }), encode(claims)].join('.');
  return { access_token: unsigned + '.' + sign('sha256', Buffer.from(unsigned), privateKey).toString('base64url'),
    refresh_token: 'mock-refresh', expires_in: 600, token_type: 'bearer', user };
}

const emailOps = new Set(['/auth/v1/signup', '/auth/v1/token?grant_type=password', '/auth/v1/verify',
  '/auth/v1/recover', '/auth/v1/resend', '/auth/v1/user', '/auth/v1/logout?scope=global']);
const mock = createServer(async (req, res) => {
  res.setHeader('Content-Type', 'application/json');
  if (req.url?.startsWith('/auth/v1/authorize?')) {
    const url = new URL(req.url, process.env.SUPABASE_URL);
    const callback = new URL(url.searchParams.get('redirect_to'));
    assert.equal(callback.origin, origin);
    assert.equal(url.searchParams.get('provider'), 'google');
    const code = randomUUID();
    exchanges.set(code, url.searchParams.get('code_challenge'));
    callback.searchParams.set('code', code);
    res.writeHead(303, { Location: callback.href });
    return res.end();
  }
  if (req.url === '/auth/v1/.well-known/jwks.json') return res.end(JSON.stringify({ keys: [jwk] }));
  if (req.url === '/auth/v1/user' && req.method === 'GET') {
    const claims = req.headers.authorization?.split('.')[1];
    const userId = claims && JSON.parse(Buffer.from(claims, 'base64url').toString()).sub;
    const user = Object.values(platformAccounts).find(({ id }) => id === userId);
    if (user) return res.end(JSON.stringify(user));
  }
  if (req.url === '/auth/v1/token?grant_type=pkce') {
    let body = '';
    for await (const chunk of req) body += chunk;
    const { auth_code, code_verifier } = JSON.parse(body);
    const expected = exchanges.get(auth_code);
    if (expected === createHash('sha256').update(code_verifier).digest('base64url')) {
      return res.end(JSON.stringify(authSession({ id: auth_code })));
    }
  }
  if (emailOps.has(req.url) && ['POST', 'PUT'].includes(req.method)) {
    let body = '';
    for await (const chunk of req) body += chunk;
    const input = body ? JSON.parse(body) : {};
    emailCalls.push({ route: req.url, type: input.type });
    if (req.url === '/auth/v1/signup') return res.end(JSON.stringify({ ...emailUser, email_confirmed_at: null }));
    if (req.url === '/auth/v1/recover' || req.url === '/auth/v1/resend') return res.end('{}');
    if (req.url === '/auth/v1/token?grant_type=password' && input.email === emailUser.email && input.password === emailPassword
      || req.url === '/auth/v1/verify' && input.email === emailUser.email && input.token === '123456') {
      return res.end(JSON.stringify(authSession(emailUser)));
    }
    if (req.url === '/auth/v1/user' && req.headers.authorization?.startsWith('Bearer ey')) {
      emailPassword = input.password;
      return res.end(JSON.stringify(emailUser));
    }
    if (req.url === '/auth/v1/logout?scope=global') return res.writeHead(204).end();
    return res.writeHead(400).end(JSON.stringify({ code: 'invalid_credentials', msg: 'Invalid credentials' }));
  }
  if (req.url === '/openai/v1/embeddings') {
    let body = '';
    for await (const chunk of req) body += chunk;
    embeddingRequests.push({ key: req.headers['api-key'], payload: JSON.parse(body) });
    return res.end(JSON.stringify({ data: [{ embedding: [1, ...Array(1535).fill(0)] }] }));
  }
  if (req.url === '/openai/v1/responses') {
    let body = '';
    for await (const chunk of req) body += chunk;
    azureRequests.push({ key: req.headers['api-key'], auth: req.headers.authorization, payload: JSON.parse(body) });
    res.statusCode = 400;
    return res.end(JSON.stringify({ error: { code: 'previous_response_not_found', param: 'previous_response_id' } }));
  }
  res.statusCode = 404;
  res.end('{}');
});

mock.listen(0, '127.0.0.1');
await once(mock, 'listening');
process.env.SUPABASE_URL = 'http://127.0.0.1:' + mock.address().port;
process.env.SUPABASE_PUBLISHABLE_KEY = 'mock-publishable-key';
process.env.APP_ORIGIN = origin;
const { app } = await import(workspace + '/apps/api/dist/src/app.js');
const { pool } = await import(workspace + '/apps/api/dist/src/db/pool.js');
const api = app.listen(0, '127.0.0.1');
await once(api, 'listening');
const next = spawn(process.execPath, [workspace + '/node_modules/next/dist/bin/next', 'dev', '--hostname', '127.0.0.1', '--port', port], {
  cwd: workspace + '/apps/web',
  env: { ...process.env, API_ORIGIN: 'http://127.0.0.1:' + api.address().port, PUBLIC_SITE_URL: origin, NEXT_TELEMETRY_DISABLED: '1' }, stdio: 'inherit',
});

function browser() {
  const cookies = new Map();
  const request = async (path, method = 'GET', body, source = origin) => {
    const response = await fetch(origin + path, {
      method, redirect: 'manual', body: body instanceof FormData || body === undefined ? body : JSON.stringify(body),
      headers: {
        ...(method === 'GET' ? {} : { Origin: source }),
        ...(body instanceof FormData || body === undefined ? {} : { 'Content-Type': 'application/json' }),
        Cookie: [...cookies].map(([name, value]) => name + '=' + value).join('; '),
      },
    });
    for (const cookie of response.headers.getSetCookie()) {
      const [pair] = cookie.split(';');
      const index = pair.indexOf('=');
      if (/Max-Age=0/i.test(cookie)) cookies.delete(pair.slice(0, index));
      else cookies.set(pair.slice(0, index), pair.slice(index + 1));
    }
    return response;
  };
  return { cookies, request };
}

async function signIn(id) {
  const visitor = browser();
  const login = await visitor.request('/api/auth/login');
  assert.equal(login.status, 303);
  const destination = new URL(login.headers.get('location'));
  const redirect = new URL(destination.searchParams.get('redirect_to'));
  exchanges.set(id, destination.searchParams.get('code_challenge'));
  redirect.searchParams.set('code', id);
  const callback = await visitor.request(redirect.pathname + redirect.search);
  assert.equal(callback.headers.get('location'), '/profile');
  return visitor;
}

async function expect(response, status) {
  assert.equal(response.status, status, status !== response.status ? (await response.clone().text()).slice(0, 500) : '');
  return response;
}

async function testEmailAuth() {
  const { email } = emailUser;
  const emailBrowser = browser();
  const path = '/api/auth/email';
  await expect(await emailBrowser.request(path + '/signup', 'POST', { email, password: emailPassword }, 'https://other.test'), 403);
  await expect(await emailBrowser.request(path + '/signup', 'POST', { email, password: 'short' }), 400);
  assert.equal(emailCalls.length, 0);
  const signup = await expect(await emailBrowser.request(path + '/signup', 'POST', { email, password: emailPassword }), 202);
  assert.deepEqual(await signup.json(), { signedIn: false });
  await expect(await emailBrowser.request('/api/auth/session'), 401);
  await expect(await emailBrowser.request(path + '/resend', 'POST', { email }), 202);
  const confirm = await expect(await emailBrowser.request(path + '/confirm', 'POST', { email, token: '123456' }), 204);
  assert.ok(confirm.headers.getSetCookie().some((cookie) => /HttpOnly/i.test(cookie)));
  await expect(await emailBrowser.request('/api/auth/session'), 200);
  const recovery = browser();
  const oldPassword = emailPassword;
  await expect(await recovery.request(path + '/recover', 'POST', { email: 'unknown@example.test' }), 202);
  await expect(await recovery.request(path + '/recover', 'POST', { email }), 202);
  await expect(await recovery.request(path + '/reset', 'POST', { email, token: '000000', password: 'another-password-456' }), 400);
  const reset = await expect(await recovery.request(path + '/reset', 'POST', { email, token: '123456', password: 'another-password-456' }), 204);
  assert.equal(reset.headers.getSetCookie().length, 0);
  assert.deepEqual(emailCalls.slice(-3), [
    { route: '/auth/v1/verify', type: 'recovery' },
    { route: '/auth/v1/user', type: undefined },
    { route: '/auth/v1/logout?scope=global', type: undefined },
  ]);
  await expect(await recovery.request('/api/auth/session'), 401);
  await expect(await recovery.request(path + '/login', 'POST', { email, password: oldPassword }), 401);
  await expect(await recovery.request(path + '/login', 'POST', { email, password: emailPassword }), 204);
  await expect(await recovery.request('/api/auth/session'), 200);
}

async function testPlatformAccess() {
  const path = '/api/platform';
  const owner = await signIn(platformAccounts.owner.id);
  const admin = await signIn(platformAccounts.admin.id);
  const student = await signIn(platformAccounts.student.id);
  for (const actor of [owner, admin, student]) {
    assert.deepEqual(await (await expect(await actor.request(path + '/session'), 200)).json(), { role: null });
  }

  const command = workspace + '/apps/api/dist/scripts/provision-platform-owner.js';
  execFileSync(process.execPath, [command, platformAccounts.owner.id], { stdio: 'pipe' });
  execFileSync(process.execPath, [command, platformAccounts.owner.id], { stdio: 'pipe' });
  assert.throws(() => execFileSync(process.execPath, [command, platformAccounts.student.id], { stdio: 'pipe' }));
  await expect(await browser().request(path + '/access'), 401);
  await expect(await student.request(path + '/access'), 403);
  await expect(await student.request(path + '/invitations', 'POST', { email: platformAccounts.admin.email }), 403);

  const invitation = async () => (await expect(await owner.request(path + '/invitations', 'POST',
    { email: platformAccounts.admin.email }), 201)).json();
  const first = await invitation();
  const second = await invitation();
  await expect(await admin.request(path + '/invitations/accept', 'POST', { code: first.code }), 403);
  await expect(await student.request(path + '/invitations/accept', 'POST', { code: second.code }), 403);
  await expect(await admin.request(path + '/invitations/accept', 'POST', { code: second.code }), 204);
  await expect(await admin.request(path + '/invitations/accept', 'POST', { code: second.code }), 409);
  await expect(await admin.request(path + '/access'), 403);

  const studentProfile = await pool.query('SELECT id FROM users WHERE supabase_user_id = $1', [platformAccounts.student.id]);
  const studentId = studentProfile.rows[0].id;
  const slug = 'rbac-private-fixture';
  await pool.query('INSERT INTO user_profiles (user_id, slug) VALUES ($1, $2)', [studentId, slug]);
  const badge = { slug, isResearcher: true };
  await expect(await student.request(path + '/researcher-badge', 'PATCH', badge), 403);
  await expect(await admin.request(path + '/researcher-badge', 'PATCH', badge), 204);
  const { admins } = await (await expect(await owner.request(path + '/access'), 200)).json();
  await expect(await owner.request(path + '/admins/' + admins[0].user_id, 'DELETE'), 204);
  await expect(await admin.request(path + '/researcher-badge', 'PATCH', { ...badge, isResearcher: false }), 403);

  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    await db.query('CREATE ROLE platform_rbac_fixture');
    await db.query('GRANT SELECT, INSERT, UPDATE, DELETE ON platform_memberships TO platform_rbac_fixture');
    await db.query('SET LOCAL ROLE platform_rbac_fixture');
    await assert.rejects(
      db.query("INSERT INTO platform_memberships (user_id, role) VALUES ($1, 'owner')", [studentId]),
      { code: '42501', message: 'Platform owner memberships require a database administrator' },
    );
  } finally {
    await db.query('ROLLBACK');
    db.release();
  }
  console.log('Passed: platform ownership, invitation checks, badge permissions and immediate admin revocation.');
}

const { getProfileQueue, profileQueue, stopProfileQueue } = await import('../dist/src/generation/queue.js');
const { getR2Uploads } = await import('../dist/src/integrations/r2.js');
const { registerProfileGenerationWorker } = await import('../dist/src/generation/worker.js');
const { ApiError } = await import('../dist/src/api-error.js');
const { createAzureRawResponses, createAzureEmbeddings } = await import('../dist/src/integrations/azure-openai.js');
const { emptyProfile, generatedShape, validateCandidate, groundedProfile } = await import('../dist/src/generation/model.js');
const { purgeGenerationPayloads } = await import('../dist/src/generation/checkpoints.js');

const endpoint = '/api/profiles/me/generations';
const files = new Map();
let reads = 0;
let generations = 0;
let checks = 0;
let providerOutput;
let invalidNext = false;
const pdf = await readFile(new URL('./fixtures/student-resume.pdf', import.meta.url));
const raw = (obj, id) => Buffer.from(JSON.stringify({ id, status: 'completed', output: [
  { type: 'message', content: [{ type: 'output_text', text: JSON.stringify(obj) }] },
] }) + '\n');

function assertResearchQuestionEvidence() {
  const question = 'Does tree canopy keep city streets cooler?';
  const text = 'Research on urban heat islands asked: ' + question;
  const sources = [{ sourceId: 'source_4', kind: 'text', note: '', text, url: null }];
  const project = { kind: 'research', title: 'Urban heat islands', description: '', contribution: '',
    researchQuestion: question, resultOrDeliverable: '', completedOn: '', topics: [], isPublic: true, isCardFeatured: false, links: [] };
  const profile = { ...emptyProfile(), projects: [project] };
  const title = { fieldPath: 'projects.0.title', sourceId: 'source_4', quote: 'Research on urban heat islands' };
  const cite = { fieldPath: 'projects.0.researchQuestion', sourceId: 'source_4', quote: question };
  const proposed = validateCandidate(raw({ profile, evidence: [title, cite] }).toString(), sources);
  assert.deepEqual(proposed.availableClaims.map(({ fieldPath }) => fieldPath), [title.fieldPath, cite.fieldPath]);
  assert.equal(groundedProfile(proposed.draft, new Set([title.fieldPath, cite.fieldPath]), sources).projects[0].researchQuestion, question);
  assert.equal(groundedProfile(proposed.draft, new Set([title.fieldPath]), sources).projects[0].researchQuestion, '');
  const invented = validateCandidate(raw({ profile, evidence: [title, { ...cite, quote: 'Unsupported quote' }] }).toString(), sources);
  assert.deepEqual(invented.availableClaims.map(({ fieldPath }) => fieldPath), [title.fieldPath]);
}
function assertArtifactEvidence() {
  const artifactUrl = 'https://example.test/project-poster';
  const referenceUrl = 'https://example.test/cited-paper';
  const text = 'Urban heat student poster: ' + artifactUrl + '. The study used a paper as background: ' + referenceUrl;
  const candidate = validateCandidate(raw({ profile: {
    ...emptyProfile(), projects: [{
      kind: 'research', title: 'Urban heat', description: '', contribution: '', topics: [], completedOn: '',
      researchQuestion: '', resultOrDeliverable: '', isPublic: true, isCardFeatured: false,
      links: [
        { kind: 'poster', url: artifactUrl, label: 'Poster', isPublic: true },
        { kind: 'paper', url: referenceUrl, label: 'Paper', isPublic: true },
        { kind: 'repository', url: 'https://example.test/bare-url', label: 'Code', isPublic: true },
      ],
    }],
  }, evidence: [
    { sourceId: 'source_4', fieldPath: 'projects.0.title', quote: 'Urban heat student poster' },
    { sourceId: 'source_4', fieldPath: 'projects.0.links.0', quote: 'Urban heat student poster: ' + artifactUrl },
    { sourceId: 'source_4', fieldPath: 'projects.0.links.1', quote: 'The study used a paper as background: ' + referenceUrl },
    { sourceId: 'source_5', fieldPath: 'projects.0.links.2', quote: 'https://example.test/bare-url' },
  ] }).toString(), [
    { sourceId: 'source_4', kind: 'text', note: '', text, url: null },
    { sourceId: 'source_5', kind: 'link', note: '', text: '', url: 'https://example.test/bare-url' },
  ]);
  const poster = candidate.availableClaims.find(({ fieldPath }) => fieldPath === 'projects.0.links.0');
  assert.equal(poster.projectTitle, 'Urban heat');
  assert.match(poster.evidence[0].surroundingExcerpt, /student poster/);
  assert.ok(!candidate.availableClaims.some(({ fieldPath }) => fieldPath === 'projects.0.links.2'));
  const supported = new Set(['projects.0.title', 'projects.0.links.0']);
  const grounded = groundedProfile(candidate.draft, supported, [{ sourceId: 'source_4', kind: 'text', note: '', text, url: null }]);
  assert.deepEqual(grounded.projects[0].links, [{ kind: 'poster', url: artifactUrl, label: 'Poster', isPublic: false }]);
}

function assertRecoveredProjectTitle() {
  const url = 'https://example.test/quiet-route-poster';
  const reference = 'https://example.test/public-street-map';
  const title = 'Quiet Route (QGIS)';
  const question = 'Which route has fewer noisy crossings?';
  const profile = { ...emptyProfile(), projects: [{
    kind: 'research', title, description: '', contribution: '', researchQuestion: question,
    resultOrDeliverable: '', completedOn: '', topics: [], isPublic: false, isCardFeatured: false,
    links: [{ kind: 'poster', url, label: 'Our draft poster', isPublic: false },
      { kind: 'other', url: reference, label: 'Street map (reference)', isPublic: false }],
  }] };
  const passage = `Quiet Route\n(QGIS): I marked noisy crossings. ${question} Our draft poster: ${url}. We used this map as a reference: ${reference}`;
  const sources = [
    { sourceId: 'source_0', kind: 'text', text: passage, note: '', url: null },
    { sourceId: 'source_1', kind: 'link', text: '', note: '', url },
  ];
  const evidence = [
    { fieldPath: 'projects.0.title', sourceId: 'source_0', quote: 'Quiet Route (ArcGIS)' },
    { fieldPath: 'projects.0.researchQuestion', sourceId: 'source_0', quote: question },
    { fieldPath: 'projects.0.links.0', sourceId: 'source_1', quote: url },
  ];
  const output = raw({ profile, evidence }).toString();
  assert.equal(validateCandidate(output, sources).availableClaims.length, 1);
  const candidate = validateCandidate(output, sources, generatedShape, true);
  const [titleClaim] = candidate.availableClaims;
  assert.equal(titleClaim.value, title);
  assert.equal(titleClaim.projectKind, 'research');
  assert.equal(titleClaim.evidence[0].quote, title);
  assert.match(titleClaim.evidence[0].surroundingExcerpt, /I marked noisy crossings/);
  const linkClaim = candidate.availableClaims.find(({ fieldPath }) => fieldPath === 'projects.0.links.0');
  assert.equal(linkClaim.evidence[0].sourceId, 'source_0');
  assert.match(linkClaim.evidence[0].surroundingExcerpt, /Our draft poster/);
  const referenceClaim = candidate.availableClaims.find(({ fieldPath }) => fieldPath === 'projects.0.links.1');
  assert.equal(referenceClaim.value.kind, 'reference');
  assert.match(referenceClaim.evidence[0].surroundingExcerpt, /used this map as a reference/);
  assert.deepEqual(validateCandidate(output, [sources[1]], generatedShape, true).availableClaims, []);

  const verified = new Set(candidate.availableClaims.map(({ fieldPath }) => fieldPath));
  const accepted = groundedProfile(candidate.draft, verified, sources, true, true);
  assert.equal(accepted.projects[0].researchQuestion, question);
  assert.deepEqual(accepted.profileLinks, []);
  verified.delete('projects.0.title');
  const rejected = groundedProfile(candidate.draft, verified, sources, true, true);
  assert.deepEqual(rejected.projects, []);
  assert.equal(rejected.profileLinks[0].url, url);

  const nearMatch = [{ ...sources[0], text: passage.replace('Quiet Route', 'UnQuiet Route') }];
  assert.ok(!validateCandidate(output, nearMatch, generatedShape, true).availableClaims.some(({ fieldPath }) =>
    fieldPath === 'projects.0.title'));
}
assertArtifactEvidence();
assertResearchQuestionEvidence();
assertRecoveredProjectTitle();

function submission(requestId, { text = 'Asha studies rainfall using Python. Participated in the climate hackathon. Email asha@example.test.', includePdf = true } = {}) {
  const data = new FormData();
  data.append('materials', JSON.stringify({
    requestId, text, links: ['https://github.com/example/rain-study'],
    contexts: includePdf ? ['Background reference. I did not author this document.'] : [],
  }));
  if (includePdf) {
    data.append('resume', new Blob([pdf], { type: 'application/pdf' }), 'Resume.pdf');
    data.append('documents', new Blob([pdf], { type: 'application/pdf' }), 'Case Study.pdf');
  }
  return data;
}

function refinement(parent, overrides = {}) {
  const data = new FormData();
  data.set('materials', JSON.stringify({
    requestId: randomUUID(), parentRunId: parent.id, guidance: 'Emphasize the rainfall research.',
    text: parent.sources.find(({ kind }) => kind === 'text')?.text ?? '',
    links: parent.sources.flatMap(({ url }) => url ? [url] : []),
    retainedDocuments: parent.sources.flatMap(({ id, canReuse, context }) => canReuse ? [{ sourceId: id, context: context ?? '' }] : []),
    ...overrides,
  }));
  return data;
}

async function terminal(student, id) {
  return waitFor(async () => {
    const current = await (await expect(await student.request(endpoint + '/' + id), 200)).json();
    return ['ready', 'failed'].includes(current.state) ? current : null;
  });
}

async function waitFor(check, max = 180) {
  for (let i = 0; i < max; i++) {
    const result = await check();
    if (result) return result;
    await setTimeout(200);
  }
  throw new Error('Timed out waiting for the integration fixture.');
}

try {
  const visitor = browser().request;
  await waitFor(async () => {
    try { return (await visitor(endpoint + '/latest')).status === 401; }
    catch (error) { if (!(error instanceof TypeError)) throw error; return false; }
  }, 50);
  await testEmailAuth();
  await testPlatformAccess();

  Object.assign(process.env, {
    R2_ACCOUNT_ID: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa', R2_ACCESS_KEY_ID: 'fake', R2_SECRET_ACCESS_KEY: 'fake', R2_BUCKET: 'test-bucket',
  });
  const storage = getR2Uploads();
  storage.put = async (ref, body) => { files.set(ref.uploadId, Buffer.from(body)); };
  storage.get = async (ref) => {
    reads++;
    const bytes = files.get(ref.uploadId);
    assert.ok(bytes);
    return { ContentLength: bytes.length, Body: { transformToByteArray: async () => bytes } };
  };
  storage.remove = async (ref) => { files.delete(ref.uploadId); };

  const embed = createAzureEmbeddings({
    baseURL: process.env.SUPABASE_URL + '/openai/v1/', apiKey: 'mock-azure-key',
    deployment: 'mock-embeddings', timeoutMs: 5000,
  });
  assert.equal((await embed('Query example')).length, 1536);
  assert.deepEqual(embeddingRequests[0], {
    key: 'mock-azure-key',
    payload: { model: 'mock-embeddings', input: 'Query example', encoding_format: 'float', dimensions: 1536 },
  });

  const respond = createAzureRawResponses({
    baseURL: process.env.SUPABASE_URL + '/openai/v1/', apiKey: 'mock-azure-key',
    deployment: 'mock-azure', maxOutputTokens: 1024, timeoutMs: 5000,
  });
  await assert.rejects(respond({ input: 'new guidance', previous_response_id: 'resp_missing', store: true }),
    { code: 'PREVIOUS_RESPONSE_UNAVAILABLE' });
  assert.equal(azureRequests[0].key, 'mock-azure-key');
  assert.equal(azureRequests[0].auth, undefined);
  assert.equal(azureRequests[0].payload.previous_response_id, 'resp_missing');
  assert.equal(azureRequests[0].payload.store, true);

  const student = await signIn(randomUUID());
  const other = await signIn(randomUUID());
  const requestId = randomUUID();
  const accepted = await (await expect(await student.request(endpoint, 'POST', submission(requestId)), 202)).json();
  const runId = accepted.runId;
  assert.deepEqual(await (await expect(await student.request(endpoint, 'POST', submission(requestId)), 202)).json(), accepted);
  await expect(await student.request(endpoint, 'POST', submission(requestId, { text: 'Different input' })), 409);
  await expect(await student.request(endpoint, 'POST', submission(randomUUID(), { includePdf: false })), 409);
  await expect(await other.request(endpoint + '/' + runId), 404);
  const wrongOrigin = submission(randomUUID());
  await expect(await student.request(endpoint, 'POST', wrongOrigin, 'https://wrong.example'), 403);
  const invalidFile = submission(randomUUID(), { includePdf: false });
  invalidFile.set('resume', new Blob(['not a PDF'], { type: 'application/pdf' }), 'bad.pdf');
  await expect(await other.request(endpoint, 'POST', invalidFile), 400);
  const others = await (await other.request(endpoint + '/latest')).json();
  assert.equal(others, null);

  const boss = await getProfileQueue();
  assert.equal((await boss.findJobs(profileQueue, { id: runId })).length, 1);
  await pool.query('UPDATE pgboss.job SET retry_delay = 0, retry_backoff = false WHERE id = $1', [runId]);

  const refinementCalls = [];
  await registerProfileGenerationWorker(boss, {
    deployment: 'mock-azure',
    respond: async (input) => {
      assert.equal(input.text.format.type, 'json_schema');
      assert.equal(input.text.format.strict, true);
      const context = JSON.parse(input.input);
      if (input.previous_response_id) {
        assert.equal(input.store, true);
        assert.match(input.instructions, /latest guidance/);
        assert.equal(context.materials, undefined, 'A linked turn should send only the new message.');
        refinementCalls.push({ previousId: input.previous_response_id, guidance: context.guidance });
        if (context.guidance === 'Simulate an expired response') throw new ApiError('PREVIOUS_RESPONSE_UNAVAILABLE');
        return raw({ profile: { ...emptyProfile(), displayName: 'Asha' }, evidence: [
          { fieldPath: 'displayName', sourceId: 'source_4', quote: 'Asha studies rainfall using Python.' },
        ] }, 'resp_linked');
      }
      if (context.materials && context.guidance) {
        assert.equal(input.store, true);
        refinementCalls.push(context);
        return raw({ profile: emptyProfile(), evidence: [] }, 'resp_fresh');
      }
      if (context.materials) {
        assert.equal(input.store, true);
        const browserSource = context.materials.find(({ text }) => text.includes('Leena Test records pollen counts.'));
        assert.ok(input.text.format.schema.properties.profile.properties.projects.items.required.includes('researchQuestion'));
        if (browserSource) {
          assert.ok(context.materials.some(({ kind, text }) => kind === 'resume' && text.includes('Buildemics')));
          return raw({ profile: { ...emptyProfile(), displayName: 'Leena Test', headline: 'Records pollen counts' },
            evidence: ['displayName', 'headline'].map((fieldPath) => ({
              fieldPath, sourceId: browserSource.sourceId, quote: 'Leena Test records pollen counts.',
            })),
          }, 'resp_browser_signup');
        }
        generations++;
        if (invalidNext) return Buffer.from('provider body before local validation');
        assert.ok(context.materials.find(({ kind, text }) => kind === 'resume' && text.includes('Buildemics')));
        const document = context.materials.find(({ kind }) => kind === 'document');
        assert.match(document.note, /did not author/);
        const source = context.materials.find(({ kind }) => kind === 'text');
        assert.ok(!source.text.includes('asha@example.test'));
        providerOutput = raw({
          profile: { ...emptyProfile(), displayName: 'Asha', headline: 'Studying rainfall with Python', skills: ['Python', 'Rust'],
            achievements: [{ kind: 'hackathon', title: 'Climate hackathon', description: '', issuerOrEvent: '', result: 'Winner',
              occurredOn: '', evidenceUrl: '', isPublic: true }] },
          evidence: [
            { fieldPath: 'displayName', sourceId: source.sourceId, quote: 'Asha studies rainfall using Python.' },
            { fieldPath: 'headline', sourceId: source.sourceId, quote: 'Asha studies rainfall using Python.' },
            { fieldPath: 'skills.0', sourceId: source.sourceId, quote: 'using Python' },
            { fieldPath: 'skills.1', sourceId: source.sourceId, quote: 'Rust is my best skill' },
            { fieldPath: 'achievements.0.title', sourceId: source.sourceId, quote: 'Participated in the climate hackathon.' },
            { fieldPath: 'achievements.0.result', sourceId: source.sourceId, quote: 'Participated in the climate hackathon.' },
          ],
        }, 'resp_original');
        return providerOutput;
      }
      assert.equal(input.store, false);
      if (checks >= 2) return raw({ decisions: context.claims.map(({ fieldPath }) => ({ fieldPath, supported: true })) });
      checks++;
      assert.ok(context.sourceNotes.some(({ note }) => note.includes('did not author')));
      const checkpoint = await pool.query("SELECT response_body FROM profile_generation_model_responses WHERE run_id = $1 AND phase = 'generate'", [runId]);
      assert.deepEqual(checkpoint.rows[0].response_body, providerOutput);
      assert.ok(!context.claims.some(({ fieldPath }) => fieldPath === 'skills.1'));
      if (checks === 1) throw new Error('Simulated transient verification outage');
      return raw({ decisions: context.claims.map(({ fieldPath }) => ({ fieldPath, supported: fieldPath !== 'achievements.0.result' })) });
    },
  });

  const run = await waitFor(async () => {
    const current = await (await student.request(endpoint + '/latest')).json();
    if (current?.state === 'failed') throw new Error('Generation failed: ' + current.failureCode);
    return current?.state === 'ready' ? current : null;
  });
  assert.equal(run.id, runId);
  assert.equal(generations, 1, 'Retry must reuse the committed generation response.');
  assert.equal(checks, 2);
  assert.equal(reads, 2, 'Retry must reuse both PDF extraction checkpoints.');
  assert.deepEqual(run.result.skills, ['Python']);
  assert.equal(run.result.achievements[0].result, '', 'Participation does not support a win.');
  assert.equal(run.result.achievements[0].isPublic, false);
  assert.equal(run.result.profileLinks[0].isPublic, false);
  assert.ok(run.omittedClaims >= 2);
  assert.equal(run.evidence.length, 4);
  assert.ok(!JSON.stringify(run.result).includes('asha@example.test'));
  assert.ok(run.sources.find(({ kind }) => kind === 'text').text.includes('asha@example.test'));
  assert.equal((await student.request(endpoint + '/' + runId)).headers.get('cache-control'), 'private, no-store');
  assert.ok(!JSON.stringify(run).includes('resp_original'), 'Provider response IDs must stay on the server.');
  assert.equal((await (await student.request('/api/profiles/me')).json()).draft, null);
  await waitFor(() => files.size === 0);
  assert.equal((await pool.query(
    'SELECT count(*)::int FROM profile_generation_extractions e JOIN profile_generation_sources s ON s.id = e.source_id WHERE s.run_id = $1',
    [runId],
  )).rows[0].count, 2);

  invalidNext = true;
  const invalid = await (await expect(await other.request(endpoint, 'POST', submission(randomUUID(), { includePdf: false })), 202)).json();
  const failed = await waitFor(async () => {
    const current = await (await other.request(endpoint + '/' + invalid.runId)).json();
    return current.state === 'failed' ? current : null;
  });
  assert.equal(failed.failureCode, 'invalid_model_output');
  assert.equal((await pool.query("SELECT response_body FROM profile_generation_model_responses WHERE run_id = $1 AND phase = 'generate'",
    [invalid.runId])).rows[0].response_body.toString(), 'provider body before local validation');

  if (process.env.GENERATION_PLAYWRIGHT_MODULE) {
    const { chromium } = await import(process.env.GENERATION_PLAYWRIGHT_MODULE);
    const chrome = await chromium.launch({ executablePath: process.env.GENERATION_CHROME ?? '/usr/bin/google-chrome', headless: true });
    try {
      const context = await chrome.newContext();
      await context.addCookies([...student.cookies].map(([name, value]) => ({ name, value, url: origin })));
      const page = await context.newPage();
      await page.goto(origin + '/profile', { waitUntil: 'networkidle' });
      await page.getByText('AI draft ready', { exact: true }).waitFor();
      assert.equal(await page.getByLabel('Public display name').inputValue(), 'Asha');
      await page.getByRole('button', { name: 'Save draft', exact: true }).click();
      await page.getByText('Private draft saved.', { exact: true }).waitFor();
      await page.getByLabel('Show my profile in the Buildemics public directory').click();
      await page.getByText('Consent saved. Publish when your draft is ready.', { exact: true }).waitFor();
      await page.getByRole('button', { name: 'Publish profile', exact: true }).click();
      const profileLink = page.getByRole('link', { name: 'Open public profile' });
      await profileLink.waitFor();
      const publicPath = await profileLink.getAttribute('href');
      assert.match(await (await expect(await visitor(publicPath), 200)).text(), /Studying rainfall with Python/);
      await page.getByLabel('Show my profile in the Buildemics public directory').click();
      await page.getByText('Your profile is private.', { exact: true }).waitFor();
      await expect(await visitor(publicPath), 404);
      const editor = page.locator('#manual-profile');
      await editor.getByLabel('Public display name').fill('Manual edit');
      await page.getByRole('button', { name: 'Review AI draft' }).click();
      assert.equal(await page.getByRole('region', { name: 'AI profile draft' }).getByLabel('Public display name').inputValue(), 'Asha');
      await page.getByRole('button', { name: 'Refine and rerun' }).click();
      await page.getByLabel('What should the AI change?').fill('Browser rerun');
      await page.getByRole('button', { name: 'Remove resume' }).click();
      await page.getByLabel('Links (one per line)').fill('https://example.test/browser');
      await page.getByRole('button', { name: 'Rerun AI draft' }).click();
      await page.getByRole('button', { name: 'Refine and rerun' }).waitFor();
      assert.equal(await editor.getByLabel('Public display name').inputValue(), 'Manual edit');
      await page.getByRole('button', { name: 'Replace editor fields with AI draft', exact: true }).click();
      await page.getByRole('button', { name: 'Keep editing', exact: true }).click();
      assert.equal(await editor.getByLabel('Public display name').inputValue(), 'Manual edit');
      await page.getByRole('button', { name: 'Replace editor fields with AI draft', exact: true }).click();
      await page.getByRole('button', { name: 'Replace editor fields', exact: true }).click();
      assert.equal(await editor.getByLabel('Public display name').inputValue(), '');
      await page.getByRole('link', { name: 'Go to profile details' }).waitFor();
      await editor.getByRole('status').filter({ hasText: 'AI draft loaded.' }).waitFor();
      assert.equal((await (await student.request('/api/profiles/me')).json()).draft.content.displayName, 'Asha');
      const browserRun = await (await student.request(endpoint + '/latest')).json();
      assert.equal(browserRun.parentRunId, runId);
      assert.equal(browserRun.result.profileLinks[0].url, 'https://example.test/browser');
      assert.ok(!browserRun.sources.some(({ kind }) => kind === 'resume'));
      console.log('Chromium: reviewed, saved, published, revoked consent, and reran after editing materials with manual edits preserved.');
    } finally { await chrome.close(); }
  }

  await expect(await other.request(endpoint, 'POST', refinement(run)), 404);
  await expect(await student.request(endpoint, 'POST', refinement(run, {
    retainedDocuments: [{ sourceId: randomUUID(), context: '' }],
  })), 400);
  const linkedRequest = refinement(run);
  const linked = await (await expect(await student.request(endpoint, 'POST', linkedRequest), 202)).json();
  assert.deepEqual(await (await expect(await student.request(endpoint, 'POST', linkedRequest), 202)).json(), linked);
  const linkedRun = await terminal(student, linked.runId);
  assert.equal(linkedRun.parentRunId, runId);
  assert.equal(linkedRun.result.displayName, 'Asha');
  assert.ok(linkedRun.evidence.every(({ sourceId }) => linkedRun.sources.some(({ id }) => id === sourceId)));
  assert.ok(refinementCalls.some(({ previousId, guidance }) => previousId === 'resp_original' && guidance === linkedRun.guidance));
  assert.equal(reads, 2, 'Retained PDFs should reuse the extraction after storage cleanup.');

  const fallback = await (await expect(await student.request(endpoint, 'POST',
    refinement(linkedRun, { guidance: 'Simulate an expired response' })), 202)).json();
  assert.equal((await terminal(student, fallback.runId)).state, 'ready');
  assert.ok(refinementCalls.some(({ previousId }) => previousId === 'resp_linked'));
  assert.ok(refinementCalls.some(({ materials, guidance }) => materials && guidance === 'Simulate an expired response'));

  const changed = refinement(run, {
    text: 'New facts only.', links: ['https://example.test/new'], retainedDocuments: [],
    contexts: ['A replacement document.'],
  });
  changed.append('documents', new Blob([pdf], { type: 'application/pdf' }), 'Replacement.pdf');
  const changedAccepted = await (await expect(await student.request(endpoint, 'POST', changed), 202)).json();
  const changedRun = await terminal(student, changedAccepted.runId);
  assert.equal(changedRun.state, 'ready');
  assert.deepEqual(changedRun.sources.map(({ kind }) => kind), ['document', 'text', 'link']);
  assert.equal(changedRun.result.profileLinks[0].url, 'https://example.test/new');
  assert.equal(reads, 3);
  const newContext = refinementCalls.find(({ materials }) => materials?.some(({ text }) => text === 'New facts only.'));
  assert.deepEqual(newContext.materials.map(({ kind }) => kind), ['document', 'text', 'link']);
  assert.ok(!JSON.stringify(newContext).includes('did not author'));
  assert.ok(!JSON.stringify(newContext).includes('github.com/example'));
  assert.equal((await pool.query('SELECT previous_response_id FROM profile_generation_runs WHERE id = $1', [changedRun.id])).rows[0].previous_response_id, null);

  await pool.query("UPDATE profile_generation_runs SET created_at = now() - interval '8 days' WHERE id = $1", [runId]);
  await purgeGenerationPayloads();
  assert.equal((await pool.query('SELECT count(*)::int FROM profile_generation_model_responses WHERE run_id = $1 AND response_body IS NULL', [runId])).rows[0].count, 2);
  assert.equal((await (await student.request(endpoint + '/' + runId)).json()).result.displayName, 'Asha');
  if (process.env.GENERATION_PLAYWRIGHT_MODULE) {
    const { chromium } = await import(process.env.GENERATION_PLAYWRIGHT_MODULE);
    const chrome = await chromium.launch({ executablePath: process.env.GENERATION_CHROME ?? '/usr/bin/google-chrome', headless: true });
    try {
      const studentContext = await chrome.newContext();
      const anonymous = await chrome.newContext({ javaScriptEnabled: false });
      const studentPage = await studentContext.newPage();
      const directoryPage = await anonymous.newPage();

      await studentPage.goto(origin);
      await studentPage.getByRole('link', { name: 'Student sign-in' }).click();
      await studentPage.getByRole('link', { name: 'Continue with Google' }).click();
      await studentPage.waitForURL(origin + '/profile');
      await studentPage.getByText('AI profile draft', { exact: true }).waitFor();
      await studentPage.getByLabel('Resume PDF', { exact: true }).setInputFiles({
        name: 'Resume.pdf', mimeType: 'application/pdf', buffer: pdf,
      });
      await studentPage.getByLabel('Describe your work or paste resume text').fill('Leena Test records pollen counts.');
      await studentPage.getByRole('button', { name: 'Generate draft', exact: true }).click();
      await studentPage.getByText('AI draft ready', { exact: true }).waitFor({ timeout: 30000 });
      const editor = studentPage.locator('#manual-profile');
      const displayName = editor.getByLabel('Public display name');
      await displayName.fill('Leena Pollen');
      const workspaceNav = studentPage.getByRole('navigation', { name: 'Profile workspace' });
      await workspaceNav.getByRole('link', { name: 'Card settings' }).click();
      await workspaceNav.locator('[aria-current="location"][href="#card-settings"]').waitFor();
      await workspaceNav.getByRole('link', { name: 'Profile details' }).click();
      await workspaceNav.locator('[aria-current="location"][href="#manual-profile"]').waitFor();
      assert.equal(await displayName.inputValue(), 'Leena Pollen');
      await editor.getByLabel('Skills', { exact: true }).fill('Statistics, Botany');
      await editor.getByLabel('Skills to display').selectOption('custom');
      await editor.getByLabel('Card skill 1').selectOption('Botany');
      const addProject = editor.getByRole('button', { name: 'Add project or research' });
      await addProject.click();
      await editor.getByLabel('Title', { exact: true }).nth(0).fill('Pollen counts notebook');
      await addProject.click();
      await editor.getByLabel('Title', { exact: true }).nth(1).fill('Seasonal pollen map');
      await editor.getByLabel(/Work type/).nth(1).selectOption('research');
      await editor.getByLabel('Research question (optional)', { exact: true }).nth(1).fill('How do pollen counts change across seasons?');
      await editor.getByLabel('Your contribution', { exact: true }).nth(1).fill('I counted pollen grains and mapped the observations.');
      await editor.getByLabel('Work to feature').selectOption({ label: 'Seasonal pollen map' });
      const liveCard = studentPage.getByRole('region', { name: 'Directory card preview' }).locator('.student-card');
      assert.deepEqual(await liveCard.locator('.profile-tags li').allTextContents(), ['Botany', 'Statistics']);
      await liveCard.getByText('Seasonal pollen map', { exact: true }).waitFor();
      const saveButton = studentPage.getByRole('button', { name: 'Save draft', exact: true });
      const skills = editor.getByLabel('Skills', { exact: true });
      await skills.fill('Statistics, Botany, botany');
      await saveButton.click();
      await editor.getByRole('alert').filter({ hasText: 'Remove duplicate tags.' }).waitFor();
      assert.equal(await displayName.inputValue(), 'Leena Pollen');
      await skills.fill('Statistics, Botany');
      await saveButton.click();
      await editor.getByText('Private draft saved.', { exact: true }).waitFor();
      await studentPage.reload();
      await displayName.waitFor();
      assert.equal(await displayName.inputValue(), 'Leena Pollen');
      assert.equal(await saveButton.isDisabled(), true);

      await directoryPage.goto(origin + '/students?q=Leena+Pollen');
      await directoryPage.getByRole('heading', { name: 'No matching students' }).waitFor();
      await workspaceNav.getByRole('link', { name: 'Preview & publish' }).click();
      await workspaceNav.locator('[aria-current="location"][href="#publish-panel"]').waitFor();
      const visibility = studentPage.getByRole('switch', { name: 'Show my profile in the Buildemics public directory' });
      assert.equal(await visibility.isChecked(), false);
      await visibility.click();
      await studentPage.getByText('Consent saved. Publish when your draft is ready.', { exact: true }).waitFor();
      await studentPage.getByRole('button', { name: 'Publish profile', exact: true }).click();
      await studentPage.getByRole('link', { name: 'Open public profile' }).waitFor();

      await directoryPage.goto(origin + '/students');
      await directoryPage.getByLabel('Search students').fill('Leena Pollen');
      await directoryPage.getByRole('button', { name: 'Search', exact: true }).click();
      const cardLink = directoryPage.getByRole('link', { name: /View Leena Pollen/ });
      await cardLink.getByText('Seasonal pollen map', { exact: true }).waitFor();
      assert.deepEqual(await cardLink.locator('.profile-tags li').allTextContents(), ['Botany', 'Statistics']);
      await cardLink.click();
      await directoryPage.getByRole('heading', { name: 'Leena Pollen' }).waitFor();
      const showcase = directoryPage.getByRole('region', { name: 'Featured research' });
      await showcase.getByRole('heading', { name: 'Seasonal pollen map' }).waitFor();
      await showcase.getByText('How do pollen counts change across seasons?').waitFor();
      await showcase.getByText('I counted pollen grains and mapped the observations.').waitFor();
      const publicUrl = directoryPage.url();
      const sharingContext = await chrome.newContext({
        viewport: { width: 375, height: 812 }, permissions: ['clipboard-read', 'clipboard-write'],
      });
      await sharingContext.addInitScript(() => {
        Object.defineProperty(navigator, 'share', { value: async (payload) => { window.sharedProfile = payload; } });
      });
      const sharingPage = await sharingContext.newPage();
      await sharingPage.goto(publicUrl);
      await sharingPage.getByRole('button', { name: 'View link preview' }).click();
      const previewImage = sharingPage.getByRole('img', { name: /Leena Pollen.*Seasonal pollen map/ });
      await previewImage.waitFor();
      await sharingPage.waitForFunction((image) => image.complete && image.naturalWidth === 1200 && image.naturalHeight === 630,
        await previewImage.elementHandle());
      assert.ok(await sharingPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
      await sharingPage.getByRole('button', { name: 'Hide link preview' }).click();
      await previewImage.waitFor({ state: 'detached' });
      await sharingPage.getByRole('button', { name: 'Share', exact: true }).click();
      assert.deepEqual(await sharingPage.evaluate(() => window.sharedProfile), {
        title: 'Leena Pollen', text: 'Records pollen counts', url: publicUrl,
      });
      await sharingPage.getByRole('button', { name: 'Copy link', exact: true }).click();
      await sharingPage.getByText('Link copied.', { exact: true }).waitFor();
      assert.equal(await sharingPage.evaluate(() => navigator.clipboard.readText()), publicUrl);
      await sharingPage.evaluate(() => {
        Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => { throw new DOMException('Denied'); } } });
      });
      await sharingPage.getByRole('button', { name: 'Copy link', exact: true }).click();
      const manualLink = sharingPage.getByLabel('Public profile link');
      assert.equal(await manualLink.inputValue(), publicUrl);
      await sharingPage.waitForFunction((input) =>
        document.activeElement === input && input.selectionStart === 0 && input.selectionEnd === input.value.length,
        await manualLink.elementHandle());
      await sharingContext.close();
      await studentPage.getByLabel('Show my profile in the Buildemics public directory').click();
      await studentPage.getByText('Your profile is private.', { exact: true }).waitFor();
      assert.equal((await directoryPage.goto(publicUrl)).status(), 404);
      await directoryPage.goto(origin + '/students?q=Leena+Pollen');
      await directoryPage.getByRole('heading', { name: 'No matching students' }).waitFor();
      console.log('Chromium: new student OAuth signup, PDF upload, generated draft edit, consent and publish, anonymous SSR search, share and copy link, and withdrawal.');
    } finally { await chrome.close(); }
  }
  await testDirectory({ signIn, expect, visitor, pool, boss });
  await testDiscovery({ signIn, expect, visitor, pool, origin });
  console.log('Passed: authenticated multipart upload, idempotency, retry checkpoints, evidence matching, semantic filtering, raw response persistence, cleanup.');
} finally {
  next.kill('SIGTERM');
  api.close();
  mock.close();
  await stopProfileQueue();
  await pool.end();
}
