import { satteri } from '@astrojs/markdown-satteri';
import mdx from '@astrojs/mdx';
import { defineConfig } from 'astro/config';
import { checkNewsReview, discoverNews } from './src/lib/news/discover';

export default defineConfig({
  integrations: [
    mdx({ processor: satteri() }),
    {
      name: 'review-university-news',
      hooks: { 'astro:build:start': async () => checkNewsReview(await discoverNews()) },
    },
  ],
  vite: {
    clearScreen: false,
    server: {
      allowedHosts: ['mac.tailf7cf2f.ts.net'],
    },
  },
});
