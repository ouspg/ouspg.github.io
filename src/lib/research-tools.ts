import { tools, type Tool } from '../data/tools.ts';
import { repositoryMetadata } from './repository-metadata.ts';

export function loadResearchTools(catalog: Tool[], request: typeof fetch = fetch) {
  return Promise.all(catalog.map(async tool => {
    async function lookup(url: string) {
      try {
        return await repositoryMetadata(url, request);
      } catch (error) {
        console.warn(`Could not load metadata for ${tool.name} (${url}):`, error instanceof Error ? error.message : error);
        return undefined;
      }
    }
    const primary = await lookup(tool.source);
    // A mirror can supply a description, but its code mix and licence may differ from upstream.
    const summary = primary?.summary || (tool.githubMirror && (await lookup(tool.githubMirror))?.summary);
    return {
      ...tool, summary: summary || tool.summary, language: tool.languageOverride || primary?.language || tool.language,
      ...(primary?.licence && { licence: primary.licence }),
    };
  }));
}

// Reuse the snapshot across page renders in the same build or dev session.
let snapshot: ReturnType<typeof loadResearchTools> | undefined;
export const getResearchTools = () => snapshot ??= loadResearchTools(tools);
