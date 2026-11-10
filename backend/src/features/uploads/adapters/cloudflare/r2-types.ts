export interface R2ObjectBody {
  arrayBuffer(): Promise<ArrayBuffer>;
}

export interface R2BucketBinding {
  put(
    key: string,
    value: ArrayBuffer | ArrayBufferView | string | ReadableStream,
    options?: Record<string, unknown>,
  ): Promise<unknown>;

  get(key: string): Promise<R2ObjectBody | null>;

  delete(key: string | string[]): Promise<void>;
}
