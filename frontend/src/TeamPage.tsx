import { useEffect, useState } from 'react';
import type {
  MatchSnapshot,
  RankingFormat,
  ResultRecord,
  TeamCategory,
  TeamDetail,
  TeamSquadPlayer,
  TeamSupportStaff,
  UpcomingFixture,
} from '../../shared/types';
import { api } from './api';
import { FixtureRow, LiveMatchCard, ResultCard } from './Cards';
import { handleNavClick } from './router';
import { initials } from './utils';

interface TeamPageProps {
  teamId: string;
  matches: MatchSnapshot[];
  alertMatchIds: string[];
  onToggleReminder: (fixture: UpcomingFixture) => void;
}

type TeamTab = 'overview' | 'schedule' | 'results' | 'squad' | 'stats';

const TABS: Array<{ id: TeamTab; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'schedule', label: 'Schedule' },
  { id: 'results', label: 'Results' },
  { id: 'squad', label: 'Squad & staff' },
  { id: 'stats', label: 'Stats' },
];

const CATEGORY_LABELS: Record<TeamCategory, string> = {
  test: 'Test team',
  associate: 'Associate team',
  women: "Women's team",
};

/** One team page: overview, schedule, results, squad and career stats. */
export function TeamPage({ teamId, matches, alertMatchIds, onToggleReminder }: TeamPageProps) {
  const [team, setTeam] = useState<TeamDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<TeamTab>('overview');
  const [upcoming, setUpcoming] = useState<UpcomingFixture[]>([]);
  const [results, setResults] = useState<ResultRecord[]>([]);
  const [dataLoading, setDataLoading] = useState(true);
  const [resultFormat, setResultFormat] = useState('all');
  const [statFormat, setStatFormat] = useState<RankingFormat | null>(null);
  const [statMode, setStatMode] = useState<'batting' | 'bowling'>('batting');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setTeam(null);
    setActiveTab('overview');
    setResultFormat('all');
    setStatFormat(null);
    setStatMode('batting');
    api.team(teamId)
      .then((res) => {
        if (cancelled) return;
        setTeam(res.team);
        setError(null);
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : 'Could not load this team right now.');
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [teamId]);

  useEffect(() => {
    let cancelled = false;
    setDataLoading(true);
    Promise.all([api.upcoming(), api.results(200)])
      .then(([upcomingRes, resultsRes]) => {
        if (cancelled) return;
        setUpcoming(upcomingRes.upcoming);
        setResults(resultsRes.results);
      })
      .catch(() => {
        // The team page still shows its profile and squad when match data is unavailable.
      })
      .finally(() => {
        if (!cancelled) setDataLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) {
    return (
      <div className="page team-page">
        <a className="back-link" href="/teams" onClick={(event) => handleNavClick(event, '/teams')}>← All teams</a>
        <div className="page-loading">
          <div className="skeleton skeleton-panel skeleton-tall" />
          <div className="skeleton skeleton-panel" />
        </div>
      </div>
    );
  }

  if (error || !team) {
    return (
      <div className="page team-page">
        <a className="back-link" href="/teams" onClick={(event) => handleNavClick(event, '/teams')}>← All teams</a>
        <div className="panel empty-state">
          <p className="empty-title">Team not found</p>
          <p className="empty-copy">{error || 'This team is not in the demo list yet.'}</p>
          <div className="page-more">
            <a className="button button-ghost button-sm" href="/teams" onClick={(event) => handleNavClick(event, '/teams')}>
              Browse teams
            </a>
          </div>
        </div>
      </div>
    );
  }

  const teamName = team.matchTeamName;
  const liveForTeam = teamName
    ? matches.filter((match) => match.homeTeam === teamName || match.awayTeam === teamName)
    : [];
  const upcomingForTeam = teamName
    ? upcoming.filter((fixture) => fixture.homeTeam === teamName || fixture.awayTeam === teamName)
    : [];
  const resultsForTeam = teamName
    ? results.filter((record) => record.homeTeam === teamName || record.awayTeam === teamName)
    : [];
  const resultFormats = [...new Set(resultsForTeam.map((record) => record.format))];
  const filteredResults = resultFormat === 'all'
    ? resultsForTeam
    : resultsForTeam.filter((record) => record.format === resultFormat);
  const formatLabel = (format: string) => format.replace(/^Krikbuzz /, '');

  const activeStatFormat = team.stats.some((table) => table.format === statFormat)
    ? statFormat
    : team.stats[0]?.format ?? null;
  const statTable = team.stats.find((table) => table.format === activeStatFormat) ?? null;

  const squadPlayers = team.squad.flatMap((group) => group.players);
  const squadHasProfiles = squadPlayers.some((player) => player.playerId !== null);
  const scheduleEmptyCopy = team.matchTeamName === null
    ? 'The live demo schedule has men’s fixtures only. Women’s team tours are not simulated yet.'
    : 'No upcoming fixtures in the demo schedule for this team yet.';

  const renderSquadPlayer = (player: TeamSquadPlayer) => {
    const body = (
      <>
        {player.image ? (
          <img className="squad-avatar" src={player.image} alt="" width={48} height={48} loading="lazy" />
        ) : (
          <span className="squad-avatar squad-avatar-text" aria-hidden="true">{initials(player.name)}</span>
        )}
        <span className="squad-copy">
          <span className="squad-name">
            {player.name}
            {player.captain && <span className="squad-tag">(C)</span>}
            {player.keeper && <span className="squad-tag">(WK)</span>}
          </span>
          <span className="squad-role">{player.role}</span>
        </span>
        {player.playerId && <span className="squad-open" aria-hidden="true">→</span>}
      </>
    );
    if (!player.playerId) {
      return <div className="squad-player" key={player.name}>{body}</div>;
    }
    const path = `/players/${encodeURIComponent(player.playerId)}`;
    return (
      <a className="squad-player" href={path} key={player.name} onClick={(event) => handleNavClick(event, path)}>
        {body}
      </a>
    );
  };

  const renderSupportStaff = (member: TeamSupportStaff) => (
    <li className="squad-player squad-staff" key={`${member.role}-${member.name}`}>
      <img className="squad-avatar" src={member.image} alt="" width={48} height={48} loading="lazy" />
      <span className="squad-copy">
        <span className="squad-name">{member.name}</span>
        <span className="squad-role">{member.role}</span>
      </span>
    </li>
  );

  return (
    <div className="page team-page">
      <a className="back-link" href="/teams" onClick={(event) => handleNavClick(event, '/teams')}>← All teams</a>

      <header className="panel team-hero">
        <div className="team-hero-top">
          <span className="team-code team-code-lg" aria-hidden="true">{team.shortName}</span>
          <div className="team-hero-copy">
            <span className="eyebrow">{CATEGORY_LABELS[team.category]}</span>
            <h1 className="page-title team-hero-name">{team.name}</h1>
            <p className="team-hero-format">{team.format}</p>
          </div>
        </div>
        <p className="team-bio">{team.bio}</p>
        <dl className="team-facts">
          <div className="team-fact">
            <dt>Captain</dt>
            <dd>{team.captain}</dd>
          </div>
          <div className="team-fact">
            <dt>Head coach</dt>
            <dd>{team.coach}</dd>
          </div>
          <div className="team-fact">
            <dt>First international</dt>
            <dd>{team.founded}</dd>
          </div>
          <div className="team-fact">
            <dt>Home venues</dt>
            <dd>{team.homeVenues.join(' · ')}</dd>
          </div>
        </dl>
      </header>

      <div className="page-tabs team-tabs" role="tablist" aria-label={`${team.name} sections`}>
        {TABS.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              id={`team-tab-${tab.id}`}
              aria-selected={active}
              aria-controls={`team-panel-${tab.id}`}
              className={`page-tab ${active ? 'is-active' : ''}`}
              onClick={() => setActiveTab(tab.id)}
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      <div className="team-panel" role="tabpanel" id={`team-panel-${activeTab}`} aria-labelledby={`team-tab-${activeTab}`}>
        {activeTab === 'overview' && (
          <div className="team-overview">
            {liveForTeam.length > 0 && (
              <section className="team-section" aria-label={`${team.name} live matches`}>
                <div className="team-section-head">
                  <h2 className="team-section-title">Live now</h2>
                </div>
                <ul className="live-match-list">
                  {liveForTeam.map((match) => (
                    <li key={match.id}>
                      <LiveMatchCard match={match} />
                    </li>
                  ))}
                </ul>
              </section>
            )}

            <section className="team-section" aria-label={`${team.name} upcoming fixtures`}>
              <div className="team-section-head">
                <h2 className="team-section-title">Upcoming</h2>
                <button type="button" className="team-section-link" onClick={() => setActiveTab('schedule')}>
                  Full schedule →
                </button>
              </div>
              {dataLoading ? (
                <div className="skeleton skeleton-panel" />
              ) : upcomingForTeam.length === 0 ? (
                <p className="series-empty">{scheduleEmptyCopy}</p>
              ) : (
                <ul className="fixture-list">
                  {upcomingForTeam.slice(0, 3).map((fixture) => (
                    <FixtureRow
                      key={fixture.id}
                      fixture={fixture}
                      reminderOn={alertMatchIds.includes(fixture.id)}
                      onToggleReminder={onToggleReminder}
                    />
                  ))}
                </ul>
              )}
            </section>

            <section className="team-section" aria-label={`${team.name} completed matches`}>
              <div className="team-section-head">
                <h2 className="team-section-title">Completed</h2>
                <button type="button" className="team-section-link" onClick={() => setActiveTab('results')}>
                  All results →
                </button>
              </div>
              {dataLoading ? (
                <div className="skeleton skeleton-panel" />
              ) : resultsForTeam.length === 0 ? (
                <p className="series-empty">No completed matches stored for this team yet.</p>
              ) : (
                <ul className="result-list">
                  {resultsForTeam.slice(0, 3).map((record) => (
                    <li key={record.id}>
                      <ResultCard record={record} />
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="team-section" aria-label={`${team.name} squad highlights`}>
              <div className="team-section-head">
                <h2 className="team-section-title">Squad</h2>
                <button type="button" className="team-section-link" onClick={() => setActiveTab('squad')}>
                  Full squad ({squadPlayers.length}) →
                </button>
              </div>
              <ul className="squad-grid">
                {squadPlayers.slice(0, 8).map((player) => (
                  <li key={player.name}>{renderSquadPlayer(player)}</li>
                ))}
              </ul>
            </section>
          </div>
        )}

        {activeTab === 'schedule' && (
          <section className="team-section" aria-label={`${team.name} schedule`}>
            {dataLoading ? (
              <div className="skeleton skeleton-panel" />
            ) : upcomingForTeam.length === 0 ? (
              <div className="empty-block">
                <p className="series-empty">{scheduleEmptyCopy}</p>
                <a className="button button-ghost button-sm" href="/schedule" onClick={(event) => handleNavClick(event, '/schedule')}>
                  Full schedule
                </a>
              </div>
            ) : (
              <>
                <ul className="fixture-list">
                  {upcomingForTeam.map((fixture) => (
                    <FixtureRow
                      key={fixture.id}
                      fixture={fixture}
                      reminderOn={alertMatchIds.includes(fixture.id)}
                      onToggleReminder={onToggleReminder}
                    />
                  ))}
                </ul>
                <div className="page-more">
                  <a className="button button-ghost button-sm" href="/schedule" onClick={(event) => handleNavClick(event, '/schedule')}>
                    Full schedule
                  </a>
                </div>
              </>
            )}
          </section>
        )}

        {activeTab === 'results' && (
          <section className="team-section" aria-label={`${team.name} results`}>
            {dataLoading ? (
              <div className="skeleton skeleton-panel" />
            ) : resultsForTeam.length === 0 ? (
              <p className="series-empty">No stored results for this team yet. Results appear here after a match ends.</p>
            ) : (
              <>
                <div className="format-pills team-result-filters" role="group" aria-label="Filter results by format">
                  <button
                    type="button"
                    className={`format-pill ${resultFormat === 'all' ? 'is-active' : ''}`}
                    aria-pressed={resultFormat === 'all'}
                    onClick={() => setResultFormat('all')}
                  >
                    All
                  </button>
                  {resultFormats.map((format) => (
                    <button
                      key={format}
                      type="button"
                      className={`format-pill ${resultFormat === format ? 'is-active' : ''}`}
                      aria-pressed={resultFormat === format}
                      onClick={() => setResultFormat(format)}
                    >
                      {formatLabel(format)}
                    </button>
                  ))}
                </div>
                {filteredResults.length === 0 ? (
                  <p className="series-empty">No results in this format for this team yet.</p>
                ) : (
                  <ul className="result-list">
                    {filteredResults.map((record) => (
                      <li key={record.id}>
                        <ResultCard record={record} />
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </section>
        )}

        {activeTab === 'squad' && (
          <section className="team-section team-squad-section" aria-label={`${team.name} squad and support staff`}>
            {team.playingXI.length === 0 && team.bench.length === 0 && team.supportStaff.length === 0 ? (
              <p className="series-empty">No squad stored for this team yet.</p>
            ) : (
              <>
                {team.playingXI.length > 0 && (
                  <div className="squad-group team-lineup-group">
                    <h2 className="squad-group-title">
                      Playing XI
                      <span className="squad-group-count">{team.playingXI.length}</span>
                    </h2>
                    <ul className="squad-grid">
                      {team.playingXI.map((player) => (
                        <li key={player.name}>{renderSquadPlayer(player)}</li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="squad-group team-lineup-group">
                  <h2 className="squad-group-title">
                    Bench
                    <span className="squad-group-count">{team.bench.length}</span>
                  </h2>
                  {team.bench.length === 0 ? (
                    <p className="series-empty">No bench players listed for this team in the demo snapshot.</p>
                  ) : (
                    <ul className="squad-grid">
                      {team.bench.map((player) => (
                        <li key={player.name}>{renderSquadPlayer(player)}</li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="squad-group team-lineup-group">
                  <h2 className="squad-group-title">
                    Support Staff
                    <span className="squad-group-count">{team.supportStaff.length}</span>
                  </h2>
                  {team.supportStaff.length === 0 ? (
                    <p className="series-empty">No support staff listed for this team in the demo snapshot.</p>
                  ) : (
                    <ul className="squad-grid">
                      {team.supportStaff.map((member) => renderSupportStaff(member))}
                    </ul>
                  )}
                </div>

                <p className="team-note">
                  {squadHasProfiles
                    ? 'Sample playing XI, bench and support staff from the curated demo snapshot. Players with an arrow open the full profile, rankings, form and career page.'
                    : 'Sample playing XI, bench and support staff from the curated demo snapshot.'}
                </p>
              </>
            )}
          </section>
        )}

        {activeTab === 'stats' && (
          <section className="team-section" aria-label={`${team.name} stats`}>
            {team.stats.length === 0 || !statTable || !activeStatFormat ? (
              <div className="empty-block">
                <p className="series-empty">Career tables are not in the demo snapshot for this team yet.</p>
                <a className="button button-ghost button-sm" href="/players" onClick={(event) => handleNavClick(event, '/players')}>
                  Search players
                </a>
              </div>
            ) : (
              <>
                <div className="team-stat-controls">
                  <div className="format-pills" role="group" aria-label="Choose a format">
                    {team.stats.map((table) => (
                      <button
                        key={table.format}
                        type="button"
                        className={`format-pill ${activeStatFormat === table.format ? 'is-active' : ''}`}
                        aria-pressed={activeStatFormat === table.format}
                        onClick={() => setStatFormat(table.format)}
                      >
                        {table.format}
                      </button>
                    ))}
                  </div>
                  <div className="segmented" role="group" aria-label="Choose batting or bowling table">
                    <button
                      type="button"
                      className={`segmented-button ${statMode === 'batting' ? 'is-active' : ''}`}
                      aria-pressed={statMode === 'batting'}
                      onClick={() => setStatMode('batting')}
                    >
                      Most runs
                    </button>
                    <button
                      type="button"
                      className={`segmented-button ${statMode === 'bowling' ? 'is-active' : ''}`}
                      aria-pressed={statMode === 'bowling'}
                      onClick={() => setStatMode('bowling')}
                    >
                      Most wickets
                    </button>
                  </div>
                </div>

                {statMode === 'batting' ? (
                  statTable.batting.length === 0 ? (
                    <p className="series-empty">No batting career rows for this format in the demo snapshot.</p>
                  ) : (
                    <div className="table-scroll">
                      <table className="rank-table team-stat-table">
                        <caption className="sr-only">{team.name} batting career table, {activeStatFormat}</caption>
                        <thead>
                          <tr>
                            <th scope="col">Player</th>
                            <th scope="col">Mat</th>
                            <th scope="col">Inns</th>
                            <th scope="col">Runs</th>
                            <th scope="col">Avg</th>
                            <th scope="col">SR</th>
                            <th scope="col">HS</th>
                          </tr>
                        </thead>
                        <tbody>
                          {statTable.batting.map((row) => (
                            <tr key={row.playerId}>
                              <th scope="row">
                                <a className="stat-player" href={`/players/${encodeURIComponent(row.playerId)}`} onClick={(event) => handleNavClick(event, `/players/${encodeURIComponent(row.playerId)}`)}>
                                  <img className="stat-avatar" src={row.image} alt="" width={32} height={32} loading="lazy" />
                                  {row.name}
                                </a>
                              </th>
                              <td>{row.matches}</td>
                              <td>{row.innings}</td>
                              <td><strong>{row.runs}</strong></td>
                              <td>{row.average?.toFixed(2)}</td>
                              <td>{row.strikeRate?.toFixed(2)}</td>
                              <td>{row.highest}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )
                ) : statTable.bowling.length === 0 ? (
                  <p className="series-empty">No bowling career rows for this format in the demo snapshot.</p>
                ) : (
                  <div className="table-scroll">
                    <table className="rank-table team-stat-table">
                      <caption className="sr-only">{team.name} bowling career table, {activeStatFormat}</caption>
                      <thead>
                        <tr>
                          <th scope="col">Player</th>
                          <th scope="col">Mat</th>
                          <th scope="col">Inns</th>
                          <th scope="col">Wkts</th>
                          <th scope="col">Econ</th>
                          <th scope="col">Avg</th>
                        </tr>
                      </thead>
                      <tbody>
                        {statTable.bowling.map((row) => (
                          <tr key={row.playerId}>
                            <th scope="row">
                              <a className="stat-player" href={`/players/${encodeURIComponent(row.playerId)}`} onClick={(event) => handleNavClick(event, `/players/${encodeURIComponent(row.playerId)}`)}>
                                <img className="stat-avatar" src={row.image} alt="" width={32} height={32} loading="lazy" />
                                {row.name}
                              </a>
                            </th>
                            <td>{row.matches}</td>
                            <td>{row.innings}</td>
                            <td><strong>{row.wickets}</strong></td>
                            <td>{row.economy?.toFixed(2)}</td>
                            <td>{row.average?.toFixed(2)}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
                <p className="team-note">
                  Career tables use the curated demo snapshot. Only squad members with a full player profile are listed.
                </p>
              </>
            )}
          </section>
        )}
      </div>
    </div>
  );
}
