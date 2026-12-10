import { satteri } from '@astrojs/markdown-satteri';
import mdx from '@astrojs/mdx';
import { defineConfig } from 'astro/config';


export default defineConfig({
  site: 'https://ouspg.org',
  integrations: [mdx({ processor: satteri() })],
  vite: {
    clearScreen: false,
    server: {
      allowedHosts: ['mac.tailf7cf2f.ts.net'],
    },
  },
});
