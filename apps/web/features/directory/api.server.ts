import type { DirectoryPage } from '@buildemics/contracts/directory';

export type DirectorySearchParams = Record<string, string | string[] | undefined>;
export const directoryFields = [
  { name: 'q', label: 'Search', maxLength: 180 },
  { name: 'skill', label: 'Skill', maxLength: 100 },
  { name: 'subject', label: 'Subject', maxLength: 100 },
  { name: 'grade', label: 'Grade', maxLength: 2 },
  { name: 'project', label: 'Project title', maxLength: 160 },
] as const;

export const maxDirectoryPage = 9999;

export function parseDirectorySearch(raw: DirectorySearchParams) {
  const filters = new URLSearchParams();
  for (const { name, maxLength } of directoryFields) {
    const input = raw[name];
    if (typeof input !== 'string') continue;
    const value = input.replace(/\u0000/g, '').trim();
    if (!value || (name === 'grade' && !/^(?:[1-9]|1[0-2])$/.test(value))) continue;
    filters.set(name, value.slice(0, maxLength));
  }
  const rawPage = typeof raw.page === 'string' ? raw.page.trim() : '';
  return { filters, page: /^[1-9]\d{0,3}$/.test(rawPage) ? Number(rawPage) : 1 };
}

function queryString(filters: URLSearchParams, page: number) {
  const params = new URLSearchParams(filters);
  if (page > 1) params.set('page', String(page));
  return params.size ? `?${params}` : '';
}

export function directoryHref(filters: URLSearchParams, page = 1) {
  return `/students${queryString(filters, page)}`;
}

export async function getDirectory(filters: URLSearchParams, page: number): Promise<DirectoryPage | null> {
  const origin = process.env.API_ORIGIN || 'http://127.0.0.1:4000';
  try {
    const response = await fetch(`${origin}/api/directory${queryString(filters, page)}`, {
      cache: 'no-store', signal: AbortSignal.timeout(6000),
    });
    return response.ok ? await response.json() as DirectoryPage : null;
  } catch {
    return null;
  }
}
