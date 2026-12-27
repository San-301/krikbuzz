import type { UpcomingFixture } from '../../shared/types';

/** Fans get one reminder this many minutes before an upcoming fixture starts. */
export const REMINDER_LEAD_MINUTES = 30;

/** Fixtures that start within the reminder window and have not started yet. */
export function dueFixtureReminders(
  fixtures: UpcomingFixture[],
  now: number,
  leadMinutes: number = REMINDER_LEAD_MINUTES,
): UpcomingFixture[] {
  const leadMs = leadMinutes * 60_000;
  return fixtures.filter((fixture) => {
    const startsAt = Date.parse(fixture.startsAt);
    if (!Number.isFinite(startsAt)) return false;
    const diff = startsAt - now;
    return diff > 0 && diff <= leadMs;
  });
}
