export type MessageRecurrence = 'once' | 'daily' | 'weekly' | 'monthly';

const DAY_MS = 24 * 60 * 60 * 1_000;

function monthlyCandidate(reference: Date, monthOffset: number, anchorDay: number) {
  const targetMonth = reference.getUTCMonth() + monthOffset;
  const targetYear = reference.getUTCFullYear() + Math.floor(targetMonth / 12);
  const normalizedMonth = ((targetMonth % 12) + 12) % 12;
  const lastDay = new Date(Date.UTC(targetYear, normalizedMonth + 1, 0)).getUTCDate();
  return new Date(Date.UTC(
    targetYear,
    normalizedMonth,
    Math.min(anchorDay, lastDay),
    reference.getUTCHours(),
    reference.getUTCMinutes(),
    reference.getUTCSeconds(),
    reference.getUTCMilliseconds(),
  ));
}

export function nextRecurringOccurrence(
  current: Date,
  recurrence: MessageRecurrence,
  anchor: Date = current,
  after: Date = new Date(),
) {
  if (recurrence === 'once') return null;
  if (recurrence === 'daily' || recurrence === 'weekly') {
    const interval = recurrence === 'daily' ? DAY_MS : DAY_MS * 7;
    const increments = Math.max(1, Math.floor((after.getTime() - current.getTime()) / interval) + 1);
    return new Date(current.getTime() + increments * interval);
  }

  const monthDistance = (after.getUTCFullYear() - current.getUTCFullYear()) * 12
    + after.getUTCMonth() - current.getUTCMonth();
  let monthOffset = Math.max(1, monthDistance);
  let candidate = monthlyCandidate(current, monthOffset, anchor.getUTCDate());
  while (candidate.getTime() <= after.getTime()) {
    monthOffset += 1;
    candidate = monthlyCandidate(current, monthOffset, anchor.getUTCDate());
  }
  return candidate;
}
