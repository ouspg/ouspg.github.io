import { z } from 'zod';
import reviews from './news-review.json' with { type: 'json' };

export const articleSchema = z.strictObject({
  title: z.string().trim().min(1),
  href: z.url({ protocol: /^https$/, hostname: /^www\.oulu\.fi$/ }),
  published: z.iso.date(),
});
export type NewsArticle = z.infer<typeof articleSchema>;

const reviewSchema = z.strictObject({
  decision: z.enum(['study', 'research', 'excluded']),
  ...articleSchema.shape,
  reason: z.string().trim().min(1).optional(),
});
export type NewsReview = z.infer<typeof reviewSchema>;

export function parseNewsReviews(value: unknown): NewsReview[] {
  const rows = z.array(reviewSchema).parse(value);
  if (new Set(rows.map(row => row.href)).size !== rows.length) {
    throw new Error('Duplicate article URL in news-review.json');
  }
  return rows;
}

export const newsReviews = parseNewsReviews(reviews);

export function newsFor(section: 'study' | 'research', rows = newsReviews): NewsArticle[] {
  return rows.filter(row => row.decision === section);
}
