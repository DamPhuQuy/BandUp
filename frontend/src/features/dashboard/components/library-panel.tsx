import { Link } from 'wouter';
import { StatusBadge } from '../../../components/layout';
import type { UploadSummary } from '../../../types/upload.types';

export function LibraryPanel({
  uploads,
  loaded,
  hasReady,
}: {
  uploads: UploadSummary[];
  loaded: boolean;
  hasReady: boolean;
}) {
  const visible = uploads.slice(0, 8);

  return (
    <section className="panel library-panel">
      <div className="panel-heading">
        <div>
          <div className="eyebrow">THƯ VIỆN RIÊNG</div>
          <h2>Đề đã tải lên</h2>
        </div>
        <Link className="small-link" href="/history">
          Lịch sử luyện tập →
        </Link>
      </div>

      <div className="upload-list">
        {visible.length ? (
          visible.map((item) => (
            <Link className="upload-row" href={`/uploads/${item.id}`} key={item.id}>
              <span className="file-icon">
                {item.original_name.split('.').pop()?.slice(0, 3).toUpperCase() || 'DOC'}
              </span>
              <span className="upload-main">
                <strong>{item.display_title || item.original_name}</strong>
                <small>
                  {item.item_count} câu · {item.created_at.slice(0, 10)}
                </small>
              </span>
              <StatusBadge status={item.status} />
              <span className="row-arrow">→</span>
            </Link>
          ))
        ) : (
          <div className="empty-state">
            <strong>{loaded ? 'Chưa có đề nào' : 'Đang tải thư viện…'}</strong>
            <p>Tải tài liệu đầu tiên lên để tạo bộ câu hỏi của riêng bạn.</p>
          </div>
        )}
      </div>

      {hasReady ? (
        <Link className="button button-secondary button-wide" href="/practice">
          Chọn kỹ năng để luyện <span>→</span>
        </Link>
      ) : null}
    </section>
  );
}
