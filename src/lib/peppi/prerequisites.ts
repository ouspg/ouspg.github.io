interface Course { code: string; title: string }
interface Rules {
  formerCodes: ReadonlyMap<string, string>;
  aliases: readonly { to: string; name: string; from: string }[];
}
type Kind = 'listed' | 'required' | 'recommended' | 'mixed';
interface Connection { from: string; kind: Kind; evidence: string[] }

function wording(text: string): Kind | 'excluded' {
  // Avoid turning "not required" into a claim that the course is mandatory.
  const positive = text.replace(/\bnot\s+(required|mandatory|recommended)\b/gi, '');
  const required = /\b(required|mandatory)\b/i.test(positive);
  const recommended = /\brecommended\b/i.test(positive);
  if (required && recommended) return 'mixed';
  if (required) return 'required';
  if (recommended) return 'recommended';
  return positive === text ? 'listed' : 'excluded';
}

function mentionedCourses(clause: string, names: Course[], codes: Set<string>, rules: Rules) {
  // Whole-title matching keeps a short course name from matching the start of a longer one.
  const name = clause.toLowerCase()
    .replace(/[.!?,]$/, '')
    .replace(/^(and|but|whereas|while)\s+/, '')
    .replace(/^(required|mandatory|recommended)( prerequisites?)?\s*:\s*/, '')
    .replace(/\s+(is|are) (required|mandatory|recommended)$/, '').trim();
  const matches = new Set(names.filter(course => course.title.toLowerCase() === name).map(course => course.code));
  if (matches.size > 1) throw new Error(`Ambiguous prerequisite "${clause}"`);

  for (const token of clause.toUpperCase().match(/\b[A-Z0-9]+\b/g) ?? []) {
    const former = rules.formerCodes.get(token);
    if (former && codes.has(former)) matches.add(former);
    else if (codes.has(token)) matches.add(token);
  }
  return matches;
}

function mergeKinds(first: Kind, next: Kind): Kind {
  if (first === 'listed') return next;
  if (next === 'listed' || first === next) return first;
  // Preserve disagreement when separate parts of the syllabus describe the same course differently.
  return 'mixed';
}

// A semicolon or sentence ends a clause. Also split "A is required, but B is recommended".
const clauseBreak = /;|(?<=[.!?])\s+|(?<=required|mandatory|recommended)(?:,\s*|\s+(?:and|but|whereas|while)\s+)/i;
const listHeading = /:$|^(?:the following courses\b.*\bprerequisites|(?:required|recommended|mandatory)(?: prerequisites| courses)?)$/i;

function* qualificationClauses(qualifications: string) {
  let heading = '';

  for (const line of qualifications.split(/\r?\n/)) {
    const text = line.trim();
    if (!text || listHeading.test(text)) {
      heading = text;
      continue;
    }
    for (const part of text.split(clauseBreak)) {
      const clause = part.trim();
      const localKind = wording(clause);
      const inheritsHeading = Boolean(heading) && localKind === 'listed';
      const kind = inheritsHeading ? wording(heading) : localKind;
      if (kind === 'excluded') continue;
      const evidence = inheritsHeading ? [heading, clause] : [clause];
      yield { clause, kind, evidence };
    }
  }
}

export function prerequisites(to: string, qualifications: string, catalogue: readonly Course[], rules: Rules) {
  const codes = new Set(catalogue.map(course => course.code));
  const names = [...catalogue, ...rules.aliases.filter(alias => alias.to === to && codes.has(alias.from))
    .map(alias => ({ code: alias.from, title: alias.name }))];
  const connections = new Map<string, Connection>();
  for (const { clause, kind, evidence } of qualificationClauses(qualifications)) {
    for (const from of mentionedCourses(clause, names, codes, rules)) {
      if (from === to) throw new Error(`Invalid course connection ${from} → ${to}`);
      const previous = connections.get(from);
      connections.set(from, {
        from, kind: mergeKinds(previous?.kind ?? 'listed', kind),
        evidence: [...new Set([...(previous?.evidence ?? []), ...evidence])],
      });
    }
  }
  return [...connections.values()];
}
