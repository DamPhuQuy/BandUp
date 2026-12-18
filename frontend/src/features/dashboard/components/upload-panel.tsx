import { useState, type FormEvent } from 'react';

export function UploadPanel({
  maxMb,
  busy,
  onUpload,
}: {
  maxMb: number | null;
  busy: boolean;
  onUpload: (event: FormEvent<HTMLFormElement>) => Promise<void>;
}) {
  const [selectedFileName, setSelectedFileName] = useState('');

  return (
    <section className="panel upload-panel">
      <div className="panel-heading">
        <div>
          <div className="eyebrow">BẮT ĐẦU TỪ TÀI LIỆU CỦA BẠN</div>
          <h2>Tải đề lên</h2>
        </div>
      </div>

      <form className="upload-form" onSubmit={(event) => void onUpload(event)}>
        <label className="dropzone" htmlFor="exam-file">
          <strong>{selectedFileName || 'Chọn một file để tải lên'}</strong>
          <span>PDF, DOCX, PNG hoặc JPEG{maxMb !== null && ` · tối đa ${maxMb} MB`}</span>
          <input
            id="exam-file"
            type="file"
            name="file"
            accept=".pdf,.docx,.png,.jpg,.jpeg,application/pdf,image/png,image/jpeg"
            onChange={(event) =>
              setSelectedFileName(event.currentTarget.files?.[0]?.name ?? '')
            }
            required
          />
        </label>

        <label className="title-field">
          Tên đề <span className="optional">không bắt buộc</span>
          <input
            type="text"
            name="title"
            maxLength={120}
            placeholder="Ví dụ: Reading practice · tuần 1"
          />
        </label>

        <label className="privacy-consent">
          <input type="checkbox" name="allow_ai_processing" value="yes" required />
          <span>
            Tôi đồng ý gửi nội dung tài liệu đến OpenAI để phân tích; nếu OpenAI lỗi, Gemini có thể nhận cùng tài liệu làm dự phòng.
          </span>
        </label>

        <button className="button button-primary" type="submit" disabled={busy}>
          {busy ? 'Đang tải file…' : 'Tải lên và phân tích'}{' '}
          <span aria-hidden="true">→</span>
        </button>
      </form>

      <p className="fine-print">
        File gốc được giữ trong vùng lưu trữ riêng; chỉ bản phân tích được gửi đến API đã cấu hình. Xem lại preview trước khi lưu cấu trúc vào thư viện.
      </p>
    </section>
  );
}
