import { ProviderFailure } from '../../../shared/errors.js';
import type { PreviewEnvelope } from '../../../shared/domain/types.js';
import type {
  DocumentAnalyzer,
  StoragePort,
  UploadRepository,
  UploadRow,
} from '../ports/upload-ports.js';
import { ANALYSIS_VERSION } from './upload-service.js';

const ANALYSIS_LEASE_SECONDS = 15 * 60;

export type AnalysisProcessResult = 'processed' | 'busy' | 'stale';

export class UploadAnalysisService {
  constructor(
    private readonly repository: UploadRepository,
    private readonly storage: StoragePort,
    private readonly analyzer: DocumentAnalyzer,
  ) {}

  async process(
    uploadId: string,
    attemptId: string,
  ): Promise<AnalysisProcessResult> {
    const now = Math.floor(Date.now() / 1000);
    const claim = await this.repository.claimAnalysis(
      uploadId,
      attemptId,
      now,
      now + ANALYSIS_LEASE_SECONDS,
    );

    if (claim.status === 'busy') return 'busy';
    if (claim.status === 'stale') return 'stale';

    await this.storage.deletePreview(
      claim.upload.user_id,
      uploadId,
    ).catch(() => undefined);

    try {
      await this.processAndStorePreview(
        uploadId,
        attemptId,
        claim.upload,
      );
    } catch (error) {
      await this.markFailed(
        uploadId,
        attemptId,
        claim.upload.user_id,
        error,
      );
    }

    return 'processed';
  }

  private async processAndStorePreview(
    uploadId: string,
    attemptId: string,
    upload: UploadRow,
  ): Promise<void> {
    const payload = await this.storage.readUpload(upload.stored_path);
    if (!payload) {
      await this.repository.setUploadStatus(
        uploadId,
        'failed',
        {
          errorCode: 'source_missing',
          attemptId,
        },
      );
      return;
    }

    const result = await this.analyzer.analyze(
      payload,
      upload.original_name,
      upload.media_type,
    );

    const currentUpload = await this.repository.getUploadForWorker(uploadId);
    if (!currentUpload || currentUpload.analysis_attempt_id !== attemptId) {
      return;
    }

    const preview: PreviewEnvelope = {
      provider: result.provider,
      model: result.model,
      analysis_version: ANALYSIS_VERSION,
      extraction: result.extraction,
    };

    await this.storage.writePreview(upload.user_id, uploadId, preview);

    const changed = await this.repository.setUploadStatus(
      uploadId,
      'needs_review',
      {
        analysisMethod: `${result.provider}:${result.model}`,
        analysisVersion: ANALYSIS_VERSION,
        errorCode: null,
        previewPending: true,
        attemptId,
      },
    );

    if (!changed) {
      await this.storage.deletePreview(upload.user_id, uploadId);
    }
  }

  private async markFailed(
    uploadId: string,
    attemptId: string,
    userId: string,
    error: unknown,
  ): Promise<void> {
    await this.storage.deletePreview(userId, uploadId).catch(() => undefined);

    const code = error instanceof ProviderFailure
      ? 'llm_unavailable'
      : error instanceof Error && error.message === 'preview_too_large'
      ? 'preview_too_large'
      : 'analysis_failed';

    await this.repository.setUploadStatus(
      uploadId,
      'failed',
      {
        errorCode: code,
        previewPending: false,
        attemptId,
      },
    );

    console.warn('document analysis failed', { uploadId, code });
  }
}
