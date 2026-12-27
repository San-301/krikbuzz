import { useEffect, useState } from 'react';
import type { ScorecardData } from '../../shared/types';
import { api } from './api';

interface ScorecardPanelProps {
  scorecard: ScorecardData | null;
  loading?: boolean;
  error?: string | null;
  title?: string;
}

/** Full scorecard for one match cycle: both innings, fall of wickets and bowling figures. */
export function ScorecardPanel({ scorecard, loading = false, error = null, title = 'Scorecard' }: ScorecardPanelProps) {
  return (
    <section className="panel scorecard-panel" aria-labelledby="scorecard-title">
      <div className="panel-head">
        <h2 id="scorecard-title" className="panel-title">{title}</h2>
        {scorecard && (
          <span className="panel-count">{scorecard.phase === 'finished' ? 'Final' : 'Live'}</span>
        )}
      </div>

      {loading && !scorecard ? (
        <div className="empty-state empty-state-compact">
          <p className="empty-copy">Loading scorecard…</p>
        </div>
      ) : error && !scorecard ? (
        <p className="inline-error" role="alert">{error}</p>
      ) : !scorecard || scorecard.innings.length === 0 ? (
        <div className="empty-state empty-state-compact">
          <p className="empty-title">No scorecard yet</p>
          <p className="empty-copy">Batting and bowling figures appear after the first ball.</p>
        </div>
      ) : (
        <div className="scorecard-scroll">
          {scorecard.innings.map((inn) => (
            <article className="innings-card" key={inn.innings}>
              <header className="innings-head">
                <div>
                  <span className="eyebrow">Innings {inn.innings}</span>
                  <h3 className="innings-title">
                    {inn.battingTeam} <strong>{inn.runs}/{inn.wickets}</strong>
                  </h3>
                </div>
                <div className="innings-meta">
                  {inn.overs} ov · RR {inn.runRate.toFixed(2)}
                </div>
              </header>

              <div className="table-scroll">
                <table className="score-table scorecard-table">
                  <caption className="sr-only">{inn.battingTeam} batting</caption>
                  <thead>
                    <tr>
                      <th scope="col">Batter</th>
                      <th scope="col">R</th>
                      <th scope="col">B</th>
                      <th scope="col">4s</th>
                      <th scope="col">6s</th>
                      <th scope="col">SR</th>
                    </tr>
                  </thead>
                  <tbody>
                    {inn.batters.map((batter) => (
                      <tr key={batter.name}>
                        <th scope="row">
                          <span className="batter-name">{batter.name}</span>
                          <span className="batter-out">{batter.out ? batter.dismissal : 'not out'}</span>
                        </th>
                        <td><strong>{batter.runs}</strong></td>
                        <td>{batter.balls}</td>
                        <td>{batter.fours}</td>
                        <td>{batter.sixes}</td>
                        <td>{batter.strikeRate.toFixed(1)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <p className="scorecard-line">
                <strong>Extras</strong> {inn.extras} (wd {inn.wides}, nb {inn.noBalls}, b {inn.byes}, lb {inn.legByes})
              </p>
              {inn.didNotBat.length > 0 && (
                <p className="scorecard-line">
                  <strong>Did not bat</strong> {inn.didNotBat.join(', ')}
                </p>
              )}

              {inn.fallOfWickets.length > 0 && (
                <div className="fow-block">
                  <h4 className="scorecard-subhead">Fall of wickets (wicket-runs)</h4>
                  <ol className="fow-list">
                    {inn.fallOfWickets.map((fow) => (
                      <li key={fow.wicket}>
                        <strong>{fow.wicket}-{fow.runs}</strong> ({fow.batter}, {fow.over} ov)
                      </li>
                    ))}
                  </ol>
                </div>
              )}

              <h4 className="scorecard-subhead">Bowling · {inn.bowlingTeam}</h4>
              <div className="table-scroll">
                <table className="score-table scorecard-table">
                  <caption className="sr-only">{inn.bowlingTeam} bowling</caption>
                  <thead>
                    <tr>
                      <th scope="col">Bowler</th>
                      <th scope="col">O</th>
                      <th scope="col">R</th>
                      <th scope="col">W</th>
                      <th scope="col">Econ</th>
                    </tr>
                  </thead>
                  <tbody>
                    {inn.bowlers.map((bowler) => (
                      <tr key={bowler.name}>
                        <th scope="row"><span className="batter-name">{bowler.name}</span></th>
                        <td>{bowler.overs}</td>
                        <td>{bowler.runs}</td>
                        <td><strong>{bowler.wickets}</strong></td>
                        <td>{bowler.economy.toFixed(2)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

interface LiveScorecardProps {
  matchId: string;
  cycle: number;
  lastSeq: number;
}

/** Loads the scorecard for the open match and refreshes it as new balls arrive. */
export function LiveScorecard({ matchId, cycle, lastSeq }: LiveScorecardProps) {
  const [scorecard, setScorecard] = useState<ScorecardData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loadedFor, setLoadedFor] = useState<string>('');

  useEffect(() => {
    let cancelled = false;
    const key = `${matchId}:${cycle}`;
    api.scorecard(matchId)
      .then((res) => {
        if (cancelled) return;
        setScorecard(res.scorecard);
        setLoadedFor(key);
        setError(null);
      })
      .catch(() => {
        if (!cancelled) setError('Could not load the scorecard right now.');
      });
    return () => {
      cancelled = true;
    };
  }, [matchId, cycle, lastSeq]);

  return (
    <ScorecardPanel
      scorecard={scorecard}
      loading={loadedFor !== `${matchId}:${cycle}` && !scorecard}
      error={error}
    />
  );
}
