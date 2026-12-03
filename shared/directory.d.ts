import type { PublicCardProject } from './profile.js';

export interface DirectoryCard {
  slug: string;
  displayName: string;
  headline: string;
  institutionName: string | null;
  gradeLevel: number | null;
  skills: string[];
  isBuildemicsResearcher: boolean;
  project: PublicCardProject | null;
}

export interface DirectoryPage {
  students: DirectoryCard[];
  page: number;
  hasNextPage: boolean;
}
