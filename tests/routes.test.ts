import { describe, expect, it } from 'vitest';
import { parseRoute, routePath, type Route } from '../frontend/src/router';

describe('web routes', () => {
  it('maps every page path to its route', () => {
    expect(parseRoute('/')).toEqual({ page: 'scores', tab: 'live' });
    expect(parseRoute('/scores')).toEqual({ page: 'scores', tab: 'live' });
    expect(parseRoute('/scores/live')).toEqual({ page: 'scores', tab: 'live' });
    expect(parseRoute('/scores/recent')).toEqual({ page: 'scores', tab: 'recent' });
    expect(parseRoute('/scores/upcoming')).toEqual({ page: 'scores', tab: 'upcoming' });
    expect(parseRoute('/match/demo')).toEqual({ page: 'match', id: 'demo' });
    expect(parseRoute('/schedule')).toEqual({ page: 'schedule' });
    expect(parseRoute('/series')).toEqual({ page: 'series' });
    expect(parseRoute('/my')).toEqual({ page: 'my' });
    expect(parseRoute('/admin')).toEqual({ page: 'admin' });
    expect(parseRoute('/result/demo/3')).toEqual({ page: 'result', id: 'demo', cycle: 3 });
    expect(parseRoute('/rankings')).toEqual({ page: 'rankings' });
    expect(parseRoute('/players')).toEqual({ page: 'players' });
    expect(parseRoute('/players/joe-root')).toEqual({ page: 'player', id: 'joe-root' });
    expect(parseRoute('/teams')).toEqual({ page: 'teams' });
    expect(parseRoute('/teams/india')).toEqual({ page: 'team', id: 'india' });
  });

  it('keeps old ?match= links opening the match centre', () => {
    expect(parseRoute('/', '?match=eng-sa')).toEqual({ page: 'match', id: 'eng-sa' });
    expect(parseRoute('/scores', '?match=pak-nz')).toEqual({ page: 'match', id: 'pak-nz' });
    expect(parseRoute('/scores/recent', '?match=demo')).toEqual({ page: 'scores', tab: 'recent' });
    expect(parseRoute('/', '?match=')).toEqual({ page: 'scores', tab: 'live' });
  });

  it('decodes ids, ignores trailing slashes and falls back home', () => {
    expect(parseRoute('/players/joe%2Droot/')).toEqual({ page: 'player', id: 'joe-root' });
    expect(parseRoute('/match/demo/')).toEqual({ page: 'match', id: 'demo' });
    expect(parseRoute('/players/joe-root/extra')).toEqual({ page: 'scores', tab: 'live' });
    expect(parseRoute('/teams/india%2Dwomen/')).toEqual({ page: 'team', id: 'india-women' });
    expect(parseRoute('/teams/india/extra')).toEqual({ page: 'scores', tab: 'live' });
    expect(parseRoute('/result/demo/abc')).toEqual({ page: 'scores', tab: 'live' });
    expect(parseRoute('/unknown-page')).toEqual({ page: 'scores', tab: 'live' });
  });

  it('builds the same path for each route', () => {
    const routes: Route[] = [
      { page: 'scores', tab: 'live' },
      { page: 'scores', tab: 'recent' },
      { page: 'scores', tab: 'upcoming' },
      { page: 'match', id: 'demo' },
      { page: 'schedule' },
      { page: 'series' },
      { page: 'my' },
      { page: 'admin' },
      { page: 'result', id: 'demo', cycle: 2 },
      { page: 'rankings' },
      { page: 'players' },
      { page: 'player', id: 'joe-root' },
      { page: 'teams' },
      { page: 'team', id: 'india' },
    ];
    for (const route of routes) {
      expect(parseRoute(routePath(route))).toEqual(route);
    }
    expect(routePath({ page: 'match', id: 'eng sa' })).toBe('/match/eng%20sa');
    expect(routePath({ page: 'player', id: 'joe/root' })).toBe('/players/joe%2Froot');
  });
});
