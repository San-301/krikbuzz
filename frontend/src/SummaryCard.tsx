import type { SummaryRecord } from '../../shared/types';

interface SummaryCardProps {
  summary: SummaryRecord | null;
}

/** Removes any list number the text source added, because this list draws its own numbers. */
function cleanHighlight(text: string): string {
  return text.replace(/^\s*\d+[.)]\s*/, '').replace(/^\s*\d+(?=[A-Z])/, '').trim();
}

export function SummaryCard({ summary }: SummaryCardProps) {
  return (
    <section className="panel summary-panel" aria-labelledby="summary-title">
      <div className="panel-head">
        <h2 id="summary-title" className="panel-title">Innings summary</h2>
        {summary && (
          <span className={`source-chip ${summary.source === 'llm' ? 'source-llm' : 'source-instant'}`}>
            {summary.source === 'llm' ? 'Grounded AI' : 'Data engine'}
          </span>
        )}
      </div>

      {summary ? (
        <div className="summary-body">
          <div className="summary-heading-row">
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
                <span>{cleanHighlight(highlight)}</span>
              </li>
            ))}
          </ol>
          <p className="summary-note">Built only from stored deliveries. No outside stats.</p>
        </div>
      ) : (
        <div className="empty-state empty-state-compact">
          <p className="empty-title">Summary appears when an innings ends</p>
          <p className="empty-copy">Three highlights from the stored ball data, with no invented numbers.</p>
        </div>
      )}
    </section>
  );
}
