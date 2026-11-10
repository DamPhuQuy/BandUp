export class AppError extends Error {
  constructor(
    message: string,
    readonly status: number = 400,
    readonly code: string = 'request_failed',
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export class ProviderFailure extends Error {
  constructor(readonly code: string) {
    super(code);
    this.name = 'ProviderFailure';
  }
}
