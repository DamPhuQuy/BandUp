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
          <div className="eyebrow">ADD TO YOUR LIBRARY</div>
          <h2>Upload a document</h2>
        </div>
      </div>

      <form className="upload-form" onSubmit={(event) => void onUpload(event)}>
        <label className="dropzone" htmlFor="exam-file">
          <strong>{selectedFileName || 'Choose a file'}</strong>
          <span>PDF, DOCX, PNG or JPEG{maxMb !== null && ` · up to ${maxMb} MB`}</span>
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
          Document title <span className="optional">optional</span>
          <input
            type="text"
            name="title"
            maxLength={120}
            placeholder="Reading practice · Week 1"
          />
        </label>

        <label className="privacy-consent">
          <input
            type="checkbox"
            name="allow_ai_processing"
            value="yes"
            required
            aria-describedby="ai-processing-details"
          />
          <span>
            I agree to let Studywell send my entire file to OpenAI for analysis. If OpenAI is
            unavailable or the analysis fails, Studywell may send the contents to Gemini.
          </span>
        </label>

        <p className="fine-print" id="ai-processing-details">
          When Studywell uses Gemini, it sends the original PDF or image. For DOCX files,
          Gemini receives only the filename and extracted text. Studywell may automatically
          resend the document if an error occurs.
        </p>

        <button className="button button-primary" type="submit" disabled={busy}>
          {busy ? 'Uploading…' : 'Upload and analyze'}{' '}
          <span aria-hidden="true">→</span>
        </button>
      </form>
    </section>
  );
}
