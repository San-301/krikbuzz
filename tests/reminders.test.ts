import { describe, expect, it } from 'vitest';
import { UPCOMING_FIXTURES } from '../src/server/demo';
import { buildReminderPayload } from '../src/server/push';
import { dueFixtureReminders, REMINDER_LEAD_MINUTES } from '../src/server/reminders';
import type { UpcomingFixture } from '../src/shared/types';

const NOW = Date.parse('2026-12-26T12:00:00.000Z');
const base = UPCOMING_FIXTURES[0];

function fixtureAt(id: string, offsetMinutes: number): UpcomingFixture {
  return { ...base, id, startsAt: new Date(NOW + offsetMinutes * 60_000).toISOString() };
}

describe('upcoming match reminders', () => {
  it('selects only future fixtures inside the 30 minute reminder window', () => {
    expect(REMINDER_LEAD_MINUTES).toBe(30);
    const fixtures = [
      fixtureAt('in-10', 10),
      fixtureAt('in-30', 30),
      fixtureAt('in-31', 31),
      fixtureAt('started', -1),
      fixtureAt('now', 0),
      { ...base, id: 'bad-date', startsAt: 'not-a-date' },
    ];
    const due = dueFixtureReminders(fixtures, NOW);
    expect(due.map((fixture) => fixture.id)).toEqual(['in-10', 'in-30']);

    // A custom lead window works for other reminder settings.
    expect(dueFixtureReminders(fixtures, NOW, 45).map((fixture) => fixture.id)).toEqual(['in-10', 'in-30', 'in-31']);
  });

  it('builds a reminder notification from the stored fixture facts only', () => {
    const payload = buildReminderPayload(base);
    expect(payload.type).toBe('reminder');
    expect(payload.title).toBe('Starting soon: India vs England');
    expect(payload.tag).toBe('krikbuzz-reminder-up-ind-eng');
    expect(payload.url).toBe('/scores/upcoming');
    expect(payload.body).toContain(base.seriesName);
    expect(payload.body).toContain(base.stage);
    expect(payload.body).toContain(base.venue);
  });
});
