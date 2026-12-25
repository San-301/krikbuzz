import type { SummaryRecord } from '../shared/types';
import { SummaryIcon } from './icons';

interface SummaryCardProps {
  summary: SummaryRecord | null;
}

export function SummaryCard({ summary }: SummaryCardProps) {
  return (
    <section className="panel summary-panel" aria-labelledby="summary-title">
      <div className="panel-head">
        <div>
          <span className="eyebrow">Innings wrap</span>
          <h2 id="summary-title" className="panel-title">AI innings summary</h2>
        </div>
        {summary && (
          <span className={`source-chip ${summary.source === 'llm' ? 'source-llm' : 'source-instant'}`}>
            {summary.source === 'llm' ? 'Grounded AI' : 'Data engine'}
          </span>
        )}
      </div>

      {summary ? (
        <div className="summary-body">
          <div className="summary-heading-row">
            <span className="summary-icon" aria-hidden="true"><SummaryIcon width={18} height={18} /></span>
            <div>
              <div className="summary-team">{summary.battingTeam}</div>
              <div className="summary-innings">Innings {summary.innings} · Cycle {summary.cycle}</div>
            </div>
          </div>
          <p className="summary-text">{summary.summary}</p>
          <ol className="highlight-list">
            {summary.highlights.map((highlight, index) => (
              <li key={index}>
                <span className="highlight-number" aria-hidden="true">{index + 1}</span>
                <span>{highlight}</span>
              </li>
            ))}
          </ol>
          <p className="summary-note">Built only from stored deliveries. No outside stats.</p>
        </div>
      ) : (
        <div className="empty-state empty-state-compact">
          <span className="summary-icon" aria-hidden="true"><SummaryIcon width={20} height={20} /></span>
          <p className="empty-title">Summary appears when an innings ends</p>
          <p className="empty-copy">Three highlights from the stored ball data, with no invented numbers.</p>
        </div>
      )}
    </section>
  );
}
