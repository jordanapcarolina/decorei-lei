const reviewDayFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

function reviewDayKey(value: number): number {
  const parts = reviewDayFormatter.formatToParts(new Date(value));
  const get = (type: string) =>
    Number(parts.find(part => part.type === type)?.value ?? 0);

  return get('year') * 10000 + get('month') * 100 + get('day');
}

export function isReviewDue(value: unknown, now = Date.now()): boolean {
  const timestamp = Number(value);

  return Number.isFinite(timestamp) &&
    timestamp > 0 &&
    !Number.isNaN(new Date(timestamp).getTime()) &&
    reviewDayKey(timestamp) <= reviewDayKey(now);
}