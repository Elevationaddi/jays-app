#!/usr/bin/env node
// Streams every object under one prefix of the private Vercel Blob store to stdout as NDJSON
// (one line per file: pathname, content type, size, SHA-256, base64 bytes). Pipe it straight into
// `age --encrypt` so no readable copy touches the disk (storage-backup.sh does this). ADR-0041.
//
//   BLOB_READ_WRITE_TOKEN   the store's token (an encrypted Actions secret; never a file)
//   usage: node storage-export.mjs <prefix>      e.g. media/  or  private/
//
// Requires @vercel/blob (installed by the workflow at a pinned version).
import { createHash } from 'node:crypto';
import { get, list } from '@vercel/blob';

const prefix = process.argv[2];
if (prefix !== 'media/' && prefix !== 'private/') {
  console.error('usage: storage-export.mjs media/|private/');
  process.exit(2);
}
const token = process.env.BLOB_READ_WRITE_TOKEN;
if (!token) {
  console.error('BLOB_READ_WRITE_TOKEN is required');
  process.exit(2);
}

const write = (line) =>
  new Promise((resolve, reject) =>
    process.stdout.write(`${line}\n`, (error) => (error ? reject(error) : resolve())),
  );

let cursor;
let count = 0;
let bytes = 0;
do {
  const page = await list({ prefix, cursor, limit: 1000, token });
  for (const blob of page.blobs) {
    const result = await get(blob.pathname, { access: 'private', token });
    if (!result || result.statusCode !== 200) throw new Error(`could not read ${blob.pathname}`);
    const buffer = Buffer.from(await new Response(result.stream).arrayBuffer());
    if (buffer.length !== blob.size) throw new Error(`size mismatch for ${blob.pathname}`);
    await write(
      JSON.stringify({
        pathname: blob.pathname,
        contentType: result.blob.contentType,
        size: buffer.length,
        sha256: createHash('sha256').update(buffer).digest('hex'),
        data: buffer.toString('base64'),
      }),
    );
    count += 1;
    bytes += buffer.length;
  }
  cursor = page.hasMore ? page.cursor : undefined;
} while (cursor);
console.error(`exported ${count} files (${bytes} bytes) under ${prefix}`);
