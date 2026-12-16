import { DEFAULT_TIMEZONE, localDateOf } from '@jays/domain';
import Link from 'next/link';
import { StaffFields } from '../../../../components/StaffFields';
import { dayNames, shiftSummary } from '../../../../components/shifts';
import { Workspace, loadBusiness } from '../../../../components/Workspace';
import { serverApi } from '../../../../lib/api';
import { translator } from '../../../../lib/i18n';
import { createStaff } from '../schedule-actions';

type Search = Promise<Record<string, string | undefined>>;

async function optional<T>(run: () => Promise<T>): Promise<T | null> {
  try {
    return await run();
  } catch {
    return null;
  }
}

export default async function StaffPage({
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
  const path = `/business/${businessId}/staff`;
  const frame = { locale, business, tab: 'staff' as const, path, title: tr('staff.title') };
  const canManage = business.myCapabilities.includes('services.manage');
  if (!canManage && !business.myCapabilities.includes('bookings.schedule')) {
    return (
      <Workspace {...frame}>
        <div className="alert info">{tr('business.team.noAccess')}</div>
      </Workspace>
    );
  }
  const api = await serverApi();
  const today = localDateOf(new Date(), DEFAULT_TIMEZONE);
  const [staff, branches, services, members, todays] = await Promise.all([
    api.staff(businessId),
    api.branches(businessId),
    api.services(businessId),
    canManage ? api.members(businessId, { limit: 100 }) : Promise.resolve({ items: [] }),
    optional(() => api.calendar(businessId, { from: today, to: today, limit: 200 })),
  ]);
  const days = dayNames(locale === 'ar' ? 'ar-AE' : 'en-AE');
  const branchName = (id: string) => branches.find((b) => b.id === id)?.name[locale] ?? '';
  const todayCount = (id: string) =>
    (todays?.items ?? []).filter(
      (b) => b.staff.id === id && b.status !== 'canceled' && b.status !== 'expired',
    ).length;
  const withoutShifts = staff.filter((s) => s.status === 'active' && s.shifts.length === 0);
  const canAdd = canManage && branches.some((b) => b.status === 'active');
  const adding = canAdd && (query['panel'] === 'new' || staff.length === 0);
  return (
    <Workspace
      {...frame}
      subtitle={tr('joie.staff.subtitle')}
      error={query['error']}
      notice={query['saved'] ? tr('common.saved') : undefined}
      actions={
        canAdd ? (
          <Link className="btn compact" href={`${path}?panel=new#new-staff`}>
            {tr('staff.create')}
          </Link>
        ) : undefined
      }
    >
      {staff.length === 0 ? <p className="muted">{tr('staff.none')}</p> : null}
      <ul className="staff-grid">
        {staff.map((s) => {
          const summary = shiftSummary(s.shifts, days);
          const ready = s.status === 'active' && s.shifts.length > 0;
          return (
            <li key={s.id} className="staff-card">
              <Link href={`${path}/${s.id}`} className="staff-card-head">
                <span className="avatar lg" aria-hidden="true">
                  {s.displayName.slice(0, 1)}
                </span>
                <span>
                  <strong>{s.displayName}</strong>
                  <span className="muted">{s.branchIds.map(branchName).join(', ')}</span>
                </span>
              </Link>
              <p className="muted staff-shifts">
                {summary.length ? summary.join(' · ') : tr('joie.staff.noShifts')}
              </p>
              <div className="staff-card-foot">
                <span className="muted">
                  {tr('joie.staff.servicesToday', {
                    s: s.serviceIds.length,
                    t: todayCount(s.id),
                  })}
                </span>
                {s.status !== 'active' ? (
                  <span className="badge">{tr(`service.status.${s.status}`)}</span>
                ) : ready ? (
                  <span className="badge active">{tr('service.status.active')}</span>
                ) : (
                  <span className="badge pending">{tr('joie.staff.noShifts')}</span>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {withoutShifts.map((s) => (
        <div key={s.id} className="status-banner warm">
          <span>{tr('joie.staff.noShiftsBanner', { name: s.displayName })}</span>
          <Link href={`${path}/${s.id}#shifts`}>{tr('joie.staff.setShifts')}</Link>
        </div>
      ))}
      {adding ? (
        <section id="new-staff" className="panel" style={{ maxWidth: 760 }}>
          <h2 className="panel-title">{tr('staff.add')}</h2>
          <form action={createStaff}>
            <input type="hidden" name="businessId" value={businessId} />
            <StaffFields
              locale={locale}
              staff={null}
              members={members.items}
              branches={branches.filter((b) => b.status === 'active')}
              services={services.filter((sv) => sv.status === 'active')}
            />
            <p>
              <button className="btn" type="submit">
                {tr('staff.create')}
              </button>
            </p>
          </form>
        </section>
      ) : null}
    </Workspace>
  );
}
