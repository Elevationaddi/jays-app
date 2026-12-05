import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import type { ReactNode } from 'react';
import '@jays/ui/demo.css';
import { portalEnabled } from '../../lib/demo-portal';

export const metadata: Metadata = {
  title: 'JOIE demo portal (staging)',
  robots: { index: false, follow: false },
};

/** Staging-only (ADR-0050): every portal page answers 404 unless the portal is enabled. */
export default function DemoPortalLayout({ children }: { children: ReactNode }) {
  if (!portalEnabled()) notFound();
  return <main className="demo-portal">{children}</main>;
}
