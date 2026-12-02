import type { z } from 'zod';

export async function peppiGet<T>(path: string, period: string, schema: z.ZodType<T>): Promise<T> {
  const url = new URL(path, 'https://opasbe.peppi.oulu.fi/api/');
  url.searchParams.set('period', period);
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(20_000) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    return schema.parse(await response.json());
  } catch (cause) {
    throw new Error(`Peppi ${path} (${period}): ${cause instanceof Error ? cause.message : String(cause)}`, { cause });
  }
}
