import type { NextFunction, Request, RequestHandler, Response } from 'express';

export function asyncHandler<
  Params = Request['params'],
  ResponseBody = unknown,
  RequestBody = unknown,
  Query = Request['query'],
  Locals extends Record<string, unknown> = Record<string, unknown>,
>(handler: (
  req: Request<Params, ResponseBody, RequestBody, Query, Locals>,
  res: Response<ResponseBody, Locals>,
  next: NextFunction,
) => unknown): RequestHandler<Params, ResponseBody, RequestBody, Query, Locals> {
  return (req, res, next) => {
    void Promise.resolve().then(() => handler(req, res, next)).catch((error: unknown) => {
      next(error instanceof Error ? error : new Error('Request handler failed.', { cause: error }));
    });
  };
}
