import { ConfirmButton } from '../../../components/layout';
import type { UploadRecord } from '../../../types/upload.types';

export function PreviewRecovery({
  upload,
  reason,
  onAction,
}: {
  upload: UploadRecord;
  reason: string;
  onAction: (path: string, method?: string) => Promise<void>;
}) {
  return (
    <section className="panel">
      <div className="eyebrow">PREVIEW CẦN TẠO LẠI</div>
      <h1>Preview không khả dụng</h1>
      <p>{reason}</p>
      <div className="detail-actions">
        <ConfirmButton
          className="button button-primary"
          message="Bỏ preview hiện tại và gửi lại tài liệu đến OpenAI; Gemini sẽ được thử nếu OpenAI lỗi?"
          onConfirm={() => onAction(`/api/uploads/${upload.id}/retry-preview`)}
        >
          Phân tích lại
        </ConfirmButton>
        <ConfirmButton
          className="button button-danger"
          message="Xoá đề này và preview hiện tại?"
          onConfirm={() => onAction(`/api/uploads/${upload.id}`, 'DELETE')}
        >
          Xoá đề
        </ConfirmButton>
      </div>
    </section>
  );
}
