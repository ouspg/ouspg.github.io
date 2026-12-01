import { defineCollection } from 'astro:content';
import { glob } from 'astro/loaders';
import { baseFrontmatter, pageFrontmatter } from './lib/frontmatter';

export const collections = {
  pages: defineCollection({
    loader: glob({ base: './src/pages', pattern: '**/*.mdx' }),
    schema: pageFrontmatter,
  }),
  sections: defineCollection({
    loader: glob({ base: './src/content', pattern: '**/*.mdx' }),
    schema: baseFrontmatter,
  }),
};
