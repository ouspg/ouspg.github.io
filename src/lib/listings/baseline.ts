import { z } from 'zod';
import type { loadListings } from './index.ts';

export function listingIds(data: Awaited<ReturnType<typeof loadListings>>) {
  const ids = (rows: { id: string }[]) => rows.map(row => row.id);
  return {
    publications: ids(data.publications), theses: ids(data.theses),
    supervisedTheses: ids(data.theses.filter(work => work.supervisors?.length)),
    repositories: ids(data.repositories.selected),
    ...Object.fromEntries(Object.entries(data.repositories.byTopic).map(([topic, rows]) => ['topic:' + topic, ids(rows)])),
  };
}

const manifest = z.record(z.string(), z.array(z.string().min(1)));
interface Shift {
  listing: string;
  from: number;
  to: number;
  ids: string[];
}

function compareBaseline(previous: unknown, current: Record<string, string[]>, mode: 'strict' | 'additions' | 'reorder') {
  const shifts: Shift[] = [];
  const baseline = manifest.parse(previous);
  for (const key of new Set([...Object.keys(baseline), ...Object.keys(current)])) {
    const old = baseline[key] ?? [];
    const next = current[key];
    if (!next) throw new Error(`Listing removed: ${key}`);
    const positions = new Map(next.map((id, index) => [id, index]));
    if (positions.size !== next.length || new Set(old).size !== old.length) throw new Error(`Duplicate IDs in ${key}`);
    let last = -1;
    for (const [index, id] of old.entries()) {
      const position = positions.get(id);
      if (position === undefined) throw new Error(`${key}: missing ${id}`);
      if (mode !== 'reorder' && position <= last) {
        throw new Error(`${key}: order changed at ${id}. For a reorder only, run vp run listings:update --review.`);
      }
      if (mode === 'reorder' && position !== index) {
        // Group neighbours that shifted together rather than listing every displaced row.
        const block = shifts.at(-1);
        if (block?.listing === key && block.from + block.ids.length === index + 1 && block.to + block.ids.length === position + 1) {
          block.ids.push(id);
        } else {
          shifts.push({ listing: key, from: index + 1, to: position + 1, ids: [id] });
        }
      }
      last = position;
    }
    if (mode !== 'additions' && (old.length !== next.length || !(key in baseline))) {
      throw new Error(`New entries in ${key}. Run vp run listings:update and review the baseline diff.`);
    }
  }
  return shifts;
}

export function checkBaseline(previous: unknown, current: Record<string, string[]>, acceptAdditions = false) {
  compareBaseline(previous, current, acceptAdditions ? 'additions' : 'strict');
}

export function reviewReorder(previous: unknown, current: Record<string, string[]>) {
  return compareBaseline(previous, current, 'reorder');
}
