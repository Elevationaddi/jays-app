import type { CampaignView } from '@jays/contracts';
import { EMIRATE_CODES } from '@jays/domain';
import type { Locale, MessageKey } from '@jays/i18n';
import { ErrorAlert } from '../../../components/ErrorAlert';
import { PageHead } from '../../../components/PageHead';
import { Shell } from '../../../components/Shell';
import { requireAdmin } from '../../../lib/admin';
import { translator } from '../../../lib/i18n';
import { createCampaign, setCampaignStatus, updateCampaign } from '../marketplace-actions';

type Search = Promise<Record<string, string | undefined>>;
type Tr = (key: MessageKey, params?: Record<string, string | number>) => string;

const localInput = (iso: string) =>
  new Date(new Date(iso).getTime() + 4 * 3_600_000).toISOString().slice(0, 16);

/**
 * Platform campaigns (ADR-0042): a themed period (for example a seasonal week) that businesses
 * join with promotion codes they fund. The platform funds no discount itself: platform-funded
 * discounts need a tax adviser's review and a ledger design first (FOUNDER_DECISIONS.md).
 */
export default async function CampaignsPage({ searchParams }: { searchParams: Search }) {
  const params = await searchParams;
  const { locale, tr } = await translator();
  const { api, admin } = await requireAdmin('/admin/campaigns');
  if (!admin.capabilities.includes('promotions.manage')) {
    return (
      <Shell locale={locale} admin={admin} current="campaigns">
        <div className="alert error">{tr('admin.forbidden')}</div>
      </Shell>
    );
  }
  const list = await api.adminCampaigns();
  const now = new Date();
  return (
    <Shell locale={locale} admin={admin} current="campaigns">
      <PageHead title={tr('admin.campaigns.title')} />
      <p className="muted">{tr('admin.campaigns.intro')}</p>
      <ErrorAlert locale={locale} code={params['error']} />
      {params['saved'] ? (
        <div className="alert info" role="status">
          {tr('admin.campaigns.saved')}
        </div>
      ) : null}
      {list.items.length === 0 ? <p className="muted">{tr('admin.campaigns.empty')}</p> : null}
      <div className="stack">
        {list.items.map((c) => (
          <CampaignCard key={c.id} c={c} locale={locale} tr={tr} />
        ))}
      </div>
      <section className="card" style={{ marginTop: 24 }} aria-labelledby="new-campaign">
        <h2 id="new-campaign">{tr('admin.campaigns.new')}</h2>
        <form action={createCampaign}>
          <CampaignFields
            tr={tr}
            prefix="new"
            defaults={{
              titleEn: '',
              titleAr: '',
              subtitleEn: '',
              subtitleAr: '',
              mode: 'both',
              emirates: [],
              startsAt: localInput(now.toISOString()),
              endsAt: localInput(new Date(now.getTime() + 7 * 86_400_000).toISOString()),
            }}
          />
          <button className="btn" type="submit">
            {tr('admin.campaigns.create')}
          </button>
        </form>
      </section>
    </Shell>
  );
}

function CampaignCard({ c, locale, tr }: { c: CampaignView; locale: Locale; tr: Tr }) {
  const date = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
    dateStyle: 'medium',
    timeZone: 'Asia/Dubai',
  });
  const next: ('active' | 'paused' | 'ended' | 'draft')[] =
    c.status === 'draft'
      ? ['active', 'ended']
      : c.status === 'active'
        ? ['paused', 'ended']
        : c.status === 'paused'
          ? ['active', 'ended']
          : [];
  return (
    <section className="card">
      <p className="meta">
        <strong>{c.title[locale]}</strong>
        <span
          className={`badge ${c.status === 'active' ? 'active' : c.status === 'ended' ? 'archived' : 'draft'}`}
        >
          {tr(`admin.campaigns.status.${c.status}`)}
        </span>
        <span className="muted">
          {date.format(new Date(c.startsAt))} – {date.format(new Date(c.endsAt))} ·{' '}
          {tr(`admin.campaigns.mode.${c.mode}`)}
          {c.emirateCodes.length > 0 ? ` · ${c.emirateCodes.join(', ')}` : ''}
        </span>
      </p>
      <p>
        {tr('admin.campaigns.stats', {
          businesses: c.participatingBusinesses,
          codes: c.participatingCodes,
          uses: c.redemptions,
        })}
      </p>
      {next.length > 0 ? (
        <form action={setCampaignStatus} className="inline-form">
          <input type="hidden" name="campaignId" value={c.id} />
          <label className="sr-only" htmlFor={`status-${c.id}`}>
            {tr('promotions.status')}
          </label>
          <select id={`status-${c.id}`} name="status">
            {next.map((s) => (
              <option key={s} value={s}>
                {tr(`admin.campaigns.to.${s}`)}
              </option>
            ))}
          </select>
          <label className="sr-only" htmlFor={`reason-${c.id}`}>
            {tr('admin.security.reason')}
          </label>
          <input
            id={`reason-${c.id}`}
            name="reason"
            required
            minLength={5}
            maxLength={1000}
            placeholder={tr('admin.security.reason')}
          />
          <button className="btn secondary">{tr('common.save')}</button>
        </form>
      ) : null}
      {c.status !== 'ended' ? (
        <details>
          <summary>{tr('promotions.edit')}</summary>
          <form action={updateCampaign}>
            <input type="hidden" name="campaignId" value={c.id} />
            <CampaignFields
              tr={tr}
              prefix={c.id}
              defaults={{
                titleEn: c.title.en,
                titleAr: c.title.ar,
                subtitleEn: c.subtitle.en,
                subtitleAr: c.subtitle.ar,
                mode: c.mode,
                emirates: c.emirateCodes,
                startsAt: localInput(c.startsAt),
                endsAt: localInput(c.endsAt),
              }}
            />
            <button className="btn" type="submit">
              {tr('common.save')}
            </button>
          </form>
        </details>
      ) : null}
    </section>
  );
}

function CampaignFields({
  tr,
  prefix,
  defaults,
}: {
  tr: Tr;
  prefix: string;
  defaults: {
    titleEn: string;
    titleAr: string;
    subtitleEn: string;
    subtitleAr: string;
    mode: string;
    emirates: string[];
    startsAt: string;
    endsAt: string;
  };
}) {
  const id = (n: string) => `${prefix}-${n}`;
  return (
    <>
      <div className="grid2">
        <div className="field">
          <label htmlFor={id('titleEn')}>{tr('admin.campaigns.titleEn')}</label>
          <input
            id={id('titleEn')}
            name="titleEn"
            required
            minLength={2}
            maxLength={80}
            defaultValue={defaults.titleEn}
          />
        </div>
        <div className="field">
          <label htmlFor={id('titleAr')}>{tr('admin.campaigns.titleAr')}</label>
          <input
            id={id('titleAr')}
            name="titleAr"
            dir="rtl"
            required
            minLength={2}
            maxLength={80}
            defaultValue={defaults.titleAr}
          />
        </div>
        <div className="field">
          <label htmlFor={id('subtitleEn')}>{tr('admin.campaigns.subtitleEn')}</label>
          <input
            id={id('subtitleEn')}
            name="subtitleEn"
            maxLength={200}
            defaultValue={defaults.subtitleEn}
          />
        </div>
        <div className="field">
          <label htmlFor={id('subtitleAr')}>{tr('admin.campaigns.subtitleAr')}</label>
          <input
            id={id('subtitleAr')}
            name="subtitleAr"
            dir="rtl"
            maxLength={200}
            defaultValue={defaults.subtitleAr}
          />
        </div>
        <div className="field">
          <label htmlFor={id('mode')}>{tr('admin.campaigns.modeLabel')}</label>
          <select id={id('mode')} name="mode" defaultValue={defaults.mode}>
            {(['both', 'shop', 'services'] as const).map((m) => (
              <option key={m} value={m}>
                {tr(`admin.campaigns.mode.${m}`)}
              </option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor={id('startsAt')}>{tr('promotions.startsAt')}</label>
          <input
            id={id('startsAt')}
            name="startsAt"
            type="datetime-local"
            required
            defaultValue={defaults.startsAt}
          />
        </div>
        <div className="field">
          <label htmlFor={id('endsAt')}>{tr('promotions.endsAt')}</label>
          <input
            id={id('endsAt')}
            name="endsAt"
            type="datetime-local"
            required
            defaultValue={defaults.endsAt}
          />
        </div>
      </div>
      <fieldset>
        <legend>{tr('admin.campaigns.emirates')}</legend>
        <div className="chips">
          {EMIRATE_CODES.map((e) => (
            <label key={e} className="check" style={{ marginInlineEnd: 16 }}>
              <input
                type="checkbox"
                name="emirates"
                value={e}
                defaultChecked={defaults.emirates.includes(e)}
              />
              <span dir="ltr">{e}</span>
            </label>
          ))}
        </div>
      </fieldset>
    </>
  );
}
