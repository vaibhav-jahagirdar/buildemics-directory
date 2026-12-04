export type ProfileLinkKind = 'github' | 'linkedin' | 'portfolio' | 'website' | 'other';
export type ProjectLinkKind = 'repository' | 'demo' | 'paper' | 'poster' | 'dataset' | 'presentation' | 'reference' | 'other';
export type AchievementKind = 'hackathon' | 'award' | 'certification' | 'scholarship' | 'leadership' | 'other';

export interface ProfileLink<Kind extends string> {
  kind: Kind;
  label: string;
  url: string;
  isPublic: boolean;
}

export interface ProjectDraft {
  kind: 'project' | 'research';
  title: string;
  description: string;
  contribution: string;
  researchQuestion?: string;
  resultOrDeliverable?: string;
  topics: string[];
  completedOn: string;
  isPublic: boolean;
  isCardFeatured: boolean;
  links: ProfileLink<ProjectLinkKind>[];
}

export interface AchievementDraft {
  kind: AchievementKind;
  title: string;
  description: string;
  issuerOrEvent: string;
  result: string;
  occurredOn: string;
  evidenceUrl: string;
  isPublic: boolean;
}

export interface CardPreferences {
  showInstitution: boolean;
  showGradeLevel: boolean;
  showWork: boolean;
  skills: string[] | null;
}

export interface ProfileDraft {
  displayName: string;
  headline: string;
  institutionName: string;
  gradeLevel: number | null;
  degreeName: string;
  majors: string[];
  subjects: string[];
  skills: string[];
  careerInterests: string[];
  showInstitution: boolean;
  showGradeLevel: boolean;
  cardPreferences?: CardPreferences;
  projects: ProjectDraft[];
  profileLinks: ProfileLink<ProfileLinkKind>[];
  achievements: AchievementDraft[];
}

export interface SaveDraftRequest {
  content: ProfileDraft;
  revision: number;
}

export interface UpdateConsentRequest {
  consent: boolean;
}

export interface PublishProfileRequest {
  revision: number;
}

type PublicLink = Pick<ProfileLink<string>, 'kind' | 'label' | 'url'>;

export type PublicCardProject = Pick<ProjectDraft, 'kind' | 'title'> & {
  researchQuestion: string | null;
  contribution: string | null;
  resultOrDeliverable: string | null;
  description: string | null;
  artifactKinds: ProjectLinkKind[];
};

export interface PublicProfile {
  slug: string | null;
  displayName: string;
  headline: string;
  institutionName: string | null;
  gradeLevel: number | null;
  degreeName: string | null;
  majors: string[];
  subjects: string[];
  skills: string[];
  careerInterests: string[];
  isBuildemicsResearcher: boolean;
  cardProject: PublicCardProject | null;
  projects: Array<Omit<ProjectDraft, 'isPublic' | 'links' | 'description' | 'contribution' | 'completedOn' | 'researchQuestion' | 'resultOrDeliverable'> & {
    description: string | null;
    contribution: string | null;
    researchQuestion: string | null;
    resultOrDeliverable: string | null;
    completedOn: string | null;
    links: PublicLink[];
  }>;
  profileLinks: PublicLink[];
  achievements: Array<Omit<AchievementDraft, 'isPublic' | 'description' | 'issuerOrEvent' | 'result' | 'occurredOn' | 'evidenceUrl'> & {
    description: string | null;
    issuerOrEvent: string | null;
    result: string | null;
    occurredOn: string | null;
    evidenceUrl: string | null;
  }>;
}

export interface Publication {
  consent: boolean;
  slug: string | null;
  publishedAt: string | null;
  isBuildemicsResearcher: boolean;
}

export interface ProfileEditorState {
  draft: { content: ProfileDraft; revision: number; updatedAt: string } | null;
  publication: Publication;
  preview: PublicProfile | null;
}

export interface ProfileGenerationRun {
  id: string;
  state: 'queued' | 'processing' | 'ready' | 'failed';
  stage: 'queued' | 'extracting' | 'generating' | 'verifying' | 'finished';
  baseDraftRevision: number;
  parentRunId: string | null;
  guidance: string | null;
  result: ProfileDraft | null;
  failureCode: 'unreadable_pdf' | 'pdf_missing' | 'pdf_integrity_failed' | 'invalid_model_output' | 'generation_unavailable' | null;
  omittedClaims: number;
  sources: {
    id: string; kind: 'resume' | 'document' | 'text' | 'link'; filename: string | null;
    context: string | null; text: string | null; url: string | null; canReuse: boolean;
  }[];
  evidence: { fieldPath: string; sourceId: string }[];
  createdAt: string;
  finishedAt: string | null;
}
