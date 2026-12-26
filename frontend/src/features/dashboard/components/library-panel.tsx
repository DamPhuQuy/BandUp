import { Link } from 'wouter';
import { ErrorAlert, StatusBadge } from '../../../components/layout';
import type { UploadSummary } from '../../../types/upload.types';
import { countLabel } from '../../../utils/formatters';

export function LibraryPanel({
  uploads,
  loaded,
  hasReady,
  error,
}: {
  uploads: UploadSummary[];
  loaded: boolean;
  hasReady: boolean;
  error: string;
}) {
  const visible = uploads.slice(0, 8);

  return (
    <section className="panel library-panel">
      <div className="panel-heading">
        <div>
          <div className="eyebrow">PRIVATE LIBRARY</div>
          <h2>Your documents</h2>
        </div>
        <Link className="small-link" href="/history">
          Practice history →
        </Link>
      </div>

      <div className="upload-list">
        {error ? <ErrorAlert>{error}</ErrorAlert> : visible.length ? (
          visible.map((item) => (
            <Link className="upload-row" href={`/uploads/${item.id}`} key={item.id}>
              <span className="file-icon">
                {item.original_name.split('.').pop()?.slice(0, 3).toUpperCase() || 'DOC'}
              </span>
              <span className="upload-main">
                <strong>{item.display_title || item.original_name}</strong>
                <small>
                  {countLabel(item.item_count, 'question')} · {item.created_at.slice(0, 10)}
                </small>
              </span>
              <StatusBadge status={item.status} />
              <span className="row-arrow">→</span>
            </Link>
          ))
        ) : (
          <div className="empty-state" role="status">
            <strong>{loaded ? 'No documents yet' : 'Loading your library…'}</strong>
            {loaded && <p>Upload your first document to create a set of practice questions.</p>}
          </div>
        )}
      </div>

      {hasReady ? (
        <Link className="button button-secondary button-wide" href="/practice">
          Choose a skill to practice <span>→</span>
        </Link>
      ) : null}
    </section>
  );
}
