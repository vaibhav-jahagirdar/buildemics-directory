import axios from 'axios';

type ErrorPayload = { error?: string; code?: string; requestId?: string };

export class ApiError extends Error {
  constructor(
    message: string,
    readonly status?: number,
    readonly code?: string,
    readonly requestId?: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export const api = axios.create({
  baseURL: '/api',
  withCredentials: true,
  allowAbsoluteUrls: false,
});

api.interceptors.response.use(undefined, (error: unknown) => {
  if (!axios.isAxiosError<ErrorPayload>(error) || axios.isCancel(error)) throw error;
  const payload = error.response?.data;
  throw new ApiError(
    typeof payload?.error === 'string' ? payload.error : 'Could not complete the request. Please try again.',
    error.response?.status,
    payload?.code,
    payload?.requestId,
  );
});

export async function allowSignedOut<T>(request: Promise<{ data: T }>): Promise<T | null> {
  try {
    return (await request).data;
  } catch (error) {
    if (error instanceof ApiError && error.status === 401) return null;
    throw error;
  }
}
