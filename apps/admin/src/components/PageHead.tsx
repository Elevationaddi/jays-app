import Link from 'next/link';
import type { ReactNode } from 'react';

/**
 * The JOIE page header (approved admin prototypes): optional back link, serif title, a muted
 * subtitle and actions at the end of the title row.
 */
export function PageHead({
  title,
  subtitle,
  actions,
  back,
}: {
  title: ReactNode;
  subtitle?: ReactNode;
  actions?: ReactNode;
  back?: { href: string; label: string };
}) {
  return (
    <>
      {back ? (
        <p className="back-row">
          <Link href={back.href}>
            <span className="chev prev" aria-hidden="true" />
            {back.label}
          </Link>
        </p>
      ) : null}
      <div className="page-head">
        <div>
          <h1>{title}</h1>
          {subtitle ? <p className="muted">{subtitle}</p> : null}
        </div>
        {actions ? <div className="page-actions">{actions}</div> : null}
      </div>
    </>
  );
}
