import { Workspace, loadBusiness } from '../../../../components/Workspace';
import { serverApi } from '../../../../lib/api';
import { translator } from '../../../../lib/i18n';

type Search = Promise<Record<string, string | undefined>>;

/**
 * B-40 Waitlist (ADR-0043): customers waiting for a time at this business, soonest first.
 * Joining reserves nothing; when a matching time opens, everyone waiting is told once and the
 * first to book gets it. Contacts are masked, as in Clients.
 */
export default async function WaitlistPage({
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
  const path = `/business/${businessId}/waitlist`;
  const frame = { locale, business, tab: 'waitlist' as const, path, title: tr('waitlist.title') };
  if (!business.myCapabilities.includes('bookings.schedule')) {
    return (
      <Workspace {...frame}>
        <div className="alert info">{tr('business.team.noAccess')}</div>
      </Workspace>
    );
  }
  const status =
    query['status'] === 'notified' || query['status'] === 'all' ? query['status'] : 'active';
  const list = await (await serverApi()).businessWaitlist(businessId, { status });
  const day = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
    dateStyle: 'full',
    timeZone: 'UTC',
  });
  return (
    <Workspace {...frame} intro={tr('waitlist.intro')}>
      <nav className="switcher" aria-label={tr('waitlist.filter')}>
        {(['active', 'notified', 'all'] as const).map((s) => (
          <a
            key={s}
            href={`${path}?status=${s}`}
            className={s === status ? 'btn' : 'btn secondary'}
            aria-current={s === status ? 'true' : undefined}
          >
            {tr(`waitlist.status.${s}`)}
          </a>
        ))}
      </nav>
      {list.items.length === 0 ? (
        <p className="muted">{tr('waitlist.empty')}</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">{tr('waitlist.date')}</th>
                <th scope="col">{tr('waitlist.window')}</th>
                <th scope="col">{tr('waitlist.service')}</th>
                <th scope="col">{tr('waitlist.customer')}</th>
                <th scope="col">{tr('waitlist.state')}</th>
              </tr>
            </thead>
            <tbody>
              {list.items.map((w) => (
                <tr key={w.id}>
                  <td>{day.format(new Date(`${w.date}T00:00:00Z`))}</td>
                  <td dir="ltr">
                    {w.windowStart}–{w.windowEnd}
                  </td>
                  <td>
                    {w.serviceTitle[locale]}
                    <div className="muted">
                      {w.branchName[locale]}
                      {w.staffName ? ` · ${w.staffName}` : ''}
                    </div>
                  </td>
                  <td dir="auto">{w.customer}</td>
                  <td>
                    <span
                      className={`badge ${w.status === 'active' ? 'active' : 'pending_review'}`}
                    >
                      {tr(`waitlist.status.${w.status === 'notified' ? 'notified' : 'active'}`)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Workspace>
  );
}
