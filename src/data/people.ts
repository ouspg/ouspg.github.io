type Named = { name: string; statement?: never };
type Anonymous = { name?: never; statement?: string };

type Person = { url?: string } & (
  | (Named & { status: 'current'; title: string })
  | ((Named | Anonymous) & { status: 'alumni' | 'affiliated'; title?: never })
);

export const people: Person[] = [
  { status: 'current', name: 'Salla Kuura', title: 'Associate professor' },
  { status: 'current', name: 'Elina Vaski', title: 'Professor' },
  { status: 'current', name: 'Lauri Kide', title: 'Assistant professor' },
  { status: 'current', name: 'Eeli Virta', title: 'University teacher' },
  { status: 'current', name: 'Iida Paju', title: 'University lecturer' },
  { status: 'current', name: 'Aarni Havu', title: 'University teacher' },
  { status: 'current', name: 'Aava Lehtola', title: 'Doctoral researcher', url: 'https://example.org/@aava' },
  { status: 'current', name: 'Nea Luoto', title: 'Doctoral researcher' },
  { status: 'current', name: 'Eero Hohde', title: 'Doctoral researcher' },
  { status: 'current', name: 'Tuuli Aarni', title: 'Project researcher' },
  { status: 'current', name: 'Onni Terva', title: 'Project researcher' },
  { status: 'current', name: 'Lumi Kaita', title: 'Project researcher' },
  { status: 'current', name: 'Kajo Salmi', title: 'Research assistant' },
  { status: 'current', name: 'Aino Sumu', title: 'Research assistant' },
  { status: 'current', name: 'Valo Oksa', title: 'Research assistant' },
  { status: 'alumni', name: 'Meri Kaarre' },
  { status: 'alumni', statement: 'I helped assemble the first set of broken messages we used in the protocol testing lab.' },
  { status: 'alumni', name: 'Nella Kaski' },
  { status: 'affiliated', name: 'Otso Vanne', url: 'https://example.org/@otso' },
  { status: 'affiliated', statement: 'I keep older boards running so experiments can be repeated on the original hardware.' },
  { status: 'affiliated', name: 'Roni Puro' },
];
