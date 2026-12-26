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
        <h2>Upload a document</h2>
      </div>

      <form className="upload-form" onSubmit={(event) => void onUpload(event)}>
        <label className="dropzone" htmlFor="exam-file">
          <svg aria-hidden="true" width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
            <path d="M12 16V3m-5 5 5-5 5 5M4 14v6h16v-6" />
          </svg>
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
          <span>Document title <span className="optional">optional</span></span>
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
          {busy ? 'Uploading…' : 'Upload and analyze'}
        </button>
      </form>
    </section>
  );
}
