import { Link } from 'wouter';
import type { Attempt } from '../../../types/practice.types';
import { countLabel } from '../../../utils/formatters';

export function CompletionCard({ attempts }: { attempts: Attempt[] }) {
  const scored = attempts.filter((attempt) => attempt.is_correct !== null);
  const correct = scored.filter((attempt) => attempt.is_correct === 1).length;
  const unscored = attempts.length - scored.length;
  const scoreText = scored.length
    ? `${correct}/${scored.length} correct${
        unscored ? ` · ${unscored} saved without a score` : ''
      }`
    : `${countLabel(attempts.length, 'answer')} saved · No answer key available`;

  return (
    <section className="completion-card">
      <div className="eyebrow">SESSION SAVED</div>
      <h1>Practice session complete</h1>
      <p>{scoreText}</p>
      <div className="completion-actions">
        <Link className="button button-primary" href="/practice">
          Keep practicing
        </Link>
        <Link className="button button-secondary" href="/history">
          View history
        </Link>
      </div>
    </section>
  );
}
