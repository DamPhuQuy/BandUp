import { ConfirmButton } from '../../../components/layout';
import type { UploadRecord } from '../../../types/upload.types';

export function PreviewRecovery({
  upload,
  busy,
  reason,
  onAction,
}: {
  upload: UploadRecord;
  busy: boolean;
  reason: string;
  onAction: (path: string, method?: string) => Promise<void>;
}) {
  return (
    <section className="panel">
      <div className="eyebrow">NEW PREVIEW REQUIRED</div>
      <h1>Preview unavailable</h1>
      <p>{reason}</p>
      <div className="detail-actions">
        <ConfirmButton
          disabled={busy}
          className="button button-primary"
          message="Discard this preview and resend the document to OpenAI or Gemini for analysis?"
          onConfirm={() => onAction(`/api/uploads/${upload.id}/retry-preview`)}
        >
          Analyze again
        </ConfirmButton>
        <ConfirmButton
          disabled={busy}
          className="button button-danger"
          message="Delete this document and its preview?"
          onConfirm={() => onAction(`/api/uploads/${upload.id}`, 'DELETE')}
        >
          Delete document
        </ConfirmButton>
      </div>
    </section>
  );
}
