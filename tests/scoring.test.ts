import { describe, expect, it } from 'vitest';
import { oversFromBalls, predictionPoints, runRate, runsBucket } from '../src/shared/scoring';
import { numbersAreGrounded } from '../src/server/ai';
import { calculateResult, computePredictionTarget, instantCommentary } from '../src/server/simulator';

describe('prediction scoring', () => {
  it('maps over runs to buckets at the boundaries', () => {
    expect(runsBucket(0)).toBe('0-5');
    expect(runsBucket(5)).toBe('0-5');
    expect(runsBucket(6)).toBe('6-10');
    expect(runsBucket(10)).toBe('6-10');
    expect(runsBucket(11)).toBe('11+');
    expect(runsBucket(24)).toBe('11+');
  });

  it('awards 10 for exact, 3 for adjacent and 0 otherwise', () => {
    expect(predictionPoints('0-5', 4)).toBe(10);
    expect(predictionPoints('0-5', 8)).toBe(3);
    expect(predictionPoints('0-5', 15)).toBe(0);
    expect(predictionPoints('6-10', 12)).toBe(3);
    expect(predictionPoints('6-10', 3)).toBe(3);
    expect(predictionPoints('11+', 7)).toBe(3);
    expect(predictionPoints('11+', 1)).toBe(0);
  });
});

describe('cricket maths', () => {
  it('counts only legal balls in overs', () => {
    expect(oversFromBalls(0)).toBe('0.0');
    expect(oversFromBalls(5)).toBe('0.5');
    expect(oversFromBalls(6)).toBe('1.0');
    expect(oversFromBalls(59)).toBe('9.5');
    expect(oversFromBalls(60)).toBe('10.0');
  });

  it('calculates run rate from legal balls', () => {
    expect(runRate(0, 0)).toBe(0);
    expect(runRate(60, 30)).toBe(12);
    expect(runRate(101, 57)).toBe(10.63);
  });
});

describe('prediction target window', () => {
  const base = { phase: 'live' as const, innings: 1, over: 0, deliveriesInOver: 0, maxOvers: 10 };

  it('opens the current over before its first ball', () => {
    expect(computePredictionTarget(base)).toEqual({ innings: 1, over: 0, label: 'Innings 1 · Over 1' });
  });

  it('opens the next over once the current over has started, including after a wide', () => {
    expect(computePredictionTarget({ ...base, deliveriesInOver: 1 })).toEqual({ innings: 1, over: 1, label: 'Innings 1 · Over 2' });
    expect(computePredictionTarget({ ...base, over: 4, deliveriesInOver: 1 })).toEqual({ innings: 1, over: 5, label: 'Innings 1 · Over 6' });
  });

  it('opens innings 2 over 0 during the last over of innings 1', () => {
    expect(computePredictionTarget({ ...base, over: 9, deliveriesInOver: 2 })).toEqual({ innings: 2, over: 0, label: 'Innings 2 · Over 1' });
  });

  it('closes predictions during the last over of the chase and after the match', () => {
    expect(computePredictionTarget({ ...base, innings: 2, over: 9, deliveriesInOver: 1 })).toBeNull();
    expect(computePredictionTarget({ ...base, phase: 'finished' })).toBeNull();
  });
});

describe('result and instant commentary', () => {
  const teams = { homeTeam: 'India', awayTeam: 'Australia' };

  it('calculates a successful chase with wickets and balls remaining', () => {
    const result = calculateResult({ score: 121, wickets: 3, target: 120, legalBallsTotal: 55 }, teams, 10);
    expect(result.winnerTeam).toBe('Australia');
    expect(result.text).toBe('Australia won by 7 wickets with 5 balls remaining.');
  });

  it('calculates a defence by runs and a tie', () => {
    expect(calculateResult({ score: 110, wickets: 8, target: 120, legalBallsTotal: 60 }, teams, 10).text).toBe('India won by 9 runs.');
    expect(calculateResult({ score: 119, wickets: 9, target: 120, legalBallsTotal: 60 }, teams, 10).text).toBe('The match is tied.');
  });

  it('uses only delivery data in instant commentary', () => {
    const line = instantCommentary({
      batter: 'Aarav Mehta', bowler: 'Dylan Brooks', dismissedBatter: null, battingTeam: 'India',
      over: 2, ball: 3, extra: null, extraRuns: 0, runs: 6, batRuns: 6, isWicket: false, wicketType: null,
      score: { runs: 30, wickets: 1, overs: '2.3' },
    });
    expect(line).toBe('SIX! Aarav Mehta launches Dylan Brooks into the stands. India 30/1 after 2.3 overs.');
  });
});

describe('AI number guard', () => {
  const facts = {
    score: { runs: 120, wickets: 3 },
    overLine: 'India 120/3 after 14.2 overs',
    top: { name: 'Aarav Mehta', runs: 54 },
  };

  it('accepts answers whose numbers all exist in stored facts', () => {
    expect(numbersAreGrounded('India are 120/3 after 14.2 overs. Aarav Mehta has 54 runs.', facts)).toBe(true);
  });

  it('rejects an invented or derived number that is not in the facts', () => {
    expect(numbersAreGrounded('India need 121 runs to win.', facts)).toBe(false);
    expect(numbersAreGrounded('Aarav Mehta has 55 runs.', facts)).toBe(false);
    expect(numbersAreGrounded('India are 120/3 after 14.2 overs.', facts)).toBe(true);
  });
});
