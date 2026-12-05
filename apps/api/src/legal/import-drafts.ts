import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Db } from '@jays/db';
import { LEGAL_DOCUMENT_KINDS } from '@jays/domain';

function read(root: string, kind: string, locale: 'en' | 'ar') {
  const text = readFileSync(join(root, `${kind}.${locale}.md`), 'utf8').trim();
  const [first, ...rest] = text.split('\n');
  if (!first?.startsWith('# ')) throw new Error(`${kind}.${locale}.md must start with a # title`);
  return { title: first.slice(2).trim(), body: rest.join('\n').trim() };
}

/**
 * Loads the draft legal documents (docs/legal/drafts) as version 1 for kinds that have no version
 * yet; with `publish` they are also published. Callers refuse publishing in production before the
 * legal review (ADR-0028). Returns one line per kind for the log.
 */
export async function importLegalDrafts(db: Db, root: string, publish: boolean): Promise<string[]> {
  const lines: string[] = [];
  for (const kind of LEGAL_DOCUMENT_KINDS) {
    const exists = await db
      .selectFrom('legal_documents')
      .select('id')
      .where('kind', '=', kind)
      .executeTakeFirst();
    if (exists) {
      lines.push(`${kind}: already has versions, skipped`);
      continue;
    }
    const en = read(root, kind, 'en');
    const ar = read(root, kind, 'ar');
    const now = new Date();
    await db
      .insertInto('legal_documents')
      .values({
        kind,
        version: 1,
        title: JSON.stringify({ en: en.title, ar: ar.title }),
        body: JSON.stringify({ en: en.body, ar: ar.body }),
        summary_of_changes: 'First draft for legal review.',
        ...(publish ? { status: 'published', effective_at: now, published_at: now } : {}),
      })
      .execute();
    lines.push(`${kind}: version 1 ${publish ? 'published (draft for legal review)' : 'drafted'}`);
  }
  return lines;
}
