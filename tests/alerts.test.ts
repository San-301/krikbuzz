import { describe, expect, it } from 'vitest';
import { followsMatch, parseFollowedMatches } from '../src/shared/alerts';

describe('per-match push alert selection', () => {
  it('parses a stored match list', () => {
    expect(parseFollowedMatches('["demo","eng-sa"]')).toEqual(['demo', 'eng-sa']);
    expect(parseFollowedMatches('[]')).toEqual([]);
  });

  it('treats an empty, missing or broken list as no matches', () => {
    expect(parseFollowedMatches(null)).toEqual([]);
    expect(parseFollowedMatches(undefined)).toEqual([]);
    expect(parseFollowedMatches('')).toEqual([]);
    expect(parseFollowedMatches('not-json')).toEqual([]);
    expect(parseFollowedMatches('{"match":"demo"}')).toEqual([]);
  });

  it('sends an alert only to a fan who follows that match', () => {
    expect(followsMatch('["demo"]', 'demo')).toBe(true);
    expect(followsMatch('["demo"]', 'eng-sa')).toBe(false);
    expect(followsMatch('["demo","eng-sa"]', 'eng-sa')).toBe(true);
    expect(followsMatch('[]', 'demo')).toBe(false);
    expect(followsMatch(null, 'demo')).toBe(false);
  });
});
