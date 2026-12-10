import { z } from 'zod';
import type { Tool } from '../data/tools.ts';

export const toolMetadataSchema = z.record(z.httpUrl(), z.object({
  summary: z.string().nullish(), language: z.string().nullish(), licence: z.string().optional(),
}));
export type ToolMetadata = z.infer<typeof toolMetadataSchema>;

export function applyToolMetadata(catalog: Tool[], metadata: ToolMetadata): Tool[] {
  return catalog.map(tool => {
    const primary = metadata[tool.source];
    // A mirror can describe upstream, but its code mix and licence can differ.
    const summary = primary?.summary || (tool.githubMirror && metadata[tool.githubMirror]?.summary);
    return {
      ...tool, summary: summary || tool.summary, language: tool.languageOverride || primary?.language || tool.language,
      ...(primary?.licence && { licence: primary.licence }),
    };
  });
}
