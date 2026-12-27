/**
 * Push subscriptions store followed match ids as a JSON array string.
 * An empty or broken value means the fan follows no match, so no alert is sent.
 */
export function parseFollowedMatches(raw: string | null | undefined): string[] {
  if (!raw) return [];
  try {
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((id): id is string => typeof id === 'string') : [];
  } catch {
    return [];
  }
}

export function followsMatch(raw: string | null | undefined, matchId: string): boolean {
  return parseFollowedMatches(raw).includes(matchId);
}
