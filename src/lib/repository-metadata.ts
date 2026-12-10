import { z } from 'zod';
import { fetchRepository } from './listings/github/repositories.ts';

const gitlabProject = z.object({
  path_with_namespace: z.string(), description: z.string().nullable(),
  license: z.object({ key: z.string(), name: z.string() }).nullish(),
});
const languageShares = z.record(z.string(), z.number().nonnegative());

function recognisedLicence(value?: string | null) {
  const id = value?.trim();
  return id && !/^(?:NOASSERTION|NONE|other|unknown)$/i.test(id) ? id : undefined;
}

export async function repositoryMetadata(source: string, request: typeof fetch, previousLanguage?: string | null) {
  const github = /^https:\/\/github\.com\/([\w.-]+)\/([\w.-]+)\/?$/.exec(source);
  if (github) {
    const repo = await fetchRepository(github[1]!, github[2]!, request);
    return { summary: repo.description?.trim(), language: repo.language?.trim(), licence: recognisedLicence(repo.license?.spdx_id) };
  }

  const gitlab = /^https:\/\/gitlab\.com\/([\w.-]+(?:\/[\w.-]+)+)\/?$/.exec(source);
  if (!gitlab) return;
  // GitLab expects the whole project path (including any subgroups) as one encoded ID.
  const path = gitlab[1]!;
  const base = `https://gitlab.com/api/v4/projects/${encodeURIComponent(path)}`;
  async function get(suffix: string) {
    const response = await request(base + suffix, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(30000) });
    if (!response.ok) throw new Error(`GitLab project ${path}: HTTP ${response.status}`);
    return response.json();
  }
  const project = gitlabProject.parse(await get('?license=true'));
  if (project.path_with_namespace.toLowerCase() !== path.toLowerCase()) throw new Error(`GitLab project moved: ${path}`);

  let language = previousLanguage ?? undefined;
  try {
    const shares = languageShares.parse(await get('/languages'));
    language = Object.entries(shares).filter(([, share]) => share > 0).sort((a, b) => b[1] - a[1])[0]?.[0];
  } catch (error) {
    console.warn(`Could not load languages for ${path}:`, error instanceof Error ? error.message : error);
  }
  return {
    summary: project.description?.trim(), language,
    licence: recognisedLicence(project.license?.key) ? project.license?.name.trim() : undefined,
  };
}
