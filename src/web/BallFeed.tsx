import type { BallEvent } from '../shared/types';
import { ballLabel, ballPill } from './utils';

interface BallFeedProps {
  balls: BallEvent[];
}

function markerClass(ball: BallEvent): string {
  if (ball.isWicket) return 'ball-marker marker-wicket';
  if (ball.extra) return 'ball-marker marker-extra';
  if (ball.batRuns >= 4) return 'ball-marker marker-boundary';
  if (ball.runs === 0) return 'ball-marker marker-dot';
  return 'ball-marker';
}

function rowClass(ball: BallEvent): string {
  if (ball.isWicket) return 'feed-item item-wicket';
  if (ball.batRuns >= 4) return 'feed-item item-boundary';
  return 'feed-item';
}

export function BallFeed({ balls }: BallFeedProps) {
  const ordered = [...balls].reverse().slice(0, 80);

  return (
    <section className="panel feed-panel" aria-labelledby="feed-title">
      <div className="panel-head">
        <div>
          <span className="eyebrow">Every delivery</span>
          <h2 id="feed-title" className="panel-title">Ball by ball</h2>
        </div>
        <span className="panel-count">Newest first</span>
      </div>

      {ordered.length === 0 ? (
        <div className="empty-state">
          <span className="empty-ball" aria-hidden="true" />
          <p className="empty-title">No balls yet</p>
          <p className="empty-copy">The first delivery will appear here with commentary. Keep this screen open.</p>
        </div>
      ) : (
        <ol className="feed-list" aria-label="Ball-by-ball commentary, newest first">
          {ordered.map((ball) => (
            <li key={ball.seq} className={rowClass(ball)}>
              <div className={markerClass(ball)} aria-label={`${ballPill(ball)} runs`}>
                {ballPill(ball)}
              </div>
              <div className="feed-body">
                <div className="feed-meta">
                  <span className="feed-over">{ballLabel(ball)}</span>
                  <span className="feed-innings">Innings {ball.innings}</span>
                  {ball.isWicket && <span className="feed-wicket-tag">{ball.wicketType || 'wicket'}</span>}
                  {ball.commentarySource === 'llm' && <span className="mini-ai">AI</span>}
                </div>
                <p className="feed-text">{ball.commentary}</p>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  );
}
