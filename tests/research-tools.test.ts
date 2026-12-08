import { expect, test } from 'vite-plus/test';
import { tools } from '../src/data/tools';
import { loadResearchTools } from '../src/lib/research-tools';

test('GitLab subgroup projects use the canonical description without querying a mirror', async () => {
  const tool = { ...tools[0]!, source: 'https://gitlab.com/team/sub/project/', githubMirror: 'https://github.com/team/project' };
  const requested: string[] = [];
  const result = await loadResearchTools([tool], async url => {
    requested.push(String(url));
    return Response.json({ path_with_namespace: 'team/sub/project', description: 'Upstream description' });
  });
  expect(requested).toEqual(['https://gitlab.com/api/v4/projects/team%2Fsub%2Fproject']);
  expect(result).toEqual([{ ...tool, summary: 'Upstream description' }]);
});

test('tool cards prefer repository descriptions and fall back independently', async () => {
  const catalog = tools.filter(tool => ['radamsa', 'cincan', 'nodefuzz', 'swissfuzz', 'blab'].includes(tool.id));
  const descriptions: Record<string, string | null> = { 'ouspg/radamsa': ' Mirror description ', 'attekett/NodeFuzz': null, 'ouspg/swissfuzz': '  ' };
  const requested: string[] = [];
  const enriched = await loadResearchTools(catalog, async url => {
    requested.push(String(url));
    if (String(url) === 'https://gitlab.com/api/v4/projects/akihe%2Fradamsa') return new Response(null, { status: 429 });
    if (String(url) === 'https://gitlab.com/api/v4/projects/akihe%2Fblab') {
      return Response.json({ path_with_namespace: 'akihe/blab', description: ' GitLab description ' });
    }
    const [org, name] = new URL(String(url)).pathname.split('/').slice(2);
    const key = `${org}/${name}`;
    if (!(key in descriptions)) return new Response(null, { status: 403 });
    return Response.json({ name, owner: { login: org }, html_url: `https://github.com/${key}`, topics: [], description: descriptions[key] });
  });
  expect(requested.sort()).toEqual([
    ...[...Object.keys(descriptions), 'cincanproject/tools'].map(key => `https://api.github.com/repos/${key}`),
    'https://gitlab.com/api/v4/projects/akihe%2Fradamsa', 'https://gitlab.com/api/v4/projects/akihe%2Fblab',
  ].sort());
  const summaries: Record<string, string> = { radamsa: 'Mirror description', blab: 'GitLab description' };
  expect(enriched).toEqual(catalog.map(tool => ({ ...tool, summary: summaries[tool.id] ?? tool.summary })));
});
