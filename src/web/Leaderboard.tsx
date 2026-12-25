import type { LeaderboardEntry, UserPublic } from '../shared/types';
import { TrophyIcon } from './icons';
import { initials } from './utils';

interface LeaderboardProps {
  entries: LeaderboardEntry[];
  user: UserPublic | null;
}

export function Leaderboard({ entries, user }: LeaderboardProps) {
  return (
    <section className="panel leaderboard-panel" aria-labelledby="leaderboard-title">
      <div className="panel-head">
        <div>
          <span className="eyebrow">Points race</span>
          <h2 id="leaderboard-title" className="panel-title">Leaderboard</h2>
        </div>
        <span className="panel-icon" aria-hidden="true"><TrophyIcon width={20} height={20} /></span>
      </div>

      {entries.length === 0 ? (
        <div className="empty-state empty-state-compact">
          <span className="empty-trophy" aria-hidden="true"><TrophyIcon width={22} height={22} /></span>
          <p className="empty-title">No predictions scored yet</p>
          <p className="empty-copy">The table fills up as overs finish. 10 points for an exact bucket, 3 for the next one.</p>
        </div>
      ) : (
        <ol className="leaderboard-list">
          {entries.slice(0, 12).map((entry) => {
            const isMe = user?.id === entry.userId;
            return (
              <li key={entry.userId} className={`leaderboard-row ${isMe ? 'is-me' : ''} ${entry.rank <= 3 ? `rank-${entry.rank}` : ''}`}>
                <span className="leader-rank" aria-label={`Rank ${entry.rank}`}>{entry.rank}</span>
                <span className="avatar avatar-sm" aria-hidden="true">{initials(entry.name)}</span>
                <div className="leader-info">
                  <div className="leader-name">{entry.name}{isMe && <span className="you-tag">You</span>}</div>
                  <div className="leader-sub">
                    {entry.scored > 0 ? `${entry.correct} exact · ${entry.adjacent} close` : 'Waiting for first over'}
                    {entry.pending > 0 ? ` · ${entry.pending} pending` : ''}
                  </div>
                </div>
                <span className="leader-score">{entry.score}<small> pts</small></span>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
