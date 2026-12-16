import type { TaxDocument } from '@jays/contracts';
import { t, type Locale, type MessageKey } from '@jays/i18n';

const money = (fils: number, locale: Locale) =>
  new Intl.NumberFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
    style: 'currency',
    currency: 'AED',
  }).format(fils / 100);

/** The title a document carries: tax invoice only when the issuer was VAT registered (D4). */
export function documentTitle(locale: Locale, d: Pick<TaxDocument, 'kind' | 'taxDocument'>) {
  const credit = d.kind.endsWith('credit_note');
  const key = credit
    ? d.taxDocument
      ? 'tax.title.taxCreditNote'
      : 'tax.title.creditNote'
    : d.taxDocument
      ? 'tax.title.taxInvoice'
      : d.kind === 'service_fee_receipt'
        ? 'tax.title.receipt'
        : 'tax.title.invoice';
  return t(locale, key as MessageKey);
}

/** A printable invoice or credit note. Drafts say so until the tax rules are approved. */
export function TaxDocumentView({ doc, locale }: { doc: TaxDocument; locale: Locale }) {
  const tr = (key: MessageKey, vars?: Record<string, string | number>) => t(locale, key, vars);
  const date = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
    dateStyle: 'long',
    timeZone: 'Asia/Dubai',
  }).format(new Date(doc.issuedAt));
  const party = (p: TaxDocument['seller']) => (
    <>
      <strong>{p.name[locale]}</strong>
      {p.address ? <div className="ltr">{p.address}</div> : null}
      {p.email ? <div className="ltr">{p.email}</div> : null}
      {p.trn ? <div>{tr('tax.trn', { trn: p.trn })}</div> : null}
    </>
  );
  const issuedBy = tr(
    doc.issuer === 'business'
      ? 'tax.issuedBySeller'
      : doc.kind.startsWith('service_fee')
        ? 'tax.issuedByPlatformServiceFee'
        : 'tax.issuedByPlatform',
  );
  return (
    <>
      {!doc.rulesApproved ? (
        <div className="status-banner warm" role="note">
          {tr('tax.draftBanner')}
        </div>
      ) : null}
      <article className="panel tax-doc">
        <header className="tax-doc-head">
          <div>{party(doc.seller)}</div>
          <div className="tax-doc-title">
            <strong>{documentTitle(locale, doc)}</strong>
            <div className="ltr">{doc.number}</div>
            <div className="muted">{date}</div>
            {doc.credits ? (
              <div className="muted">{tr('tax.credits', { number: doc.credits.number })}</div>
            ) : null}
          </div>
        </header>
        <section className="tax-doc-party">
          <div className="kpi-label">{tr('tax.to')}</div>
          {party(doc.buyer)}
        </section>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{tr('tax.description')}</th>
                <th>{tr('tax.qty')}</th>
                <th>{tr('tax.vatRate')}</th>
                <th>{tr('tax.vat')}</th>
                <th className="num">{tr('tax.lineTotal')}</th>
              </tr>
            </thead>
            <tbody>
              {doc.lines.map((l, i) => (
                <tr key={i}>
                  <td>{l.description[locale]}</td>
                  <td>{l.qty}</td>
                  <td>
                    <bdi>{(l.vatRateBps / 100).toFixed(2)}%</bdi>
                  </td>
                  <td>{money(l.vatFils, locale)}</td>
                  <td className="num">{money(l.totalFils, locale)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <dl className="amount-rows tax-doc-totals">
          <div className="quiet">
            <dt>{tr('tax.net')}</dt>
            <dd>{money(doc.netFils, locale)}</dd>
          </div>
          <div className="quiet">
            <dt>{tr('tax.vat')}</dt>
            <dd>{money(doc.vatFils, locale)}</dd>
          </div>
          <div className="total">
            <dt>{tr('tax.total')}</dt>
            <dd>{money(doc.totalFils, locale)}</dd>
          </div>
        </dl>
        <p className="muted tax-doc-note">
          {issuedBy}
          {doc.issuer === 'business' ? ` ${tr('tax.intermediaryNote')}` : ''}
        </p>
      </article>
    </>
  );
}
