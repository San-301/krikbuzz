import { useEffect, useState } from 'react';
import type { BallEvent, ResultDetailResponse } from '../../shared/types';
import { api } from './api';
import { SquadsBoard } from './MatchSquads';
import { ScorecardPanel } from './ScorecardPanel';
import { handleNavClick } from './router';
import { formatDateTime } from './utils';

interface ResultDetailPageProps {
  matchId: string;
  cycle: number;
}

/** Recent result detail: the result, a grounded recap and the full scorecard. */
export function ResultDetailPage({ matchId, cycle }: ResultDetailPageProps) {
  const [data, setData] = useState<ResultDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [balls, setBalls] = useState<BallEvent[]>([]);
  const [ballIndex, setBallIndex] = useState(0);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setData(null);
    api.resultDetail(matchId, cycle)
      .then((res) => {
        if (cancelled) return;
        setData(res);
        setError(null);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load this result right now.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [matchId, cycle]);

  useEffect(() => {
    let cancelled = false;
    api.cycleBalls(matchId, cycle)
      .then((res) => {
        if (cancelled) return;
        setBalls(res.balls);
        setBallIndex(res.balls.length ? res.balls.length - 1 : 0);
      })
      .catch(() => {
        if (!cancelled) setBalls([]);
      });
    return () => {
      cancelled = true;
    };
  }, [matchId, cycle]);

  const currentBall = balls.length ? balls[Math.min(ballIndex, balls.length - 1)] : null;

  return (
    <div className="page">
      <a className="back-link" href="/scores/recent" onClick={(event) => handleNavClick(event, '/scores/recent')}>
        ← Recent results
      </a>

      {loading ? (
        <div className="page-loading">
          <div className="skeleton skeleton-panel skeleton-tall" />
          <div className="skeleton skeleton-panel" />
        </div>
      ) : error || !data ? (
        <div className="panel empty-state">
          <p className="empty-title">Result unavailable</p>
          <p className="empty-copy">{error || 'This result could not be found.'}</p>
        </div>
      ) : (
        <>
          <header className="panel result-hero">
            <span className="eyebrow">{data.result.seriesName} · Cycle {data.result.cycle}</span>
            <h1 className="page-title">{data.result.homeTeam} <span className="result-vs">vs</span> {data.result.awayTeam}</h1>
            <p className="result-line"><strong>Result</strong> {data.result.result.text}</p>
            <p className="result-venue">{data.result.venue} · {formatDateTime(data.result.endedAt)}</p>
            {data.result.playerOfTheMatch && (
              <div className="pom-card">
                <span className="pom-label">Player of the Match</span>
                <div className="pom-card-name">
                  <strong>{data.result.playerOfTheMatch.name}</strong>
                  <span className="pom-team">{data.result.playerOfTheMatch.team}</span>
                </div>
                <span className="pom-summary">{data.result.playerOfTheMatch.summary}</span>
              </div>
            )}
            <div className="result-hero-actions">
              <a
                className="button button-ghost button-sm"
                href={`/match/${encodeURIComponent(data.result.matchId)}`}
                onClick={(event) => handleNavClick(event, `/match/${encodeURIComponent(data.result.matchId)}`)}
              >
                Open match centre →
              </a>
            </div>
          </header>

          <section className="panel recap-panel" aria-labelledby="recap-title">
            <div className="panel-head">
              <h2 id="recap-title" className="panel-title">Recap</h2>
              <span className={`source-chip ${data.recap.source === 'llm' ? 'source-llm' : 'source-instant'}`}>
                {data.recap.source === 'llm' ? 'AI recap · stored facts' : 'Data recap · stored facts'}
              </span>
            </div>
            <p className="recap-text">{data.recap.text}</p>
            <p className="summary-note">Built only from the stored result and deliveries. No data is invented.</p>
          </section>

          <ScorecardPanel scorecard={data.scorecard} title="Full scorecard" />

          <section className="panel" aria-labelledby="replay-title">
            <div className="panel-head">
              <h2 id="replay-title" className="panel-title">Ball-by-ball replay</h2>
              <span className="source-chip">{balls.length} deliveries</span>
            </div>
            {balls.length === 0 ? (
              <p className="empty-copy">No stored deliveries for this cycle.</p>
            ) : (
              <>
                <div className="replay-controls">
                  <button
                    type="button"
                    className="button button-ghost button-sm"
                    disabled={ballIndex <= 0}
                    onClick={() => setBallIndex((i) => Math.max(0, i - 1))}
                  >
                    Prev
                  </button>
                  <input
                    type="range"
                    min={0}
                    max={balls.length - 1}
                    value={ballIndex}
                    onChange={(e) => setBallIndex(Number(e.target.value))}
                    aria-label="Delivery"
                  />
                  <button
                    type="button"
                    className="button button-ghost button-sm"
                    disabled={ballIndex >= balls.length - 1}
                    onClick={() => setBallIndex((i) => Math.min(balls.length - 1, i + 1))}
                  >
                    Next
                  </button>
                </div>
                {currentBall && (
                  <div className="replay-ball">
                    <p className="replay-meta">
                      Delivery {ballIndex + 1} of {balls.length} · Innings {currentBall.innings} · Over {currentBall.over + 1}.{currentBall.ball} · seq {currentBall.seq}
                    </p>
                    <p className="replay-score">
                      {currentBall.scoreAfter.runs}/{currentBall.scoreAfter.wickets} · {currentBall.scoreAfter.overs} ov
                    </p>
                    <p className="replay-line">
                      {currentBall.batter} vs {currentBall.bowler} · {currentBall.runs} run{currentBall.runs === 1 ? '' : 's'}
                      {currentBall.isWicket ? ` · WICKET (${currentBall.wicketType})` : ''}
                    </p>
                    <p className="replay-commentary">{currentBall.commentary}</p>
                  </div>
                )}
              </>
            )}
          </section>

          {data.result.squads && (
            <section className="panel squads-panel" aria-labelledby="result-squads-title">
              <div className="panel-head">
                <h2 id="result-squads-title" className="panel-title">Playing XI</h2>
              </div>
              <SquadsBoard squads={data.result.squads} />
              <p className="summary-note">Sample squads from the curated demo snapshot.</p>
            </section>
          )}
        </>
      )}
    </div>
  );
}
