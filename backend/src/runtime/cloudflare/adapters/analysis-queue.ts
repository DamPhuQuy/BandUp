import type { AnalysisQueuePort } from '#features/uploads/ports/upload-ports.js';
import type { AnalysisMessage, QueueProducer } from '#runtime/cloudflare/bindings.js';

export class CloudflareAnalysisQueue implements AnalysisQueuePort {
  constructor(
    private readonly queue: QueueProducer<AnalysisMessage>,
  ) {}

  async enqueue(uploadId: string, attemptId: string): Promise<void> {
    await this.queue.send({ uploadId, attemptId });
  }
}
