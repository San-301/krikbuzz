import { useEffect, useState } from 'react';
import type { Bucket, MatchSnapshot, PredictionRecord, UserPublic } from '../shared/types';
import { api, ApiError } from './api';
import { CheckIcon, LockIcon, PredictIcon } from './icons';

const BUCKET_OPTIONS: Array<{ bucket: Bucket; range: string; hint: string }> = [
  { bucket: '0-5', range: '0–5 runs', hint: 'Tight over' },
  { bucket: '6-10', range: '6–10 runs', hint: 'Steady scoring' },
  { bucket: '11+', range: '11+ runs', hint: 'Big over' },
];

interface PredictionsProps {
  match: MatchSnapshot;
  user: UserPublic | null;
  token: string | null;
  myPredictions: PredictionRecord[];
  onOpenAuth: (mode: 'login' | 'signup') => void;
  onSaved: (prediction: PredictionRecord) => void;
  onRefresh: () => Promise<void> | void;
}

export function Predictions({ match, user, token, myPredictions, onOpenAuth, onSaved, onRefresh }: PredictionsProps) {
  const target = match.predictionTarget;
  const targetKey = target ? `${match.cycle}:${target.innings}:${target.over}` : `none:${match.cycle}`;
  const [selected, setSelected] = useState<Bucket | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    setSelected(null);
    setError(null);
    setNotice(null);
  }, [targetKey]);

  const existing = target
    ? myPredictions.find((p) => p.innings === target.innings && p.over === target.over)
    : undefined;
  const recent = [...myPredictions].sort((a, b) => b.id - a.id).slice(0, 3);

  const lock = async () => {
    if (!target || !selected || busy) return;
    if (!token || !user) {
      onOpenAuth('login');
      return;
    }
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.predict(match.id, token, { innings: target.innings, over: target.over, bucket: selected });
      onSaved(res.prediction);
      setSelected(null);
      setNotice(`Locked: ${res.prediction.bucket} runs. Points land when this over ends.`);
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.status === 401) {
          setError('Your session expired. Log in again to keep predicting.');
          onOpenAuth('login');
        } else if (err.code === 'ALREADY_PREDICTED') {
          setError('You already predicted this over.');
          if (err.prediction) onSaved(err.prediction);
          void onRefresh();
        } else if (err.code === 'OVER_LOCKED' || err.code === 'PREDICTIONS_CLOSED') {
          setError('That over has already started. The next open over is ready now.');
          void onRefresh();
        } else {
          setError(err.message);
        }
      } else {
        setError('Could not lock the prediction. Try again.');
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="panel predict-panel" aria-labelledby="predict-title">
      <div className="panel-head">
        <div>
          <span className="eyebrow">Call the over</span>
          <h2 id="predict-title" className="panel-title">Predictions</h2>
        </div>
        <span className="panel-icon" aria-hidden="true"><PredictIcon width={20} height={20} /></span>
      </div>

      {!target ? (
        <div className="closed-state">
          <span className="closed-icon" aria-hidden="true"><LockIcon width={20} height={20} /></span>
          <div>
            <p className="closed-title">{match.phase === 'finished' ? 'Predictions closed for this match' : 'Predictions locked for this over'}</p>
            <p className="closed-copy">
              {match.phase === 'finished'
                ? 'A fresh demo match starts on the next ball. New over predictions open straight away.'
                : 'The target over has started. The next over opens on the next ball.'}
            </p>
          </div>
        </div>
      ) : (
        <>
          <div className="target-row">
            <div>
              <span className="target-label">Open now</span>
              <div className="target-value">{target.label}</div>
            </div>
            <span className="target-lock"><LockIcon width={13} height={13} /> Locks at first ball</span>
          </div>

          {existing ? (
            <div className="prediction-saved">
              <span className="saved-check" aria-hidden="true"><CheckIcon width={16} height={16} /></span>
              <div>
                <div className="saved-title">Pick locked: <strong>{existing.bucket} runs</strong></div>
                <div className="saved-copy">
                  {existing.scoredAt ? `${existing.points} points · over scored ${existing.runsScored ?? 0} runs` : 'Waiting for this over to finish. Sit tight.'}
                </div>
              </div>
            </div>
          ) : (
            <>
              <p className="predict-help">How many runs will be scored in this over?</p>
              <div className="bucket-grid" role="group" aria-label="Runs bucket for the open over">
                {BUCKET_OPTIONS.map((option) => (
                  <button
                    key={option.bucket}
                    type="button"
                    className={`bucket-button ${selected === option.bucket ? 'is-selected' : ''}`}
                    aria-pressed={selected === option.bucket}
                    disabled={busy || !user}
                    onClick={() => { setSelected(option.bucket); setError(null); setNotice(null); }}
                  >
                    <span className="bucket-range">{option.range}</span>
                    <span className="bucket-hint">{option.hint}</span>
                  </button>
                ))}
              </div>

              {user ? (
                <button
                  type="button"
                  className="button button-primary predict-submit"
                  disabled={!selected || busy}
                  onClick={() => void lock()}
                >
                  {busy ? 'Locking…' : selected ? `Lock ${selected} runs` : 'Pick a bucket first'}
                </button>
              ) : (
                <button type="button" className="button button-primary predict-submit" onClick={() => onOpenAuth('login')}>
                  Log in to lock a prediction
                </button>
              )}
            </>
          )}

          {error && <div className="inline-error" role="alert">{error}</div>}
          {notice && !existing && <div className="inline-success" role="status">{notice}</div>}

          <div className="points-legend">
            <span><strong>10</strong> exact bucket</span>
            <span><strong>3</strong> next bucket</span>
          </div>
        </>
      )}

      {user && (
        <div className="recent-picks">
          <div className="mini-head">
            <h3>Your recent picks</h3>
            <span className="mini-muted">This match</span>
          </div>
          {recent.length === 0 ? (
            <p className="mini-empty">No picks yet. Choose a bucket above to get on the board.</p>
          ) : (
            <ul className="pick-list">
              {recent.map((pick) => (
                <li key={pick.id}>
                  <span className="pick-over">Inn {pick.innings} · Ov {pick.over + 1}</span>
                  <span className="pick-bucket">{pick.bucket}</span>
                  <span className={`pick-points ${pick.scoredAt ? (pick.points > 0 ? 'is-positive' : 'is-zero') : 'is-pending'}`}>
                    {pick.scoredAt ? `${pick.points} pts` : 'Pending'}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
