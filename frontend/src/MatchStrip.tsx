import type { MatchSnapshot } from '../../shared/types';

interface MatchStripProps {
  matches: MatchSnapshot[];
  currentId: string | null;
  favouriteId?: string;
  onSelect: (match: MatchSnapshot) => void;
}

function scoreLine(match: MatchSnapshot): string {
  if (match.phase === 'finished' && match.result) return match.result.text;
  const score = `${match.score.runs}/${match.score.wickets}`;
  return `${score} · ${match.score.overs} ov`;
}

function statusLine(match: MatchSnapshot): string {
  if (match.phase === 'finished') return 'Result';
  if (match.innings === 2) return '2nd innings';
  return '1st innings';
}

export function MatchStrip({ matches, currentId, favouriteId, onSelect }: MatchStripProps) {
  return (
    <nav className="match-strip" aria-label="Live matches">
      <ul className="match-strip-list">
        {matches.map((match) => {
          const active = match.id === currentId;
          const favourite = match.id === favouriteId;
          return (
            <li key={match.id}>
              <button
                type="button"
                className={`match-tile ${active ? 'is-active' : ''}`}
                aria-current={active ? 'true' : undefined}
                onClick={() => onSelect(match)}
              >
                <span className="match-tile-teams">
                  {match.homeTeam} <span>vs</span> {match.awayTeam}
                </span>
                <span className="match-tile-score">{scoreLine(match)}</span>
                <span className="match-tile-status">
                  <span className={`match-tile-dot ${match.phase === 'finished' ? 'is-done' : ''}`} aria-hidden="true" />
                  {statusLine(match)}
                  {favourite && <span className="match-tile-fav" aria-label="Your favourite" title="Your favourite">★</span>}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
