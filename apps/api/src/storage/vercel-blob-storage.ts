import { HttpStatus } from '@nestjs/common';
import { BlobNotFoundError, del, get, head, put } from '@vercel/blob';
import { ApiError } from '../common/error.filter.js';
import { type StorageClaims, UrlSigner } from './signed-urls.js';
import {
  OBJECT_KEY,
  type ObjectStorage,
  type SignedDownload,
  type SignedUpload,
  type StoredObject,
} from './storage.js';

/**
 * Vercel serverless functions refuse request bodies above 4.5 MB, and uploads to this adapter pass
 * through the API. 4 MB leaves room for headers. Larger files are refused before upload starts.
 */
export const VERCEL_BLOB_UPLOAD_LIMIT_BYTES = 4 * 1024 * 1024;

/** The subset of `@vercel/blob` this adapter uses, so tests can replace it. */
export interface BlobClient {
  put: typeof put;
  head: typeof head;
  get: typeof get;
  del: typeof del;
}

export class BlobUnavailableError extends Error {
  constructor(cause?: unknown) {
    super('blob storage unavailable', { cause });
    this.name = 'BlobUnavailableError';
  }
}

/**
 * Vercel Blob **private** store (ADR-0041): part of the founder's existing Vercel plan, so no
 * other storage account is needed. Every read and write needs the store's read-write token, which
 * only the API holds. Clients never see a Blob URL:
 *
 * - Uploads go to the API's own signed upload URL (one object, one type, a maximum size, an
 *   expiry), and the API writes the bytes to Blob. Because uploads pass through a function, files
 *   are limited to 4 MB.
 * - Downloads go through the API's signed URLs too; the API reads the private blob and streams it.
 * - The API checks every stored object afterwards (real type, size, image shape, malware) and
 *   deletes anything that fails, exactly as with the other adapters.
 */
export class VercelBlobObjectStorage implements ObjectStorage {
  readonly name = 'vercel-blob' as const;
  readonly acceptsApiUploads = true;
  private readonly signer: UrlSigner;

  constructor(
    private readonly token: string,
    signingSecret: string,
    apiPublicUrl: string,
    private readonly client: BlobClient = { put, head, get, del },
  ) {
    this.signer = new UrlSigner(signingSecret, apiPublicUrl);
  }

  private path(key: string): string {
    if (!OBJECT_KEY.test(key)) throw new Error('invalid object key');
    return key;
  }

  verify(token: string, now: Date): StorageClaims | null {
    return this.signer.verify(token, now);
  }

  async signUpload(
    key: string,
    options: { contentType: string; maxBytes: number; expiresAt: Date },
  ): Promise<SignedUpload> {
    this.path(key);
    if (options.maxBytes > VERCEL_BLOB_UPLOAD_LIMIT_BYTES) {
      throw new ApiError(
        HttpStatus.PAYLOAD_TOO_LARGE,
        'FILE_TOO_LARGE',
        'Files can be at most 4 MB in this environment.',
      );
    }
    const url = this.signer.sign({
      k: key,
      m: 'PUT',
      e: Math.floor(options.expiresAt.getTime() / 1000),
      ct: options.contentType,
      max: options.maxBytes,
    });
    return {
      url,
      method: 'PUT',
      headers: { 'content-type': options.contentType },
      expiresAt: options.expiresAt,
    };
  }

  signDownload(
    key: string,
    options: { expiresAt: Date; fileName?: string; disposition: 'inline' | 'attachment' },
  ): SignedDownload {
    this.path(key);
    const claims: StorageClaims = {
      k: key,
      m: 'GET',
      e: Math.floor(options.expiresAt.getTime() / 1000),
      d: options.disposition,
    };
    if (options.fileName) claims.fn = options.fileName;
    return { url: this.signer.sign(claims), expiresAt: options.expiresAt };
  }

  /** Private blobs have no public URL, so a direct download is the API's signed URL as well. */
  async signDirectDownload(
    key: string,
    options: { expiresAt: Date; fileName?: string; disposition: 'inline' | 'attachment' },
  ): Promise<SignedDownload> {
    return this.signDownload(key, options);
  }

  async head(key: string): Promise<StoredObject | null> {
    try {
      const info = await this.client.head(this.path(key), { token: this.token });
      return { size: info.size, contentType: info.contentType };
    } catch (error) {
      if (isNotFound(error)) return null;
      throw new BlobUnavailableError(error);
    }
  }

  async read(key: string, maxBytes: number): Promise<Buffer> {
    let result: Awaited<ReturnType<typeof get>>;
    try {
      result = await this.client.get(this.path(key), {
        access: 'private',
        token: this.token,
        useCache: false,
      });
    } catch (error) {
      throw new BlobUnavailableError(error);
    }
    if (!result || result.statusCode !== 200) throw new Error('object not found');
    // Read at most maxBytes + 1 bytes, so callers can detect an oversize object cheaply.
    const reader = result.stream.getReader();
    const chunks: Buffer[] = [];
    let size = 0;
    try {
      while (size <= maxBytes) {
        const { done, value } = await reader.read();
        if (done) break;
        chunks.push(Buffer.from(value));
        size += value.length;
      }
    } finally {
      await reader.cancel().catch(() => undefined);
    }
    return Buffer.concat(chunks).subarray(0, maxBytes + 1);
  }

  async put(key: string, bytes: Uint8Array, contentType: string): Promise<void> {
    try {
      await this.client.put(this.path(key), Buffer.from(bytes), {
        access: 'private',
        token: this.token,
        contentType,
        addRandomSuffix: false,
        allowOverwrite: true,
      });
    } catch (error) {
      throw new BlobUnavailableError(error);
    }
  }

  async delete(key: string): Promise<void> {
    try {
      await this.client.del(this.path(key), { token: this.token });
    } catch (error) {
      if (isNotFound(error)) return;
      throw new BlobUnavailableError(error);
    }
  }
}

function isNotFound(error: unknown): boolean {
  return error instanceof BlobNotFoundError;
}
