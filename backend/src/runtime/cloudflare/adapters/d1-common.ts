import type { D1Database, D1PreparedStatement } from '#runtime/cloudflare/bindings.js';

export type Row = Record<string, unknown>;

export function isoNow(): string {
  return new Date().toISOString().replace(/\.\d{3}Z$/, '+00:00');
}

export function parseJson(value: unknown): unknown {
  if (typeof value !== 'string') return value ?? null;

  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

export class D1Executor {
  constructor(public readonly database: D1Database) {}

  statement(sql: string, ...values: unknown[]): D1PreparedStatement {
    return this.database.prepare(sql).bind(...values);
  }

  async run(sql: string, ...values: unknown[]) {
    return this.statement(sql, ...values).run();
  }

  async first<Value>(sql: string, ...values: unknown[]): Promise<Value | null> {
    return this.statement(sql, ...values).first<Value>();
  }

  async all<Value>(sql: string, ...values: unknown[]): Promise<Value[]> {
    const result = await this.statement(sql, ...values).all<Value>();
    return result.results ?? [];
  }
}
