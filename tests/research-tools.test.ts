import { expect, test } from 'vite-plus/test';
import { tools } from '../src/data/tools';
import { loadResearchTools } from '../src/lib/research-tools';

test('GitLab subgroup projects use the canonical description without querying a mirror', async () => {
  const tool = { ...tools[0]!, source: 'https://gitlab.com/team/sub/project/', githubMirror: 'https://github.com/team/project' };
  const requested: string[] = [];
  const result = await loadResearchTools([tool], async url => {
    requested.push(String(url));
    if (String(url).endsWith('/languages')) return Response.json({ Shell: 2, Rust: 98 });
    return Response.json({ path_with_namespace: 'team/sub/project', description: 'Upstream description', license: { key: 'apache-2.0', name: 'Apache License 2.0' } });
  });
  expect(requested).toEqual(['https://gitlab.com/api/v4/projects/team%2Fsub%2Fproject?license=true', 'https://gitlab.com/api/v4/projects/team%2Fsub%2Fproject/languages']);
  expect(result).toEqual([{ ...tool, summary: 'Upstream description', language: 'Rust', licence: 'Apache License 2.0' }]);
});

test('GitHub metadata uses one request per card and missing fields fall back independently', async () => {
  const base = { ...tools.find(tool => tool.id === 'blab')!, source: 'https://github.com/team/tool' };
  const requested: string[] = [];
  const rows = await loadResearchTools([base, { ...base, languageOverride: 'Scheme' }], async url => {
    requested.push(String(url));
    return Response.json({ name: 'tool', owner: { login: 'team' }, html_url: base.source, description: null, topics: [],
      language: 'Python', license: { spdx_id: requested.length === 1 ? 'Apache-2.0' : 'NOASSERTION' } });
  });
  expect(requested).toEqual(Array(2).fill('https://api.github.com/repos/team/tool'));
  expect(rows[0]).toEqual({ ...base, language: 'Python', licence: 'Apache-2.0' });
  expect(rows[1]).toEqual({ ...base, languageOverride: 'Scheme' });
});

test('tool cards prefer repository descriptions and fall back independently', async () => {
  const catalog = tools.filter(tool => ['radamsa', 'cincan', 'nodefuzz', 'swissfuzz', 'blab'].includes(tool.id));
  const descriptions: Record<string, string | null> = { 'ouspg/radamsa': ' Mirror description ', 'attekett/NodeFuzz': null, 'ouspg/swissfuzz': '  ' };
  const requested: string[] = [];
  const enriched = await loadResearchTools(catalog, async url => {
    requested.push(String(url));
    if (String(url).endsWith('/languages')) return new Response(null, { status: 503 });
    if (String(url) === 'https://gitlab.com/api/v4/projects/akihe%2Fradamsa?license=true') return new Response(null, { status: 429 });
    if (String(url) === 'https://gitlab.com/api/v4/projects/akihe%2Fblab?license=true') {
      return Response.json({ path_with_namespace: 'akihe/blab', description: ' GitLab description ' });
    }
    const [org, name] = new URL(String(url)).pathname.split('/').slice(2);
    const key = `${org}/${name}`;
    if (!(key in descriptions)) return new Response(null, { status: 403 });
    return Response.json({ name, owner: { login: org }, html_url: `https://github.com/${key}`, topics: [], description: descriptions[key], ...(key === 'ouspg/radamsa' && { language: 'C', license: { spdx_id: 'BSD-3-Clause' } }) });
  });
  expect(requested.sort()).toEqual([
    ...[...Object.keys(descriptions), 'cincanproject/tools'].map(key => `https://api.github.com/repos/${key}`),
    'https://gitlab.com/api/v4/projects/akihe%2Fradamsa?license=true', 'https://gitlab.com/api/v4/projects/akihe%2Fblab?license=true',
    'https://gitlab.com/api/v4/projects/akihe%2Fblab/languages',
  ].sort());
  const summaries: Record<string, string> = { radamsa: 'Mirror description', blab: 'GitLab description' };
  expect(enriched).toEqual(catalog.map(tool => ({ ...tool, summary: summaries[tool.id] ?? tool.summary })));
});
