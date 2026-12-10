import type { Tool } from '../data/tools.ts';
import { repositoryMetadata } from './repository-metadata.ts';
import type { ToolMetadata } from './tool-metadata.ts';

export async function loadToolMetadata(catalog: Tool[], previous: ToolMetadata, request: typeof fetch = fetch) {
  const metadata: ToolMetadata = {};
  async function lookup(url: string) {
    let entry = previous[url];
    try {
      entry = await repositoryMetadata(url, request, entry?.language);
    } catch (error) {
      console.warn(`Keeping saved metadata for ${url}:`, error instanceof Error ? error.message : error);
    }
    if (entry) metadata[url] = entry;
    return entry;
  }
  await Promise.all(catalog.map(async tool => {
    const primary = await lookup(tool.source);
    if (!primary?.summary && tool.githubMirror) await lookup(tool.githubMirror);
  }));
  return metadata;
}
