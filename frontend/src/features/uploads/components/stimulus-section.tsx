import type { StimulusRecord } from '../../../types/exam.types';
import { countLabel } from '../../../utils/formatters';

export function StimulusSection({ stimuli }: { stimuli?: StimulusRecord[] }) {
  return (
    <section className="panel source-panel">
      <div className="panel-heading">
        <div>
          <div className="eyebrow">EXTRACTED CONTENT</div>
          <h2>Passages and instructions</h2>
        </div>
        <span className="count-pill">{countLabel(stimuli?.length ?? 0, 'part')}</span>
      </div>

      {(stimuli ?? []).length ? (
        stimuli?.map((stimulus) => (
          <details className="source-block" key={stimulus.id}>
            <summary>
              {stimulus.title}
              <span>{countLabel(stimulus.content.length, 'character')}</span>
            </summary>
            <pre>{stimulus.content}</pre>
          </details>
        ))
      ) : (
        <p className="muted">No content extracted yet.</p>
      )}
    </section>
  );
}
