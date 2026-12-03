import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client, S3ServiceException } from '@aws-sdk/client-s3';
import { z } from 'zod';
import { ApiError } from '../api-error.js';
import { readR2Config } from './config.js';
import type { R2Config } from './config.js';

export interface UploadRef {
  userId: string;
  uploadId: string;
}

const uploadRef = z.object({ userId: z.uuid(), uploadId: z.uuid() });

export function privateUploadKey(ref: UploadRef): string {
  const { userId, uploadId } = uploadRef.parse(ref);
  return `buildemics/private/uploads/${userId.toLowerCase()}/${uploadId.toLowerCase()}`;
}

export function createR2Uploads(config: R2Config) {
  const client = new S3Client({
    endpoint: config.endpoint,
    region: config.region,
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
    forcePathStyle: true,
    maxAttempts: 2,
    requestChecksumCalculation: 'WHEN_REQUIRED',
    responseChecksumValidation: 'WHEN_REQUIRED',
  });

  function object(ref: UploadRef) {
    return { Bucket: config.bucket, Key: privateUploadKey(ref) };
  }

  async function request<T>(send: (signal: AbortSignal) => Promise<T>): Promise<T> {
    try {
      return await send(AbortSignal.timeout(15000));
    } catch (error) {
      if (error instanceof S3ServiceException &&
          (error.name === 'NoSuchKey' || error.name === 'NotFound' ||
           (error.$metadata.httpStatusCode === 404 && error.name === '404'))) {
        throw new ApiError('NOT_FOUND', 'Upload was not found.');
      }
      throw new ApiError('DEPENDENCY_UNAVAILABLE', 'Upload storage is temporarily unavailable. Please try again.');
    }
  }

  return {
    async put(ref: UploadRef, bytes: Uint8Array, contentType: string): Promise<void> {
      const command = new PutObjectCommand({
        ...object(ref), Body: bytes, ContentType: contentType, CacheControl: 'private, no-store',
      });
      await request((abortSignal) => client.send(command, { abortSignal }));
    },
    async get(ref: UploadRef) {
      const command = new GetObjectCommand(object(ref));
      return request((abortSignal) => client.send(command, { abortSignal }));
    },
    async remove(ref: UploadRef): Promise<void> {
      const command = new DeleteObjectCommand(object(ref));
      await request((abortSignal) => client.send(command, { abortSignal }));
    },
  };
}

let uploads: ReturnType<typeof createR2Uploads> | undefined;

export function getR2Uploads() {
  uploads ??= createR2Uploads(readR2Config());
  return uploads;
}
