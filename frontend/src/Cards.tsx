import { useEffect, useState } from 'react';
import type { MatchSnapshot, ResultRecord, UpcomingFixture, UpcomingPreview } from '../../shared/types';
import { api } from './api';
import { BellIcon } from './icons';
import { handleNavClick } from './router';
import { SquadsBoard } from './MatchSquads';
import { countdownText, formatFullDate, formatTimeOfDay } from './utils';

interface LiveMatchCardProps {
  match: MatchSnapshot;
  favourite?: boolean;
}

/** Live match row on the Live Scores and Series pages. It opens the match centre. */
export function LiveMatchCard({ match, favourite = false }: LiveMatchCardProps) {
  const status = match.phase === 'finished'
    ? 'Finished'
    : match.innings === 2 ? '2nd innings' : '1st innings';
  const note = match.phase === 'finished' && match.result
    ? match.result.text
    : match.score.equation || `${match.battingTeam} batting · ${match.bowlingTeam} bowling`;

  return (
    <a
      className="live-match-card"
      href={`/match/${encodeURIComponent(match.id)}`}
      onClick={(event) => handleNavClick(event, `/match/${encodeURIComponent(match.id)}`)}
    >
      <div className="live-match-top">
        <span className="eyebrow">{match.format}</span>
        <span className={`live-pill ${match.phase === 'finished' ? 'is-finished' : ''}`}>
          <span className="live-pill-dot" aria-hidden="true" />
          {status}
        </span>
      </div>
      <div className="live-match-body">
        <div className="live-match-names">
          <h2 className="live-match-title">
            {match.homeTeam} <span>vs</span> {match.awayTeam}
            {favourite && (
              <span className="match-tile-fav" aria-label="Your favourite" title="Your favourite">★</span>
            )}
          </h2>
          <p className="live-match-venue">{match.venue}</p>
        </div>
        <div className="live-match-score">
          <div className="live-score-main">{match.battingTeam} {match.runs}/{match.wickets}</div>
          <div className="live-score-sub">{match.overs} ov · RR {match.runRate.toFixed(2)}</div>
        </div>
      </div>
      <div className="live-match-foot">
        <span>{note}</span>
        <span className="live-match-open">Match centre →</span>
      </div>
    </a>
  );
}

interface ResultCardProps {
  record: ResultRecord;
  /** False when the page already shows the series name. */
  showSeries?: boolean;
}

/** One finished match cycle. Results are kept in storage and listed here. */
export function ResultCard({ record, showSeries = true }: ResultCardProps) {
  const resultPath = `/result/${encodeURIComponent(record.matchId)}/${record.cycle}`;
  return (
    <article className="result-card">
      <div className="result-when">
        <span className="fixture-date">{formatFullDate(record.endedAt)}</span>
        <span className="fixture-time">{formatTimeOfDay(record.endedAt)}</span>
      </div>
      <div className="result-info">
        <div className="result-meta">
          <span className="status-chip">Result</span>
          {showSeries && <span>{record.seriesName}</span>}
          <span>Cycle {record.cycle}</span>
        </div>
        <h2 className="result-teams">{record.homeTeam} <span>vs</span> {record.awayTeam}</h2>
        <p className="result-text">{record.result.text}</p>
        <p className="result-venue">{record.venue}</p>
        {record.playerOfTheMatch && (
          <p className="pom-line">
            <span className="pom-label">Player of the Match</span>
            <strong>{record.playerOfTheMatch.name}</strong>
            <span className="pom-team">{record.playerOfTheMatch.team}</span>
            <span className="pom-summary">· {record.playerOfTheMatch.summary}</span>
          </p>
        )}
        {record.squads && (
          <details className="squads-details">
            <summary>Playing XI</summary>
            <SquadsBoard squads={record.squads} />
          </details>
        )}
        <a
          className="result-open"
          href={resultPath}
          onClick={(event) => handleNavClick(event, resultPath)}
        >
          Result &amp; scorecard →
        </a>
      </div>
    </article>
  );
}

interface FixtureRowProps {
  fixture: UpcomingFixture;
  /** False when the day heading above already shows the date. */
  showDate?: boolean;
  /** Fetches the grounded preview built from stored facts. */
  showPreview?: boolean;
  /** True when this browser has a reminder for the fixture. */
  reminderOn?: boolean;
  /** When set, the row shows a Remind me button. */
  onToggleReminder?: (fixture: UpcomingFixture) => void;
}

/** One upcoming fixture with its real date, start time, countdown, reminder and optional preview. */
export function FixtureRow({ fixture, showDate = true, showPreview = false, reminderOn = false, onToggleReminder }: FixtureRowProps) {
  const [now, setNow] = useState(() => Date.now());
  const [preview, setPreview] = useState<UpcomingPreview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!showPreview) return;
    let cancelled = false;
    api.upcomingPreview(fixture.id)
      .then((res) => {
        if (cancelled) return;
        setPreview(res);
        setPreviewError(null);
      })
      .catch(() => {
        if (!cancelled) setPreviewError('Preview is not available right now.');
      });
    return () => {
      cancelled = true;
    };
  }, [fixture.id, showPreview]);

  return (
    <li className="fixture-row">
      <div className="fixture-when">
        {showDate && <span className="fixture-date">{formatFullDate(fixture.startsAt)}</span>}
        <span className="fixture-time">{formatTimeOfDay(fixture.startsAt)}</span>
        <span className="fixture-countdown">{countdownText(fixture.startsAt, now)}</span>
        {onToggleReminder && (
          <button
            type="button"
            className={`fixture-reminder ${reminderOn ? 'is-on' : ''}`}
            aria-pressed={reminderOn}
            title={reminderOn ? 'Turn off this match reminder' : 'Send me a reminder 30 minutes before the start'}
            onClick={() => onToggleReminder(fixture)}
          >
            <BellIcon width={14} height={14} />
            {reminderOn ? 'Reminder on' : 'Remind me'}
          </button>
        )}
      </div>
      <div className="fixture-info">
        <span className="eyebrow">{fixture.seriesName} · {fixture.stage}</span>
        <h3 className="fixture-teams">{fixture.homeTeam} <span>vs</span> {fixture.awayTeam}</h3>
        <p className="fixture-venue">{fixture.venue}</p>
        {fixture.squads && (
          <details className="squads-details">
            <summary>Probable XI</summary>
            <SquadsBoard squads={fixture.squads} />
          </details>
        )}
        {showPreview && (
          <div className="fixture-preview">
            {preview ? (
              <>
                <div className="fixture-preview-head">
                  <span className="fixture-preview-label">Match preview</span>
                  <span className={`source-chip ${preview.source === 'llm' ? 'source-llm' : 'source-instant'}`}>
                    {preview.source === 'llm' ? 'AI preview · stored facts' : 'Data preview · stored facts'}
                  </span>
                </div>
                <p className="fixture-preview-text">{preview.text}</p>
              </>
            ) : previewError ? (
              <p className="fixture-preview-text is-error">{previewError}</p>
            ) : (
              <p className="fixture-preview-text is-loading">Loading preview…</p>
            )}
          </div>
        )}
      </div>
    </li>
  );
}
