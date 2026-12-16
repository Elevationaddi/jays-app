import Link from 'next/link';
import { ErrorAlert } from '../../../components/ErrorAlert';
import { TopBar } from '../../../components/TopBar';
import { translator } from '../../../lib/i18n';
import { createBusiness } from '../actions';

type Search = Promise<Record<string, string | undefined>>;

/** B-05: what the business will offer, as three choice cards (the prototype's layout). */
const OFFERS = [
  { value: 'shop', title: 'joie.newbiz.products', hint: 'joie.newbiz.shopHint' },
  { value: 'services', title: 'joie.newbiz.services', hint: 'joie.newbiz.servicesHint' },
  { value: 'both', title: 'joie.newbiz.both', hint: 'joie.newbiz.bothHint' },
] as const;

export default async function NewBusinessPage({ searchParams }: { searchParams: Search }) {
  const params = await searchParams;
  const { locale, tr } = await translator();
  return (
    <>
      <TopBar locale={locale} returnTo="/business/new" signedIn />
      <main className="page narrow wide-form">
        <h1>{tr('business.new.title')}</h1>
        <p className="muted">{tr('joie.newbiz.step')}</p>
        <ErrorAlert locale={locale} code={params['error']} />
        <form action={createBusiness}>
          <div className="field-pair">
            <div className="field">
              <label htmlFor="nameEn">{tr('business.new.nameEn')}</label>
              <input
                id="nameEn"
                name="nameEn"
                type="text"
                lang="en"
                dir="ltr"
                required
                minLength={2}
                maxLength={120}
              />
            </div>
            <div className="field">
              <label htmlFor="nameAr">{tr('business.new.nameAr')}</label>
              <input
                id="nameAr"
                name="nameAr"
                type="text"
                lang="ar"
                dir="rtl"
                required
                minLength={2}
                maxLength={120}
              />
            </div>
          </div>
          <fieldset className="choice-cards">
            <legend>{tr('business.new.modes')}</legend>
            {OFFERS.map((o, i) => (
              <label key={o.value} className="choice-card">
                <input type="radio" name="offer" value={o.value} defaultChecked={i === 0} />
                <strong>{tr(o.title)}</strong>
                <span>{tr(o.hint)}</span>
              </label>
            ))}
          </fieldset>
          <p className="hint">{tr('business.new.note')}</p>
          <div className="form-foot end">
            <Link className="btn secondary" href="/business/gateway">
              {tr('joie.newbiz.cancel')}
            </Link>
            <button className="btn" type="submit">
              {tr('joie.newbiz.continue')}
            </button>
          </div>
        </form>
      </main>
    </>
  );
}
