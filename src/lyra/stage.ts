/**
 * Scroll position to a place in the sequence of formations.
 * Each formation holds still around its own centre and changes in the middle third of the gap.
 */
export function stage(y: number, centres: number[]): number {
  if (!centres.length || y <= centres[0]!) return 0;
  for (let i = 0; i + 1 < centres.length; i++) {
    const a = centres[i]!, b = centres[i + 1]!;
    if (y < b) {
      const t = (y - a) / Math.max(1, b - a);
      return i + Math.max(0, Math.min(1, (t - 0.32) / 0.36));
    }
  }
  return centres.length - 1;
}
