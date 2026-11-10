import type {
  AnalysisQueuePort,
  UploadRepository,
} from '../../../features/uploads/ports/upload-ports.js';
import type {
  UploadAnalysisService,
} from '../../../features/uploads/use-cases/upload-analysis-service.js';

export class NodeAnalysisQueue implements AnalysisQueuePort {
  private readonly pending: Array<{ uploadId: string; attemptId: string }> = [];
  private readonly known = new Set<string>();
  private readonly idleWaiters: Array<() => void> = [];
  private running = false;

  constructor(
    private readonly analysis: UploadAnalysisService,
    private readonly repository: UploadRepository,
  ) {}

  async start(): Promise<void> {
    const now = Math.floor(Date.now() / 1000);
    const jobs = await this.repository.listRecoverableAnalysisJobs(now);

    for (const job of jobs) {
      this.enqueue(job.uploadId, job.attemptId);
    }
  }

  enqueue(uploadId: string, attemptId: string): void {
    const key = `${uploadId}:${attemptId}`;
    if (this.known.has(key)) return;

    this.known.add(key);
    this.pending.push({ uploadId, attemptId });
    void this.pump();
  }

  whenIdle(): Promise<void> {
    if (!this.running && this.pending.length === 0) {
      return Promise.resolve();
    }

    return new Promise((resolve) => this.idleWaiters.push(resolve));
  }

  private async pump(): Promise<void> {
    if (this.running) return;
    this.running = true;

    try {
      while (this.pending.length > 0) {
        const job = this.pending.shift();
        if (!job) continue;

        try {
          await this.analysis.process(job.uploadId, job.attemptId);
        } catch (error) {
          const name = error instanceof Error ? error.name : 'unknown';
          console.error('analysis queue failed', name);
        } finally {
          this.known.delete(`${job.uploadId}:${job.attemptId}`);
        }
      }
    } finally {
      this.running = false;

      if (this.pending.length > 0) {
        void this.pump();
      } else {
        this.idleWaiters.splice(0).forEach((resolve) => resolve());
      }
    }
  }
}
