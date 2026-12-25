import type { BallEvent, MatchSnapshot, ThisOverBall } from '../shared/types';
import { ballLabel, initials, ordinalInnings } from './utils';

interface ScoreHeroProps {
  match: MatchSnapshot;
  balls: BallEvent[];
}

function pillFor(ball: ThisOverBall): string {
  if (ball.isWicket) return 'W';
  const abbr = ball.extra === 'wide' ? 'wd' : ball.extra === 'no-ball' ? 'nb' : ball.extra === 'bye' ? 'b' : ball.extra === 'leg-bye' ? 'lb' : '';
  return abbr ? `${ball.runs}${abbr}` : String(ball.runs);
}

function chipClass(ball: ThisOverBall): string {
  if (ball.isWicket) return 'over-chip chip-wicket';
  if (ball.extra) return 'over-chip chip-extra';
  if (ball.runs >= 4) return 'over-chip chip-boundary';
  if (ball.runs === 0) return 'over-chip chip-dot';
  return 'over-chip';
}

export function ScoreHero({ match, balls }: ScoreHeroProps) {
  const currentBalls = balls.filter((b) => b.cycle === match.cycle);
  const latest = currentBalls.length > 0 ? currentBalls[currentBalls.length - 1] : null;
  const { score } = match;
  const ballsLeft = Math.max(0, match.maxOvers * 6 - score.legalBalls);

  return (
    <section className="hero-card" aria-labelledby="match-heading">
      <div className="hero-top">
        <div className="hero-heading">
          <span className="eyebrow">{match.format}</span>
          <h1 id="match-heading" className="hero-title">{match.homeTeam} <span>vs</span> {match.awayTeam}</h1>
          <p className="hero-venue">{match.venue}</p>
        </div>
        <div className="hero-mode">
          <span className={`live-tag ${match.phase === 'finished' ? 'is-finished' : ''}`}>
            <span className="live-tag-dot" aria-hidden="true" />
            {match.phase === 'finished' ? 'Match complete' : 'Live'}
          </span>
          <span className="hero-innings">{ordinalInnings(match.innings)}</span>
        </div>
      </div>

      <div className="score-row">
        <div className="team-block">
          <span className="team-badge" aria-hidden="true">{initials(match.battingTeam)}</span>
          <div>
            <h2 className="team-name">{match.battingTeam}</h2>
            <p className="team-role">Batting · {ordinalInnings(match.innings)}</p>
          </div>
        </div>
        <div className="score-main">
          <div className="score-big" aria-label={`${match.battingTeam} ${score.runs} for ${score.wickets}`}>
            {score.runs}<span>/{score.wickets}</span>
          </div>
          <div className="score-overs">
            <strong>{score.overs}</strong> / {match.maxOvers} ov
            <span className="dot-sep" aria-hidden="true">·</span>
            RR <strong>{score.runRate.toFixed(2)}</strong>
          </div>
        </div>
      </div>

      <div className="match-strip">
        {match.phase === 'finished' && match.result ? (
          <p className="result-line"><strong>Result</strong> {match.result.text}</p>
        ) : score.target !== undefined && score.runsNeeded !== undefined && score.ballsRemaining !== undefined ? (
          <>
            <span className="target-pill">Target {score.target}</span>
            <p className="chase-line">
              <strong>{match.battingTeam}</strong> need {score.runsNeeded} from {score.ballsRemaining} balls
              {score.ballsRemaining > 0 && score.requiredRunRate !== undefined ? <span> · RRR {score.requiredRunRate.toFixed(2)}</span> : null}
            </p>
          </>
        ) : (
          <p className="chase-line"><strong>{ballsLeft}</strong> balls left in the innings · {match.bowlingTeam} in the field</p>
        )}
      </div>

      <div className="commentary-bar" aria-live="polite" aria-atomic="true">
        <div className="commentary-label">
          <span className="commentary-icon" aria-hidden="true" />
          Latest ball
          {latest && <span className="commentary-over">{ballLabel(latest)}</span>}
        </div>
        {latest ? (
          <p className="commentary-text" key={latest.seq}>{latest.commentary}</p>
        ) : (
          <p className="commentary-text is-waiting">The players are walking out. First ball coming up…</p>
        )}
      </div>

      <div className="hero-details">
        <div className="over-card">
          <div className="mini-head">
            <h3>This over</h3>
            <span className="mini-muted">Tap-free live ticker</span>
          </div>
          {match.thisOver.length > 0 ? (
            <ul className="over-chips" aria-label="Deliveries in this over">
              {match.thisOver.map((b) => (
                <li key={b.seq} className={chipClass(b)} title={`${b.label}: ${b.isWicket ? 'wicket' : `${b.runs} runs`}`}>
                  {pillFor(b)}
                </li>
              ))}
            </ul>
          ) : (
            <p className="mini-empty">New over. Waiting for the first delivery.</p>
          )}

          <div className="mini-head mini-head-bowler">
            <h3>At the crease</h3>
          </div>
          {match.batters.length > 0 ? (
            <div className="table-scroll">
              <table className="score-table">
                <caption className="sr-only">Current batters</caption>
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
                  {match.batters.map((batter) => (
                    <tr key={batter.name}>
                      <th scope="row">
                        <span className="batter-name">{batter.name}{batter.onStrike && <span className="strike-star" aria-label="on strike">*</span>}</span>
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
          ) : (
            <p className="mini-empty">No batter is at the crease right now.</p>
          )}
        </div>

        <div className="bowler-card">
          <div className="mini-head">
            <h3>Bowling</h3>
            <span className="mini-muted">Current spell</span>
          </div>
          {match.bowler ? (
            <>
              <div className="bowler-name-row">
                <span className="avatar avatar-sm avatar-bowler" aria-hidden="true">{initials(match.bowler.name)}</span>
                <div>
                  <div className="bowler-name">{match.bowler.name}</div>
                  <div className="bowler-team">{match.bowlingTeam}</div>
                </div>
              </div>
              <dl className="bowler-stats">
                <div><dt>O</dt><dd>{match.bowler.overs}</dd></div>
                <div><dt>R</dt><dd>{match.bowler.runs}</dd></div>
                <div><dt>W</dt><dd>{match.bowler.wickets}</dd></div>
                <div><dt>Econ</dt><dd>{match.bowler.economy.toFixed(2)}</dd></div>
              </dl>
            </>
          ) : (
            <p className="mini-empty">No bowler selected yet.</p>
          )}
          <div className="hero-meta-note">
            <span>Innings {match.innings}</span>
            <span aria-hidden="true">·</span>
            <span>Delivery {match.lastSeq === 0 ? '0' : match.lastSeq}</span>
          </div>
        </div>
      </div>
    </section>
  );
}
