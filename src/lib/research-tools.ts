import { tools, type Tool } from '../data/tools.ts';
import { repositoryDescription } from './repository-description.ts';

export function loadResearchTools(catalog: Tool[], request: typeof fetch = fetch) {
  return Promise.all(catalog.map(async tool => {
    for (const url of [tool.source, tool.githubMirror]) {
      if (!url) continue;
      try {
        const summary = (await repositoryDescription(url, request))?.trim();
        if (summary) return { ...tool, summary };
      } catch (error) {
        console.warn(`Could not load description for ${tool.name} (${url}):`, error instanceof Error ? error.message : error);
      }
    }
    return tool;
  }));
}

// Reuse the snapshot across page renders in the same build or dev session.
let snapshot: ReturnType<typeof loadResearchTools> | undefined;
export const getResearchTools = () => snapshot ??= loadResearchTools(tools);
