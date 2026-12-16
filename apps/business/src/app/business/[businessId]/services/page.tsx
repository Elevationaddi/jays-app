import Link from 'next/link';
import { BranchFields, ServiceFields, weekdayKey } from '../../../../components/ScheduleFields';
import { Workspace, loadBusiness, money } from '../../../../components/Workspace';
import { serverApi } from '../../../../lib/api';
import { translator } from '../../../../lib/i18n';
import { createBranch, createService } from '../schedule-actions';

type Search = Promise<Record<string, string | undefined>>;

/** Branches (opening hours) and services (price, duration, buffers, cancellation policy). */
export default async function ServicesPage({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>;
  searchParams: Search;
}) {
  const { businessId } = await params;
  const query = await searchParams;
  const { locale, tr } = await translator();
  const business = await loadBusiness(businessId);
  const path = `/business/${businessId}/services`;
  const frame = { locale, business, tab: 'services' as const, path, title: tr('services.title') };
  if (!business.myCapabilities.includes('services.manage')) {
    return (
      <Workspace {...frame}>
        <div className="alert info">{tr('business.team.noAccess')}</div>
      </Workspace>
    );
  }
  const api = await serverApi();
  const [branches, services, emirates, categories, home] = await Promise.all([
    api.branches(businessId),
    api.services(businessId),
    api.emirates(),
    api.categories('services'),
    api.homeServices(businessId),
  ]);
  const active = branches.filter((b) => b.status === 'active');
  const emirateName = (code: string) =>
    emirates.items.find((e) => e.code === code)?.name[locale] ?? code;
  const branchName = (id: string) => branches.find((b) => b.id === id)?.name[locale] ?? '';
  const panel = query['panel'] === 'service' || query['panel'] === 'branch' ? query['panel'] : null;
  const groups = new Map<string, typeof services>();
  for (const s of services) {
    const list = groups.get(s.categoryId) ?? [];
    list.push(s);
    groups.set(s.categoryId, list);
  }
  const categoryName = (id: string) =>
    categories.items.find((c) => c.id === id)?.name[locale] ?? tr('joie.services.other');
  return (
    <Workspace
      {...frame}
      subtitle={tr('joie.services.subtitle')}
      actions={
        <>
          <Link className="btn secondary compact" href="#branches">
            {tr('joie.services.branchesN', { n: branches.length })}
          </Link>
          {active.length > 0 ? (
            <Link className="btn compact" href={`${path}?panel=service`}>
              {tr('services.add')}
            </Link>
          ) : null}
        </>
      }
      error={query['error']}
      notice={query['saved'] ? tr('common.saved') : undefined}
    >
      {panel === 'service' && active.length > 0 ? (
        <section className="panel cal-panel" aria-labelledby="add-service">
          <div className="panel-head">
            <h2 id="add-service">{tr('services.add')}</h2>
            <Link href={path}>{tr('common.cancel')}</Link>
          </div>
          <form action={createService}>
            <input type="hidden" name="businessId" value={businessId} />
            <ServiceFields
              locale={locale}
              service={null}
              categories={categories.items.filter((c) => c.status === 'active')}
              branches={active}
              homeApproved={home.status === 'approved'}
            />
            <p>
              <button className="btn" type="submit">
                {tr('service.create')}
              </button>
            </p>
          </form>
        </section>
      ) : null}
      {panel === 'branch' || branches.length === 0 ? (
        <section className="panel cal-panel" aria-labelledby="add-branch">
          <div className="panel-head">
            <h2 id="add-branch">{tr('services.addBranch')}</h2>
            {branches.length ? <Link href={path}>{tr('common.cancel')}</Link> : null}
          </div>
          <form action={createBranch}>
            <input type="hidden" name="businessId" value={businessId} />
            <BranchFields locale={locale} branch={null} emirates={emirates.items} />
            <p>
              <button className="btn" type="submit">
                {tr('branch.create')}
              </button>
            </p>
          </form>
        </section>
      ) : null}
      <div className="panel-stack">
        {services.length === 0 ? <p className="muted">{tr('services.none')}</p> : null}
        {[...groups.entries()].map(([categoryId, list]) => (
          <section key={categoryId} className="panel flush" aria-label={categoryName(categoryId)}>
            <div className="panel-bar">
              <h2>{categoryName(categoryId)}</h2>
              <span className="muted">{tr('joie.services.countN', { n: list.length })}</span>
            </div>
            <ul className="table-list bare">
              {list.map((s) => (
                <li key={s.id}>
                  <Link href={`${path}/${s.id}`} className="table-row">
                    <span className="row-main">
                      <strong>{s.title[locale]}</strong>
                      <span>
                        {tr('joie.appt.minutes', { n: s.durationMin })} ·{' '}
                        {tr('service.staffCount', { count: s.staffIds.length })} ·{' '}
                        {tr(`service.location.${s.locationMode}`)} ·{' '}
                        {s.branchIds.map(branchName).join(', ')}
                      </span>
                    </span>
                    <span className="row-num">{money(s.priceFils, locale)}</span>
                    <span className="row-tags">
                      <span className={`badge ${s.status}`}>
                        {tr(`service.status.${s.status}`)}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        ))}
        <section className="panel flush" id="branches" aria-labelledby="branches-title">
          <div className="panel-bar">
            <h2 id="branches-title">{tr('services.branches')}</h2>
            <Link href={`${path}?panel=branch`}>{tr('services.addBranch')}</Link>
          </div>
          {branches.length === 0 ? (
            <p className="panel-foot muted">{tr('services.noBranches')}</p>
          ) : (
            <ul className="table-list bare">
              {branches.map((b) => (
                <li key={b.id}>
                  <Link href={`${path}/branches/${b.id}`} className="table-row">
                    <span className="row-main">
                      <strong>{b.name[locale]}</strong>
                      <span>
                        {[b.building, b.street, b.area, emirateName(b.emirate)].join(', ')}
                      </span>
                      <span>
                        {b.hours
                          .map(
                            (h) => `${tr(weekdayKey(h.weekday)).slice(0, 3)} ${h.start}–${h.end}`,
                          )
                          .join(' · ') || tr('branch.closed')}
                      </span>
                    </span>
                    {b.status === 'archived' ? (
                      <span className="badge">{tr('branch.archived')}</span>
                    ) : null}
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="panel flush" aria-labelledby="more-title">
          <div className="panel-bar">
            <h2 id="more-title">{tr('joie.services.more')}</h2>
          </div>
          <ul className="table-list bare">
            <li>
              <Link href={`${path}/home`} className="table-row">
                <span className="row-main">
                  <strong>{tr('home.title')}</strong>
                  <span>{home.active ? tr('home.activeNote') : tr('home.intro')}</span>
                </span>
                <span className={`badge ${home.status}`}>{tr(`home.status.${home.status}`)}</span>
              </Link>
            </li>
            <li>
              <Link href={`${path}/portfolio`} className="table-row">
                <span className="row-main">
                  <strong>{tr('portfolio.title')}</strong>
                  <span>{tr('portfolio.intro')}</span>
                </span>
              </Link>
            </li>
          </ul>
        </section>
      </div>
    </Workspace>
  );
}
