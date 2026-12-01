import { z } from 'astro/zod';

export const baseFrontmatter = z.strictObject({
  title: z.string().min(1),
});

export const pageFrontmatter = baseFrontmatter.extend({
  layout: z.string().min(1),
  description: z.string().min(1),
  headingSuffix: z.string().min(1).optional(),
});
