import { useState } from 'react';
import { apiFile, messageOf } from '../../../api/client';
import { ErrorAlert } from '../../../components/layout';
import type { UploadRecord } from '../../../types/upload.types';

export function SourceDownloadButton({ upload }: { upload: UploadRecord }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function download() {
    setBusy(true);
    setError('');
    try {
      const file = await apiFile(`/api/uploads/${encodeURIComponent(upload.id)}/source`);
      const link = document.createElement('a');
      link.download = upload.original_name;
      link.href = URL.createObjectURL(file);
      try {
        link.click();
      } finally {
        window.setTimeout(() => URL.revokeObjectURL(link.href), 0);
      }
    } catch (reason) {
      setError(messageOf(reason));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button className="button button-secondary" type="button" disabled={busy} onClick={download}>
        {busy ? 'Downloading…' : 'Download original file'}
      </button>
      {error && <ErrorAlert>{error}</ErrorAlert>}
    </>
  );
}
