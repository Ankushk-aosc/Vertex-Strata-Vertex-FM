export class ProviderError extends Error {
  constructor(
    readonly reason: 'unavailable' | 'timeout' | 'http_error' | 'malformed',
    message: string,
  ) {
    super(message);
  }
}
