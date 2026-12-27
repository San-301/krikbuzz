import type { Bucket } from './types';
import { BUCKETS } from './types';

/** Map runs scored in an over to its prediction bucket. */
export function runsBucket(runs: number): Bucket {
  if (runs <= 5) return '0-5';
  if (runs <= 10) return '6-10';
  return '11+';
}

/** 10 points for an exact bucket, 3 for an adjacent bucket, otherwise 0. */
export function predictionPoints(predicted: Bucket, actualRuns: number): number {
  const actual = runsBucket(actualRuns);
  if (predicted === actual) return 10;
  const distance = Math.abs(BUCKETS.indexOf(predicted) - BUCKETS.indexOf(actual));
  return distance === 1 ? 3 : 0;
}

/** Overs string from a count of legal balls: 14 -> "2.2". */
export function oversFromBalls(legalBalls: number): string {
  const overs = Math.floor(legalBalls / 6);
  const balls = legalBalls % 6;
  return `${overs}.${balls}`;
}

export function runRate(runs: number, legalBalls: number): number {
  if (legalBalls <= 0) return 0;
  return Math.round(((runs * 6) / legalBalls) * 100) / 100;
}
