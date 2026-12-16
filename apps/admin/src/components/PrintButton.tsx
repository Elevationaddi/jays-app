'use client';

/** Opens the browser's print dialog, where the document can also be saved as a PDF. */
export function PrintButton({ label }: { label: string }) {
  return (
    <button type="button" className="btn secondary compact no-print" onClick={() => window.print()}>
      {label}
    </button>
  );
}
