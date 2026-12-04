import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { emptyProfile } from '../dist/src/generation/model.js';

export async function testDiscovery({ signIn, expect, visitor, pool, origin }) {
  const signedIn = await signIn(randomUUID());
  const headline = 'Studying pollen </script><script id="discovery-probe"> inert';
  const secret = 'Hidden School Discovery Fixture';
  const content = {
    ...emptyProfile(), displayName: 'Atlas [Discovery]', headline, institutionName: secret,
    skills: ['Microscopy'],
    projects: [
      { kind: 'research', title: 'Pollen Atlas', description: 'Observed pollen grains under a microscope.', contribution: '',
        topics: ['Botany'], completedOn: '', isPublic: true, isCardFeatured: false, links: [] },
      { kind: 'project', title: 'Student-selected Focus Project', description: 'A public student project.',
        researchQuestion: 'How does shade change the rate of soil drying?',
        contribution: 'I measured soil moisture and graphed the drying curves.',
        resultOrDeliverable: 'Our team produced a field study poster.',
        topics: [], completedOn: '', isPublic: true, isCardFeatured: true, links: [
          { kind: 'paper', label: 'Project write-up', url: 'https://example.test/soil-paper', isPublic: true },
          { kind: 'poster', label: 'Field study poster', url: 'https://example.test/soil-poster', isPublic: true },
          { kind: 'repository', label: 'Analysis notebook', url: 'https://example.test/soil-code', isPublic: true },
          { kind: 'other', label: 'Private working notes', url: 'https://example.test/private-working-notes', isPublic: false },
        ] },
      { kind: 'project', title: 'Unpublished Discovery Project', description: '', contribution: '',
        topics: [], completedOn: '', isPublic: false, isCardFeatured: false, links: [] },
    ],
  };

  await expect(await signedIn.request('/api/profiles/me/draft', 'PUT', {
    content: { ...content, projects: [{ ...content.projects[0], researchQuestion: 'Q'.repeat(361) }] }, revision: 0,
  }), 400);
  const saved = await (await expect(await signedIn.request('/api/profiles/me/draft', 'PUT', { content, revision: 0 }), 200)).json();
  const robots = await (await expect(await visitor('/robots.txt'), 200)).text();
  assert.match(robots, /User-Agent: OAI-SearchBot\s+Disallow: \/api\//i);
  assert.doesNotMatch(robots, /^Allow: \/[ \t]*$/im);
  assert.match(robots, /User-Agent: GPTBot\s+Disallow: \//i);
  assert.ok(robots.includes('Sitemap: ' + origin + '/sitemap.xml'));

  const before = await (await expect(await visitor('/sitemap.xml'), 200)).text();
  assert.doesNotMatch(before, /atlas-discovery/);
  await expect(await signedIn.request('/api/profiles/me/consent', 'PATCH', { consent: true }), 200);
  const { slug } = await (await expect(await signedIn.request('/api/profiles/me/publish', 'POST',
    { revision: saved.draft.revision }), 200)).json();
  const path = '/students/' + slug;
  const canonical = origin + path;

  const sitemap = await expect(await visitor('/sitemap.xml'), 200);
  assert.match(sitemap.headers.get('content-type'), /^application\/xml/);
  assert.equal(sitemap.headers.get('cache-control'), 'no-store');
  const xml = await sitemap.text();
  assert.match(xml, /<urlset xmlns="http:\/\/www\.sitemaps\.org\/schemas\/sitemap\/0\.9">/);
  assert.ok(xml.includes('<loc>' + canonical + '</loc><lastmod>'));
  assert.doesNotMatch(xml, /\/sign-in|\/platform|\/api\/|student_generation/);

  const guide = await expect(await visitor('/llms.txt'), 200);
  assert.match(guide.headers.get('content-type'), /^text\/plain/);
  assert.equal(guide.headers.get('cache-control'), 'no-store');
  const text = await guide.text();
  assert.match(text, /^# Buildemics Student Directory/);
  assert.ok(text.includes('[Atlas \\[Discovery\\]](' + canonical + ')'));
  assert.ok(text.includes(origin + '/sitemap.xml'));

  const html = await (await expect(await visitor(path), 200)).text();
  const head = html.split('</head>', 1)[0];
  assert.ok(head.includes('<link rel="canonical" href="' + canonical + '"'));
  const script = html.match(/<script type="application\/ld\+json">([^<]*)<\/script>/);
  assert.ok(script, 'Structured data must be available in the server-rendered HTML.');
  const profile = JSON.parse(script[1]);
  assert.equal(profile['@type'], 'ProfilePage');
  assert.equal(profile.mainEntity['@type'], 'Person');
  assert.equal(profile.mainEntity.name, content.displayName);
  assert.equal(profile.mainEntity.url, canonical);
  assert.equal(profile.mainEntity.description, headline);
  assert.deepEqual(profile.mainEntity.knowsAbout, ['Microscopy']);
  assert.deepEqual(profile.hasPart.map(({ name }) => name), ['Pollen Atlas', 'Student-selected Focus Project']);
  assert.ok(!script[1].includes(secret));
  assert.doesNotMatch(html, /<script id="discovery-probe">/);

  const imageUrl = head.match(/property="og:image" content="([^"]+)"/)?.[1];
  assert.ok(imageUrl?.startsWith(canonical + '/share-image?v='));
  assert.match(head, /name="twitter:card" content="summary_large_image"/);
  assert.match(head, /property="og:image:alt" content="[^"]+Student-selected Focus Project"/);
  assert.doesNotMatch(head, /Unpublished Discovery Project|Hidden School Discovery Fixture/);
  const { cardProject, projects } = await (await expect(await visitor('/api/profiles/public/' + slug), 200)).json();
  const showcase = html.match(/<section class="featured-work"[^>]*>[\s\S]*?<\/section>/)?.[0];
  assert.ok(showcase);
  assert.match(showcase, /Research question.*How does shade change the rate of soil drying\?/);
  assert.match(showcase, /What I did.*I measured soil moisture and graphed the drying curves\./);
  assert.match(showcase, /Result or deliverable.*Our team produced a field study poster\./);
  const directory = await (await expect(await visitor('/students?q=Atlas+%5BDiscovery%5D'), 200)).text();
  assert.match(directory, /How does shade change the rate of soil drying\?/);
  assert.match(directory, /Paper · Poster/);
  assert.ok(directory.includes(content.projects[1].contribution));
  assert.doesNotMatch(directory, /private-working-notes/);
  for (const kind of ['paper', 'poster', 'code']) assert.ok(showcase.includes('https://example.test/soil-' + kind));
  assert.doesNotMatch(html, /private-working-notes|Private working notes/);
  assert.equal(projects.find(({ title }) => title === cardProject.title).researchQuestion, content.projects[1].researchQuestion);
  assert.equal(cardProject.title, 'Student-selected Focus Project');
  assert.equal(cardProject.researchQuestion, content.projects[1].researchQuestion);
  assert.deepEqual([...cardProject.artifactKinds].sort(), ['paper', 'poster', 'repository']);

  async function png() {
    const image = await expect(await visitor(path + '/share-image'), 200);
    assert.match(image.headers.get('content-type'), /^image\/png/);
    assert.equal(image.headers.get('cache-control'), 'no-store');
    const bytes = Buffer.from(await image.arrayBuffer());
    assert.equal(bytes.subarray(0, 8).toString('hex'), '89504e470d0a1a0a');
    assert.equal(bytes.readUInt32BE(16), 1200);
    assert.equal(bytes.readUInt32BE(20), 630);
    return bytes;
  }

  const publishedImage = await png();
  const next = {
    ...content, headline: 'Draft-only headline',
    projects: content.projects.map((project) => project.isCardFeatured
      ? { ...project, researchQuestion: 'What happens after the soil is watered again?' } : project),
    cardPreferences: { showInstitution: true, showGradeLevel: true, showWork: false, skills: null },
  };
  const pending = await (await expect(await signedIn.request('/api/profiles/me/draft', 'PUT',
    { content: next, revision: saved.draft.revision }), 200)).json();
  assert.deepEqual(await png(), publishedImage, 'Saving a private draft must not change the share image.');
  const whileDraft = await (await expect(await visitor(path), 200)).text();
  assert.match(whileDraft, /How does shade change the rate of soil drying/);
  assert.doesNotMatch(whileDraft, /What happens after the soil is watered again/);
  await expect(await signedIn.request('/api/profiles/me/publish', 'POST', { revision: pending.draft.revision }), 200);
  assert.notDeepEqual(await png(), publishedImage);
  const updated = await (await expect(await visitor(path), 200)).text();
  const updatedHead = updated.split('</head>', 1)[0];
  assert.match(updatedHead, /property="og:description" content="Draft-only headline"/);
  assert.doesNotMatch(updatedHead, /Student-selected Focus Project/);
  assert.notEqual(updatedHead.match(/property="og:image" content="([^"]+)"/)?.[1], imageUrl);
  assert.ok(updated.includes('Student-selected Focus Project'), 'Hiding work from the card must leave public profile work visible.');
  assert.doesNotMatch(updated, /class="featured-work"/);
  assert.match(updated, /What happens after the soil is watered again/);

  await expect(await signedIn.request('/api/profiles/me/consent', 'PATCH', { consent: false }), 200);
  await expect(await visitor(path + '/share-image'), 404);
  await expect(await visitor(path), 404);
  for (const artifact of ['/sitemap.xml', '/llms.txt']) {
    const response = await expect(await visitor(artifact), 200);
    assert.ok(!(await response.text()).includes(canonical), artifact + ' must remove the withdrawn profile.');
  }

  // Cross the configured per-file limit without involving the application worker or any provider.
  await pool.query(`WITH batch AS (
      INSERT INTO users (supabase_user_id) SELECT gen_random_uuid() FROM generate_series(1, 5001) RETURNING id
    )
    INSERT INTO user_profiles (user_id, directory_consent, published_at, display_name, slug, headline)
    SELECT id, true, now(), 'Sitemap scale fixture', 'sitemap-fixture-' || id, 'Sitemap scale fixture' FROM batch`);
  const root = await (await expect(await visitor('/sitemap.xml'), 200)).text();
  assert.match(root, /<sitemapindex /);
  const shards = [...root.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) => new URL(url));
  assert.equal(shards.length, 2);
  const seen = new Set();
  for (const { pathname, origin: shardOrigin } of shards) {
    assert.equal(shardOrigin, origin);
    assert.match(pathname, /^\/sitemap-[a-z0-9~-]+\.xml$/);
    const leaf = await (await expect(await visitor(pathname), 200)).text();
    assert.match(leaf, /<urlset /);
    for (const [, url] of leaf.matchAll(/<loc>([^<]+)<\/loc>/g)) {
      assert.ok(!seen.has(url), 'Sitemap shards overlap at ' + url);
      seen.add(url);
    }
  }
  const { rows: [{ count }] } = await pool.query('SELECT count(*)::int AS count FROM public_student_profiles');
  assert.equal(seen.size, count + 2);
  assert.ok(seen.has(origin + '/students'));
  assert.ok(!seen.has(canonical));
  await expect(await visitor('/sitemaps/z~a.xml'), 404);
  console.log('Passed: public profile JSON-LD, canonical URLs, crawler rules, sitemap ranges, and withdrawal from discovery.');
}
