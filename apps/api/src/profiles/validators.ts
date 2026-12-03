import { z } from 'zod';
import type {
  PublishProfileRequest, SaveDraftRequest, UpdateConsentRequest,
} from '@buildemics/contracts/profile';

// Match the database's case- and whitespace-insensitive comparison keys.
const tagKey = (value: string) => value.trim().replace(/\s+/g, ' ').toLowerCase();
const unique = (values: readonly string[]) => new Set(values).size === values.length;
const text = (limit: number) => z.string().trim().max(limit);
const title = (limit: number) => text(limit).min(1, 'Enter a title or label.');
const tags = z.array(text(120).min(1)).max(20).refine((values) => unique(values.map(tagKey)), 'Remove duplicate tags.');
const date = z.union([z.literal(''), z.iso.date()]);

const webUrl = text(2048).transform((value, ctx) => {
  const url = URL.parse(value);
  if (!url || (url.protocol !== 'http:' && url.protocol !== 'https:') || url.username || url.password || url.href.length > 2048) {
    ctx.addIssue({ code: 'custom', message: 'Enter an HTTP or HTTPS URL without credentials.' });
    return z.NEVER;
  }
  return url.href;
});

const profileLink = z.strictObject({
  kind: z.enum(['github', 'linkedin', 'portfolio', 'website', 'other']),
  label: title(100), url: webUrl, isPublic: z.boolean(),
});
const projectLink = z.strictObject({
  kind: z.enum(['repository', 'demo', 'paper', 'poster', 'dataset', 'presentation', 'reference', 'other']),
  label: title(100), url: webUrl, isPublic: z.boolean(),
});

const project = z.strictObject({
  kind: z.enum(['project', 'research']), title: title(180), description: text(3000),
  contribution: text(1200), researchQuestion: text(360).refine((question) => !question.includes('\u0000')).optional(),
  resultOrDeliverable: text(1200).refine((value) => !value.includes('\u0000')).optional(),
  topics: tags, completedOn: date,
  isPublic: z.boolean(), isCardFeatured: z.boolean(),
  links: z.array(projectLink).max(8).refine((links) => unique(links.map(({ url }) => url)), 'Remove duplicate project URLs.'),
}).refine(({ isPublic, isCardFeatured }) => !isCardFeatured || isPublic, 'Only a visible project can be featured.');

const achievement = z.strictObject({
  kind: z.enum(['hackathon', 'award', 'certification', 'scholarship', 'leadership', 'other']),
  title: title(180), description: text(2000), issuerOrEvent: text(180), result: text(180),
  occurredOn: date, evidenceUrl: z.union([z.literal(''), webUrl]), isPublic: z.boolean(),
});

export const profileDraft = z.strictObject({
  displayName: text(120), headline: text(200), institutionName: text(180),
  gradeLevel: z.number().int().min(1).max(12).nullable(), degreeName: text(180),
  majors: tags, subjects: tags, skills: tags, careerInterests: tags,
  showInstitution: z.boolean(), showGradeLevel: z.boolean(),
  cardPreferences: z.strictObject({
    showInstitution: z.boolean(),
    showGradeLevel: z.boolean(),
    showWork: z.boolean(),
    skills: z.array(text(120).min(1)).max(4).refine((items) => unique(items.map(tagKey)), 'Choose each skill once.').nullable(),
  }).optional(),
  projects: z.array(project).max(12)
    .refine((items) => items.filter(({ isCardFeatured }) => isCardFeatured).length <= 1, 'Feature only one project.')
    .refine((items) => unique(items.map(({ kind, title }) => JSON.stringify([kind, tagKey(title)]))), 'Remove duplicate project titles within each kind.'),
  profileLinks: z.array(profileLink).max(12).refine((links) => unique(links.map(({ url }) => url)), 'Remove duplicate profile URLs.'),
  achievements: z.array(achievement).max(12).refine((items) => unique(items.map((item) => JSON.stringify([
    item.kind, tagKey(item.title), tagKey(item.issuerOrEvent), item.occurredOn,
  ]))), 'Remove duplicate achievements.'),
}).refine((draft) => !draft.showInstitution || Boolean(draft.institutionName), 'Enter a school or college before showing it.')
  .refine((draft) => !draft.showGradeLevel || draft.gradeLevel !== null, 'Select a grade before showing it.')
  .refine((draft) => draft.cardPreferences?.skills?.every((skill) => draft.skills.includes(skill)) ?? true,
    'Card skills must come from your profile skills.');

export const saveDraftBody = z.strictObject({
  content: profileDraft,
  revision: z.number().int().min(0).max(2147483646),
}) satisfies z.ZodType<SaveDraftRequest>;
export const consentBody = z.strictObject({ consent: z.boolean() }) satisfies z.ZodType<UpdateConsentRequest>;
export const publishBody = z.strictObject({
  revision: z.number().int().min(1).max(2147483646),
}) satisfies z.ZodType<PublishProfileRequest>;
export const profileSlug = z.string().max(80).regex(/^[a-z0-9]+(-[a-z0-9]+)*$/);
