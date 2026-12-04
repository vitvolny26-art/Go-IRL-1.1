export function uniqueEventsById<T extends { id: string }>(candidates: readonly T[], displayedIds = new Set<string>(), limit = Infinity): T[] {
  const result: T[] = [];
  for (const activity of candidates) {
    if (result.length >= limit) break;
    if (displayedIds.has(activity.id)) continue;
    displayedIds.add(activity.id);
    result.push(activity);
  }
  return result;
}
