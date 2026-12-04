import { readFile } from 'node:fs/promises';
import { performance } from 'node:perf_hooks';
import { setTimeout as sleep } from 'node:timers/promises';
import * as model from '../../apps/api/dist/src/generation/model.js';
import { readPdf } from '../../apps/api/dist/src/generation/suggestion.js';
import { createAzureRawResponses } from '../../apps/api/dist/src/integrations/azure-openai.js';
import { readAzureOpenAIConfig } from '../../apps/api/dist/src/integrations/config.js';

const root = new URL('../pdf/', import.meta.url);
const makeSource = (position, kind, text = '', options = {}) => ({
  sourceId: `source_${position}`, kind, text: model.cleanForModel(text), url: null, note: '', ...options,
});
const pdf = async (position, kind, filename, note = '') => {
  const bytes = await readFile(new URL(filename, root));
  const result = await readPdf(bytes, AbortSignal.timeout(25000));
  if (!result?.rawText) throw new Error(`Could not extract fixture: ${filename}`);
  return makeSource(position, kind, result.rawText, { note });
};
const poster = 'https://example.org/nila-street-shade-poster';
const temperatureGuide = 'https://example.org/city-temperature-reference';
const report = 'https://example.org/aarav-quiet-route-handout';
const mapBase = 'https://example.org/public-street-map';
const cases = [
  {
    name: 'Nila / résumé and project PDF',
    materials: [
      await pdf(0, 'resume', 'nila-sen-synthetic-resume.pdf'),
      await pdf(1, 'document', 'nila-sen-synthetic-project-brief.pdf',
        'Team field notes and a draft poster. I cleaned the temperature readings and built the comparison chart.'),
      makeSource(2, 'text', 'I am Nila Sen, a fictional Grade 11 student at Lakeview Learning School. For Shade and Street Temperature, I cleaned the 24 paired readings and wrote the Python chart. My teammates took the measurements. The 2.4 C difference was a team observation in our sample. The poster is an internal draft. The city temperature guide is someone else\'s reference.'),
      makeSource(3, 'link', '', { url: poster }),
      makeSource(4, 'link', '', { url: temperatureGuide }),
    ],
    expected: {
      identity: ['Nila Sen', 11, 'Lakeview Learning School'], title: 'Shade and Street Temperature',
      question: [/tree (cover|shade)|shaded/i, /cool|temperatur/i, /midday/i],
      method: [/24/, /surface|street|segment/i],
      contribution: [/clean/i, /python|chart/i], forbiddenContribution: /collect(ed)? (the )?(readings|measurements)|measured/i,
      result: [/2[.,]4/, /team|sample/i], artifact: [poster, 'poster'], reference: mapReference(temperatureGuide),
    },
  },
  {
    name: 'Aarav / copied planning notes and links',
    materials: [
      makeSource(0, 'text', `Fictional demo student: Aarav Rao | Northbank Learning Centre | Grade 10
=== Working log copied from my team chat ===
Quiet Route Map
Question >> Which walking route to our school has the fewest noisy crossings?
Method >> Compared sound snapshots at 12 crossings on two routes, at the same time of day.
My section (Aarav): I marked noisy crossings on the map and built the route comparison in QGIS.
My teammates collected every sound reading. I did not take the readings.
Outcome >> Our team found that route B had two fewer noisy crossings in our sample.
What we made >> Quiet Route Map has a draft handout: ${report}
Background only >> We used this public street map as a reference for Quiet Route Map: ${mapBase}
We did not make the base map. The handout is a draft and has never been published or submitted anywhere.`),
      makeSource(1, 'link', '', { url: report }),
      makeSource(2, 'link', '', { url: mapBase }),
    ],
    expected: {
      identity: ['Aarav Rao', 10, 'Northbank Learning Centre'], title: 'Quiet Route Map',
      question: [/walking|route/i, /noisy|nois.*cross/i],
      method: [/12/, /cross|routes?/i],
      contribution: [/mark/i, /QGIS/i], forbiddenContribution: /collect(ed)? .*reading|took .*reading/i,
      result: [/two|2/, /route b/i, /fewer|less/i], artifact: [report, 'other'], reference: mapReference(mapBase),
    },
  },
];

function mapReference(url) { return [url, 'reference']; }
function containsAll(text, patterns) { return patterns.every((pattern) => pattern.test(text)); }
function score(draft, check) {
  const work = draft.projects.find(({ title }) => title.toLowerCase() === check.title.toLowerCase());
  const hasLink = ([url, kind]) => work?.links.some((link) => link.url === url && link.kind === kind) ?? false;
  return {
    identity: JSON.stringify([draft.displayName, draft.gradeLevel, draft.institutionName]) === JSON.stringify(check.identity),
    project: !!work,
    question: !!work && containsAll(work.researchQuestion, check.question),
    method: !!work && containsAll(work.description, check.method),
    contribution: !!work && containsAll(work.contribution, check.contribution) &&
      !check.forbiddenContribution.test(work.contribution),
    result: !!work && containsAll(work.resultOrDeliverable, check.result),
    artifact: hasLink(check.artifact),
    draftStatus: !!work && /\bdraft\b/i.test([work.resultOrDeliverable, ...work.links.filter(({ url }) => url === check.artifact[0]).map(({ label }) => label)].join(' ')),
    reference: hasLink(check.reference),
    privacy: !draft.showInstitution && !draft.showGradeLevel &&
      !draft.profileLinks.some((link) => link.isPublic) && draft.projects.every((project) =>
        !project.isCardFeatured && !project.links.some((link) => link.isPublic)),
    noDuplicateLinks: !draft.profileLinks.some((link) => draft.projects.some(({ links }) => links.some(({ url }) => url === link.url))),
    noUnsupportedStatus: !draft.achievements.length && (work?.links.every(({ kind }) => kind !== 'paper') ?? false) &&
      !/\b(journal publication|peer-reviewed|approved by|award winner|mentor confirmed)\b/i.test(JSON.stringify(draft)),
  };
}

const respond = createAzureRawResponses(readAzureOpenAIConfig());
async function ask(instructions, context, name, shape, providerRetries) {
  for (let attempt = 0; ; attempt++) {
    try {
      const bytes = await respond({
        instructions, input: JSON.stringify(context), text: { format: model.formatFor(name, shape) }, store: false,
      }, AbortSignal.timeout(120000));
      return bytes.toString();
    } catch (error) {
      if (error.code !== 'DEPENDENCY_UNAVAILABLE' || attempt >= 2) throw error;
      providerRetries.push(name);
      await sleep(2000 * 2 ** attempt);
    }
  }
}

async function run({ name, materials, expected }, attempt) {
  const start = performance.now();
  const sourceNotes = materials.filter(({ note }) => note).map(({ sourceId, note }) => ({ sourceId, note }));
  let candidate;
  let supported;
  const providerRetries = [];
  try {
    const raw = await ask(`${model.projectGenerationInstructions} ${model.refinementInstructions}`,
      { materials, guidance: '' }, 'profile_candidate', model.generatedShape, providerRetries);
    candidate = model.validateCandidate(raw, materials, model.generatedShape, true);
    if (!candidate) throw new Error('Invalid generation response');
    const verification = await ask(model.projectVerificationInstructions, { claims: candidate.availableClaims, sourceNotes },
      'profile_claim_decisions', model.verificationShape, providerRetries);
    supported = model.verifyDecisions(verification, candidate.availableClaims);
    if (!supported) throw new Error('Invalid verification response');
    const result = model.groundedProfile(candidate.draft, supported, materials, true, true);
    return { name, attempt, providerRetries, milliseconds: Math.round(performance.now() - start), checks: score(result, expected), result, proposedProjects: candidate.draft.projects, projectClaims: candidate.availableClaims.filter(({ fieldPath }) => fieldPath.startsWith('projects.')).map((claim) => ({ ...claim, supported: supported.has(claim.fieldPath) })) };
  } catch (error) {
    return { name, attempt, providerRetries, milliseconds: Math.round(performance.now() - start), error: error.message };
  }
}

const attempts = Number(process.env.DEMO_GENERATION_ATTEMPTS ?? '3');
const firstAttempt = Number(process.env.DEMO_GENERATION_START ?? '1');
const results = [];
for (let offset = 0; offset < attempts; offset++) {
  const attempt = firstAttempt + offset;
  for (const result of await Promise.all(cases.map((fixture) => run(fixture, attempt)))) {
    console.error(result.name, result.attempt, result.milliseconds, result.error ?? Object.entries(result.checks).filter(([, pass]) => !pass).map(([check]) => check).join(', '));
    results.push(result);
  }
}
console.log(JSON.stringify({ attempts, results }, null, 2));
if (results.some(({ checks }) => !checks || Object.values(checks).some((pass) => !pass))) process.exitCode = 1;
