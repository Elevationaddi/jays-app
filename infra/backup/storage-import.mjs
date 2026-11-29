#!/usr/bin/env node
// Restores a decrypted storage export (NDJSON from storage-export.mjs) from stdin. Every file's
// SHA-256 is checked. Without --upload it only verifies and counts (the restore test); with
// --upload it writes each file back to the private Vercel Blob store named by
// BLOB_READ_WRITE_TOKEN, which must be a NEW, empty store (it refuses to overwrite).
//
//   age --decrypt -i key.txt media-....ndjson.age | node storage-import.mjs [--upload]
import { createHash } from 'node:crypto';
import { createInterface } from 'node:readline';

const upload = process.argv.includes('--upload');
let put;
let head;
if (upload) {
  ({ put, head } = await import('@vercel/blob'));
  if (!process.env.BLOB_READ_WRITE_TOKEN) {
    console.error('BLOB_READ_WRITE_TOKEN is required with --upload');
    process.exit(2);
  }
}
const token = process.env.BLOB_READ_WRITE_TOKEN;
let count = 0;
for await (const line of createInterface({ input: process.stdin, crlfDelay: Infinity })) {
  if (!line.trim()) continue;
  const entry = JSON.parse(line);
  const buffer = Buffer.from(entry.data, 'base64');
  const digest = createHash('sha256').update(buffer).digest('hex');
  if (buffer.length !== entry.size || digest !== entry.sha256) {
    console.error(`integrity check failed for ${entry.pathname}`);
    process.exit(1);
  }
  if (upload) {
    const exists = await head(entry.pathname, { token }).catch(() => null);
    if (exists) {
      console.error(`refusing to overwrite ${entry.pathname}: restore into an empty store`);
      process.exit(1);
    }
    await put(entry.pathname, buffer, {
      access: 'private',
      contentType: entry.contentType,
      addRandomSuffix: false,
      token,
    });
  }
  count += 1;
}
console.error(`${upload ? 'restored' : 'verified'} ${count} files`);
