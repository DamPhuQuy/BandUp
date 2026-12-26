import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'wouter';
import { api, ApiError, messageOf } from '../../api/client';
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
  const [actionPath, setActionPath] = useState('');
  const [pollDelay, setPollDelay] = useState(0);
  const busy = Boolean(actionPath);
  const request = useRef<AbortController | null>(null);
  const processing = detail?.upload.status === 'queued' || detail?.upload.status === 'processing';

  const load = useCallback(async () => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    const { signal } = controller;
    setLoading(true);
    try {
      const result = await api<Detail>(`/api/uploads/${encodeURIComponent(id)}`, { signal });
      if (signal.aborted) return;
      setDetail(result);
      setPollDelay(result.pollIntervalMs ?? 0);
      setError('');
    } catch (reason) {
      if (signal.aborted) return;
      setError(messageOf(reason));
      if (reason instanceof ApiError && reason.status < 500 && ![408, 429].includes(reason.status)) {
        setPollDelay(0);
        if (reason.status === 404) setDetail(null);
      } else {
        setPollDelay(delay => Math.min(delay * 2, 30_000));
      }
    } finally {
      if (!signal.aborted) setLoading(false);
    }
  }, [id]);

  useEffect(() => {
    void load();
    return () => request.current?.abort();
  }, [load]);

  useEffect(() => {
    if (!processing || !pollDelay || loading || busy) return;
    const timeout = window.setTimeout(() => void load(), pollDelay);
    return () => window.clearTimeout(timeout);
  }, [processing, pollDelay, loading, busy, load]);

  const onSaved = useCallback((itemNotice: string) => {
    setNotice(itemNotice);
    return load();
  }, [load]);

  async function action(path: string, method = 'POST', body?: unknown) {
    if (busy) return;
    setActionPath(path);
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
    } finally {
      setActionPath('');
    }
  }

  if (loading && !detail) {
    return (
      <section className="panel empty-panel">
        <h1>Opening document…</h1>
      </section>
    );
  }

  if (!detail) {
    return (
      <section className="panel empty-panel">
        <h1>Document not found</h1>
        <p>{error || 'This document doesn’t exist or belongs to another account.'}</p>
        <Link className="button button-secondary" href="/">
          Back to Library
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
        <PreviewView key={upload.id} detail={detail} preview={detail.preview} onAction={action} actionPath={actionPath} />
      ) : null}

      {detail.mode === 'preview_recovery' ? (
        <PreviewRecovery
          upload={upload}
          busy={busy}
          reason={detail.recoveryReason ?? 'The preview isn’t ready yet.'}
          onAction={action}
        />
      ) : null}

      {detail.mode === 'review' ? (
        <>
          <section className="detail-hero">
            <div>
              <div className="eyebrow">YOUR DOCUMENT</div>
              <h1>{title}</h1>
              <p>
                {upload.original_name} · {Math.floor(upload.size_bytes / 1024)} KB ·{' '}
                {upload.analysis_method || 'Awaiting analysis'}
                {upload.analysis_version ? ` · Schema ${upload.analysis_version}` : ''} · Uploaded{' '}
                {upload.created_at.slice(0, 10)}
              </p>
            </div>
            <StatusBadge status={upload.status} />
          </section>

          <div className="detail-actions">
            {upload.status === 'failed' ? (
              <ConfirmButton
                disabled={busy}
                message="Analyzing again will delete all extracted content and any questions you added manually. Do you agree to resend this document to OpenAI or Gemini?"
                onConfirm={() => action(`/api/uploads/${id}/retry`)}
              >
                Retry analysis
              </ConfirmButton>
            ) : null}
            <SourceDownloadButton upload={upload} />
            <ConfirmButton
              disabled={busy}
              className="button button-danger"
              message="Delete this document, its extracted content, and all practice sessions that use it? Any custom exams that use this document will become unavailable."
              onConfirm={() => action(`/api/uploads/${id}`, 'DELETE')}
            >
              Delete document
            </ConfirmButton>
          </div>

          {upload.status === 'failed' ? (
            <ErrorAlert>
              Analysis failed ({upload.error_code || 'unknown'}). Your original file is still saved.
            </ErrorAlert>
          ) : null}

          {processing && pollDelay > 0 ? (
            <ErrorAlert kind="info">
              We’re analyzing your document. This page will update automatically when the preview is ready.
            </ErrorAlert>
          ) : null}

          {!processing && <StimulusSection stimuli={detail.stimuli} />}

          {!processing && <section className="review-section">
            <div className="section-heading">
              <div>
                <div className="eyebrow">REVIEW BEFORE PRACTICE</div>
                <h2>
                  Questions <span className="muted">({detail.items?.length ?? 0})</span>
                </h2>
                <p>
                  You can approve eligible questions in bulk. Review questions individually if they have missing text or details,
                  invalid choices, or mismatched answers. Only approved questions appear in practice sessions.
                </p>
              </div>

              <div className="review-toolbar">
                {pending > 0 && (
                  <ConfirmButton
                    disabled={busy}
                    className="button button-primary"
                    message="Approve all eligible questions in this document? Questions with missing information, invalid choices, or invalid answers will still need review."
                    onConfirm={() => action(`/api/uploads/${id}/approve-bulk`)}
                  >
                    Bulk approve ({pending})
                  </ConfirmButton>
                )}
                <button
                  className="button button-secondary"
                  type="button"
                  disabled={busy}
                  onClick={() => void action(`/api/uploads/${id}/items`)}
                >
                  Add question
                </button>
              </div>
            </div>

            {(detail.items ?? []).length ? (
              detail.items?.map((item, index) => (
                <QuestionReviewCard
                  key={item.id}
                  {...item}
                  index={index}
                  onSaved={onSaved}
                />
              ))
            ) : (
              <div className="empty-state compact">
                <strong>No questions found</strong>
                <p>You can still add questions from this document manually.</p>
              </div>
            )}
          </section>}
        </>
      ) : null}
    </>
  );
}
