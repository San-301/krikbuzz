import type { GlobalLeaderboardEntry, LeaderboardPickRow } from '../../shared/types';

/** Builds the cross-match leaderboard from every stored prediction row. */
export function computeGlobalLeaderboard(rows: LeaderboardPickRow[]): GlobalLeaderboardEntry[] {
  interface Agg {
    userId: string;
    name: string;
    score: number;
    correct: number;
    adjacent: number;
    scored: number;
    pending: number;
    matches: Set<string>;
    picks: Array<{ points: number; scoredAt: string; id: number }>;
  }
  const map = new Map<string, Agg>();
  for (const row of rows) {
    let entry = map.get(row.user_id);
    if (!entry) {
      entry = {
        userId: row.user_id,
        name: row.name,
        score: 0,
        correct: 0,
        adjacent: 0,
        scored: 0,
        pending: 0,
        matches: new Set<string>(),
        picks: [],
      };
      map.set(row.user_id, entry);
    }
    entry.matches.add(row.match_id);
    if (row.scored_at) {
      entry.score += row.points;
      if (row.points === 10) entry.correct += 1;
      if (row.points === 3) entry.adjacent += 1;
      entry.scored += 1;
      entry.picks.push({ points: row.points, scoredAt: row.scored_at, id: row.id });
    } else {
      entry.pending += 1;
    }
  }

  const entries = [...map.values()].map((entry) => {
    // Current streak: consecutive exact picks ending at the latest scored pick.
    entry.picks.sort((a, b) => a.scoredAt.localeCompare(b.scoredAt) || a.id - b.id);
    let streak = 0;
    for (const pick of entry.picks) {
      streak = pick.points === 10 ? streak + 1 : 0;
    }
    return {
      rank: 0,
      userId: entry.userId,
      name: entry.name,
      score: entry.score,
      correct: entry.correct,
      adjacent: entry.adjacent,
      scored: entry.scored,
      pending: entry.pending,
      streak,
      matches: entry.matches.size,
    };
  });

  entries.sort((a, b) => (
    b.score - a.score
    || b.correct - a.correct
    || b.scored - a.scored
    || a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
  ));
  return entries.map((entry, index) => ({ ...entry, rank: index + 1 }));
}
