// Research themes in page order, and the open-source tools the group has built.
// A tool's `since` is the year its repository began, or for Radamsa and Blab their first public commit.

export const themes = {
  fuzzing: 'Fuzz testing',
  ai: 'AI vulnerability research',
  quantum: 'Quantum computing',
  systems: 'Systems and network security',
} as const;

export type Theme = keyof typeof themes;

export interface Tool {
  id: string;
  name: string;
  theme: Theme;
  since: number;
  summary: string;
  /** What the tool reads and what it gives back, a few words each. */
  input: string;
  output: string;
  language: string;
  licence?: string;
  source: string;
  links?: { label: string; href: string }[];
  /** A real command and its output, shown on a featured tool. */
  example?: { command: string; output: string };
  featured?: boolean;
}

export const tools: Tool[] = [
  {
    id: 'radamsa',
    name: 'Radamsa',
    theme: 'fuzzing',
    since: 2011,
    summary: 'A general-purpose fuzzer that needs no knowledge of the program or its data format. It reads valid samples and writes interestingly different variants of them. Radamsa grew out of the PROTOS Genome Project.',
    input: 'valid sample data',
    output: 'malformed variants',
    language: 'Scheme',
    licence: 'MIT',
    source: 'https://gitlab.com/akihe/radamsa',
    example: { command: 'echo "Fuzztron 2000" | radamsa --seed 4', output: 'Fuzztron 4294967296' },
    featured: true,
  },
  {
    id: 'blab',
    name: 'Blab',
    theme: 'fuzzing',
    since: 2014,
    summary: 'Produces data from context-free grammars, for tests that need input with a valid structure. A reverse grep with a more descriptive language.',
    input: 'grammar',
    output: 'data that matches it',
    language: 'Scheme',
    licence: 'MIT',
    source: 'https://gitlab.com/akihe/blab',
  },
  {
    id: 'libfuzzerfication',
    name: 'libFuzzerfication',
    theme: 'fuzzing',
    since: 2016,
    summary: 'Containers and fuzzing stubs that make it easy to run libFuzzer, a coverage-guided fuzzer, against popular libraries.',
    input: 'library and stub',
    output: 'crashes and a shared corpus',
    language: 'Shell',
    licence: 'MIT',
    source: 'https://github.com/ouspg/libfuzzerfication',
  },
  {
    id: 'cloudfuzzer',
    name: 'Cloudfuzzer',
    theme: 'fuzzing',
    since: 2016,
    summary: 'Runs automated fuzz testing on a cluster of cloud machines from a single Docker image.',
    input: 'fuzzing job',
    output: 'results from many machines',
    language: 'Shell',
    licence: 'Apache-2.0',
    source: 'https://github.com/ouspg/cloudfuzzer',
  },
  {
    id: 'avise',
    name: 'AVISE',
    theme: 'ai',
    since: 2025,
    summary: 'A framework for finding vulnerabilities in AI systems and evaluating their security with repeatable security evaluation tests.',
    input: 'AI model',
    output: 'security evaluation',
    language: 'Python',
    licence: 'MIT',
    source: 'https://github.com/ouspg/AVISE',
    links: [
      { label: 'Paper', href: 'https://arxiv.org/abs/2604.20833' },
      { label: 'Documentation', href: 'https://avise.readthedocs.io' },
    ],
  },
  {
    id: 'trytls',
    name: 'TryTLS',
    theme: 'systems',
    since: 2016,
    summary: 'Tests whether TLS libraries check server certificates properly, with ready-made tests for many languages.',
    input: 'TLS library',
    output: 'verdict per certificate test',
    language: 'Shell',
    licence: 'MIT',
    source: 'https://github.com/ouspg/trytls',
  },
  {
    id: 'urlhandlers',
    name: 'URL handlers',
    theme: 'systems',
    since: 2016,
    summary: 'Lists the URL handlers that applications register on a device, which add to what a web page can do to it.',
    input: 'installed applications',
    output: 'registered URL handlers',
    language: 'JavaScript',
    licence: 'MIT',
    source: 'https://github.com/ouspg/urlhandlers',
  },
  {
    id: 'tcsfw',
    name: 'Tcsfw',
    theme: 'systems',
    since: 2023,
    summary: 'Automates IoT security assessment by turning the output of common security tools into verdicts on security claims. Continued as Toolsaf.',
    input: 'security tool output',
    output: 'verdicts on claims',
    language: 'Python',
    licence: 'MIT',
    source: 'https://github.com/ouspg/tcsfw',
    links: [{ label: 'Toolsaf', href: 'https://github.com/testofthings/toolsaf' }],
  },
  {
    id: 'flowlint',
    name: 'flowlint',
    theme: 'systems',
    since: 2026,
    summary: 'Audits network intrusion detection datasets from the flow feature table alone: which extractor wrote it, and which faults affected it.',
    input: 'flow dataset',
    output: 'faults, row by row',
    language: 'Python',
    licence: 'Apache-2.0',
    source: 'https://github.com/ouspg/flowlint',
    links: [{ label: 'Reproduction', href: 'https://github.com/ouspg/flowlint-repro' }],
  },
  {
    id: 'firru',
    name: 'firru',
    theme: 'systems',
    since: 2026,
    summary: 'Derives host firewall policy from what the hosts actually run, then keeps checking the policy against their traffic.',
    input: 'listening sockets and flows',
    output: 'reviewable firewall policy',
    language: 'Python',
    licence: 'Apache-2.0',
    source: 'https://github.com/ouspg/firru',
  },
  {
    id: 'flowmeter',
    name: 'Flow::Meter',
    theme: 'systems',
    since: 2026,
    summary: 'Computes CICFlowMeter-style statistics for each connection as a native Zeek plugin.',
    input: 'traffic in Zeek',
    output: 'per-connection flow statistics',
    language: 'C++',
    licence: 'BSD-3-Clause',
    source: 'https://github.com/ouspg/zeek-flowmeter-native',
  },
];

/** Lowercase words joined by hyphens, for anchors. */
export const slug = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
