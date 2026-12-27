import { useEffect, useState } from 'react';
import type { UpcomingFixture } from '../../shared/types';
import { api } from './api';
import { FixtureRow } from './Cards';
import { formatFullDate, localDayKey } from './utils';

interface SchedulePageProps {
  alertMatchIds: string[];
  onToggleReminder: (fixture: UpcomingFixture) => void;
}

export function SchedulePage({ alertMatchIds, onToggleReminder }: SchedulePageProps) {
  const [upcoming, setUpcoming] = useState<UpcomingFixture[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api.upcoming()
      .then((res) => {
        if (cancelled) return;
        setUpcoming(res.upcoming);
        setError(null);
      })
      .catch(() => {
        if (!cancelled) setError('Could not load the schedule right now.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  const groups: Array<{ key: string; day: string; items: UpcomingFixture[] }> = [];
  for (const fixture of upcoming) {
    const key = localDayKey(fixture.startsAt);
    const last = groups[groups.length - 1];
    if (last && last.key === key) last.items.push(fixture);
    else groups.push({ key, day: formatFullDate(fixture.startsAt), items: [fixture] });
  }

  return (
    <div className="page">
      <header className="page-head">
        <span className="eyebrow">Schedule</span>
        <h1 className="page-title">Upcoming schedule</h1>
        <p className="page-copy">All upcoming fixtures, grouped by date, with start times and venues.</p>
      </header>

      {loading ? (
        <div className="page-loading">
          <div className="skeleton skeleton-panel" />
          <div className="skeleton skeleton-panel" />
        </div>
      ) : error ? (
        <div className="panel empty-state">
          <p className="empty-title">Schedule unavailable</p>
          <p className="empty-copy">{error}</p>
        </div>
      ) : groups.length === 0 ? (
        <div className="panel empty-state">
          <p className="empty-title">No upcoming fixtures</p>
          <p className="empty-copy">New fixtures will appear here with their dates and start times.</p>
        </div>
      ) : (
        <div className="schedule-groups">
          {groups.map((group) => (
            <section className="schedule-day" key={group.key} aria-label={group.day}>
              <h2 className="schedule-day-title">{group.day}</h2>
              <ul className="fixture-list">
                {group.items.map((fixture) => (
                  <FixtureRow
                    key={fixture.id}
                    fixture={fixture}
                    showDate={false}
                    showPreview
                    reminderOn={alertMatchIds.includes(fixture.id)}
                    onToggleReminder={onToggleReminder}
                  />
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
