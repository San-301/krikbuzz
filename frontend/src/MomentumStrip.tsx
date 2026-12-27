import { useEffect, useState } from 'react';
import type { OverSummary } from '../../shared/types';
import { api } from './api';

interface MomentumStripProps {
  matchId: string;
  cycle: number;
  lastSeq: number;
}

/** Runs per over from stored deliveries. Labeled as a factual chart, not a forecast. */
export function MomentumStrip({ matchId, cycle, lastSeq }: MomentumStripProps) {
  const [summaries, setSummaries] = useState<OverSummary[] | null>(null);

  useEffect(() => {
    let cancelled = false;
    api.scorecard(matchId)
      .then((res) => {
        if (cancelled) return;
        setSummaries(res.scorecard.overSummaries);
      })
      .catch(() => {
        if (!cancelled) setSummaries((prev) => prev ?? []);
      });
    return () => {
      cancelled = true;
    };
  }, [matchId, cycle, lastSeq]);

  const all = summaries ?? [];
  const latestInnings = all.length > 0 ? all[all.length - 1].innings : null;
  const overs = latestInnings === null ? [] : all.filter((item) => item.innings === latestInnings);
  const shown = overs.slice(-15);
  const max = Math.max(6, ...shown.map((item) => item.runs));

  return (
    <section className="panel momentum-panel" aria-labelledby="momentum-title">
      <div className="panel-head">
        <div>
          <h2 id="momentum-title" className="panel-title">Momentum</h2>
          <p className="momentum-sub">Runs per over · from stored balls</p>
        </div>
        {latestInnings !== null && (
          <span className="panel-count">Innings {latestInnings}</span>
        )}
      </div>

      {summaries === null ? (
        <p className="mini-empty">Loading momentum…</p>
      ) : shown.length === 0 ? (
        <p className="mini-empty">Momentum appears after the first over.</p>
      ) : (
        <>
          <ol className="momentum-bars" aria-label={`Runs per over for innings ${latestInnings}`}>
            {shown.map((item) => (
              <li
                key={item.over}
                className={`momentum-over ${item.wickets > 0 ? 'has-wicket' : ''}`}
                title={`Over ${item.over + 1}: ${item.runs} runs${item.wickets > 0 ? `, ${item.wickets} wicket${item.wickets === 1 ? '' : 's'}` : ''}`}
              >
                <span className="momentum-runs">{item.runs}</span>
                <span className="momentum-bar-wrap" aria-hidden="true">
                  <span
                    className="momentum-bar"
                    style={{ height: `${Math.max(8, Math.round((item.runs / max) * 100))}%` }}
                  />
                </span>
                <span className="momentum-label">{item.over + 1}</span>
              </li>
            ))}
          </ol>
          <p className="momentum-note">
            Each bar shows the runs scored in that over{overs.length > shown.length ? ' (last 15 overs)' : ''}.
            This is a factual chart from stored deliveries, not an estimate or forecast.
          </p>
        </>
      )}
    </section>
  );
}
