const errorTypes = {
  BAD_REQUEST: [400, 'Invalid request.'],
  INVALID_JSON: [400, 'Malformed JSON.'],
  VALIDATION_ERROR: [400, 'Request validation failed.'],
  AUTH_REQUIRED: [401, 'Sign in to continue.'],
  FORBIDDEN: [403, 'You do not have access to this action.'],
  NOT_FOUND: [404, 'Route not found.'],
  CONFLICT: [409, 'This record conflicts with existing data.'],
  PAYLOAD_TOO_LARGE: [413, 'Request body is too large.'],
  UNSUPPORTED_MEDIA_TYPE: [415, 'Request body encoding or charset is not supported.'],
  RATE_LIMITED: [429, 'Try again later.'],
  AUTH_UNAVAILABLE: [503, 'Sign-in is temporarily unavailable.'],
  DEPENDENCY_UNAVAILABLE: [503, 'A required service is temporarily unavailable. Please try again.'],
  TRANSACTION_RETRY: [503, 'This update could not finish. Please try again.'],
  INTERNAL_ERROR: [500, 'Request failed.'],
  PREVIOUS_RESPONSE_UNAVAILABLE: [502, 'The previous AI response is unavailable.'],
  PROVIDER_REJECTED: [502, 'The generation service rejected the request.'],
} as const;

type ErrorCode = keyof typeof errorTypes;

export class ApiError extends Error {
  readonly status: number;

  constructor(readonly code: ErrorCode, message?: string) {
    const [status, defaultMessage] = errorTypes[code];
    super(message ?? defaultMessage);
    this.status = status;
  }
}
