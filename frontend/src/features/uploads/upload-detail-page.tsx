import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation } from 'wouter';
import { api, messageOf } from '../../api/client';
import {
  Breadcrumbs,
  ConfirmButton,
  ErrorAlert,
  StatusBadge,
} from '../../components/layout';
import type { Detail } from '../../types/upload.types';
import { PreviewRecovery } from './components/preview-recovery';
import { PreviewView } from './components/preview-view';
import { QuestionReviewCard } from './components/question-review-card';
import { StimulusSection } from './components/stimulus-section';
import { SourceDownloadButton } from './components/source-download-button';

export function UploadDetailPage({ id }: { id: string }) {
  const [, navigate] = useLocation();
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    try {
      const result = await api<Detail>(`/api/uploads/${encodeURIComponent(id)}`);
      setDetail(result);
      setError('');
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!detail?.pollIntervalMs || !['queued', 'processing'].includes(detail.upload.status)) return;
    const timeout = window.setTimeout(() => void load(), detail.pollIntervalMs);
    return () => window.clearTimeout(timeout);
  }, [detail, load]);

  async function action(path: string, method = 'POST', body?: unknown) {
    setError('');
    setNotice('');
    try {
      const result = await api<{ notice?: string }>(path, {
        method,
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      if (method === 'DELETE') {
        navigate('/');
        return;
      }
      if (result?.notice) setNotice(result.notice);
      await load();
    } catch (reason) {
      setError(messageOf(reason));
    }
  }

  if (loading && !detail) {
    return (
      <section className="panel empty-panel">
        <h1>Đang mở tài liệu…</h1>
      </section>
    );
  }

  if (!detail) {
    return (
      <section className="panel empty-panel">
        <h1>Không tìm thấy tài liệu</h1>
        <p>{error || 'Tài liệu không tồn tại hoặc không thuộc tài khoản của bạn.'}</p>
        <Link className="button button-secondary" href="/">
          Quay về thư viện
        </Link>
      </section>
    );
  }

  const { upload } = detail;
  const title = upload.display_title || upload.original_name;
  const pending = (detail.items ?? []).filter(
    (item) => item.review_status === 'needs_review',
  ).length;

  return (
    <>
      <Breadcrumbs>
        <span>{title}</span>
      </Breadcrumbs>

      {notice ? <ErrorAlert kind="success">{notice}</ErrorAlert> : null}
      {error ? <ErrorAlert>{error}</ErrorAlert> : null}

      {detail.mode === 'preview' && detail.preview ? (
        <PreviewView key={upload.id} detail={detail} preview={detail.preview} onAction={action} />
      ) : null}

      {detail.mode === 'preview_recovery' ? (
        <PreviewRecovery
          upload={upload}
          reason={detail.recoveryReason ?? 'Preview chưa sẵn sàng.'}
          onAction={action}
        />
      ) : null}

      {detail.mode === 'review' ? (
        <>
          <section className="detail-hero">
            <div>
              <div className="eyebrow">TÀI LIỆU CỦA BẠN</div>
              <h1>{title}</h1>
              <p>
                {upload.original_name} · {Math.floor(upload.size_bytes / 1024)} KB ·{' '}
                {upload.analysis_method || 'Đang chờ phân tích'}
                {upload.analysis_version ? ` · cấu trúc ${upload.analysis_version}` : ''} · tải lên{' '}
                {upload.created_at.slice(0, 10)}
              </p>
            </div>
            <StatusBadge status={upload.status} />
          </section>

          <div className="detail-actions">
            {upload.status === 'failed' ? (
              <ConfirmButton
                message="Phân tích lại sẽ thay thế nội dung đã trích xuất và các câu hỏi thủ công của đề này. Tiếp tục?"
                onConfirm={() => action(`/api/uploads/${id}/retry`)}
              >
                Thử phân tích lại
              </ConfirmButton>
            ) : null}
            <SourceDownloadButton upload={upload} />
            <ConfirmButton
              className="button button-danger"
              message="Xoá đề này, nội dung đã phân tích và mọi phiên luyện có dùng đề này? Các đề ghép liên quan sẽ không còn dùng được."
              onConfirm={() => action(`/api/uploads/${id}`, 'DELETE')}
            >
              Xoá đề
            </ConfirmButton>
          </div>

          {upload.status === 'failed' ? (
            <ErrorAlert>
              Phân tích chưa thành công ({upload.error_code || 'unknown'}). File gốc vẫn được lưu.
            </ErrorAlert>
          ) : null}

          {['queued', 'processing'].includes(upload.status) ? (
            <ErrorAlert kind="info">
              Tài liệu đang được phân tích. Trang sẽ tự cập nhật khi preview sẵn sàng.
            </ErrorAlert>
          ) : null}

          <StimulusSection stimuli={detail.stimuli} />

          <section className="review-section">
            <div className="section-heading">
              <div>
                <div className="eyebrow">RÀ SOÁT TRƯỚC KHI LUYỆN</div>
                <h2>
                  Câu hỏi <span className="muted">({detail.items?.length ?? 0})</span>
                </h2>
                <p>
                  Có thể duyệt hàng loạt các câu đủ điều kiện. Câu thiếu nội dung, metadata, lựa chọn hợp lệ hoặc có đáp án không khớp vẫn cần xử lý riêng. Chỉ câu đã duyệt mới xuất hiện trong phiên luyện.
                </p>
              </div>

              <div className="review-toolbar">
                {pending && !['queued', 'processing'].includes(upload.status) ? (
                  <ConfirmButton
                    className="button button-primary"
                    message="Duyệt các câu đủ điều kiện trong đề này? Câu thiếu dữ liệu hoặc có lựa chọn, đáp án không hợp lệ vẫn cần rà soát."
                    onConfirm={() => action(`/api/uploads/${id}/approve-bulk`)}
                  >
                    Duyệt hàng loạt ({pending})
                  </ConfirmButton>
                ) : null}
                {!['queued', 'processing'].includes(upload.status) ? (
                  <button
                    className="button button-secondary"
                    type="button"
                    onClick={() => void action(`/api/uploads/${id}/items`)}
                  >
                    Thêm câu hỏi
                  </button>
                ) : null}
              </div>
            </div>

            {(detail.items ?? []).length ? (
              detail.items?.map((item, index) => (
                <QuestionReviewCard
                  key={item.id}
                  item={item}
                  index={index}
                  onSaved={async (itemNotice) => {
                    setNotice(itemNotice);
                    await load();
                  }}
                />
              ))
            ) : (
              <div className="empty-state compact">
                <strong>Chưa phát hiện câu hỏi</strong>
                <p>Bạn vẫn có thể thêm câu hỏi thủ công từ tài liệu này.</p>
              </div>
            )}
          </section>
        </>
      ) : null}
    </>
  );
}
