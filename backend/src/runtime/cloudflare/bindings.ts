import type { R2BucketBinding } from '../../features/uploads/adapters/cloudflare/r2-types.js';

export interface D1Result<Row = Record<string, unknown>> {
  success: boolean;
  results?: Row[];
  meta: {
    changes: number;
    last_row_id?: number;
  };
}

export interface D1PreparedStatement {
  bind(...values: unknown[]): D1PreparedStatement;
  first<Row = Record<string, unknown>>(
    columnName?: string,
  ): Promise<Row | null>;
  all<Row = Record<string, unknown>>(): Promise<D1Result<Row>>;
  run<Row = Record<string, unknown>>(): Promise<D1Result<Row>>;
}

export interface D1Database {
  prepare(sql: string): D1PreparedStatement;
  batch<Row = Record<string, unknown>>(
    statements: D1PreparedStatement[],
  ): Promise<D1Result<Row>[]>;
}

export interface QueueProducer<Message> {
  send(message: Message): Promise<unknown>;
}

export interface QueueMessage<Message> {
  body: Message;
  ack(): void;
  retry(options?: { delaySeconds?: number }): void;
}

export interface QueueBatch<Message> {
  messages: readonly QueueMessage<Message>[];
}

export interface CloudflareEnv {
  DB: D1Database;
  UPLOADS: R2BucketBinding;
  PREVIEWS: R2BucketBinding;
  ANALYSIS_QUEUE: QueueProducer<AnalysisMessage>;
  ASSETS?: {
    fetch(request: Request): Promise<Response>;
  };
  OPENAI_API_KEY?: string;
  GEMINI_API_KEY?: string;
  JWT_SECRET?: string;
  OPENAI_MODEL?: string;
  GEMINI_MODEL?: string;
  LP_MAX_UPLOAD_MB?: string;
  LP_SESSION_HOURS?: string;
  LP_SECURE_COOKIES?: string;
}

export interface AnalysisMessage {
  uploadId: string;
  attemptId: string;
}
