import { ApiClientError } from '@jays/api-client';
import { BUSINESS_PERMISSIONS, MANAGER_GRANTABLE } from '@jays/domain';
import { notFound } from 'next/navigation';
import { ErrorAlert } from '../../../../components/ErrorAlert';
import { WorkspaceShell } from '../../../../components/Workspace';
import { serverApi } from '../../../../lib/api';
import { translator } from '../../../../lib/i18n';
import { inviteMember, removeMember } from '../../actions';
import { cancelInviteLink } from '../../../invitation-actions';
import { InviteLinkForm } from '../../../../components/InviteLinkForm';

type Search = Promise<Record<string, string | undefined>>;

/** Two letters for the member's avatar: initials of a name, or the start of an email or phone. */
function initials(name: string) {
  const words = name
    .trim()
    .split(/\s+/)
    .filter((w) => /^\p{L}/u.test(w));
  return (words.length >= 2 ? `${words[0]![0]}${words[1]![0]}` : name.slice(0, 2)).toUpperCase();
}

export default async function TeamPage({
  params,
  searchParams,
}: {
  params: Promise<{ businessId: string }>;
  searchParams: Search;
}) {
  const { businessId } = await params;
  const query = await searchParams;
  const { locale, tr } = await translator();
  const api = await serverApi();
  let business;
  try {
    business = await api.business(businessId);
  } catch (error) {
    if (error instanceof ApiClientError && error.status === 404) notFound();
    throw error;
  }
  const canView = business.myCapabilities.includes('members.view');
  const canManage = business.myCapabilities.includes('members.manage');
  const members = canView ? (await api.members(businessId, { limit: 100 })).items : [];
  const links = canView
    ? (await api.invitations(businessId)).items.filter((i) => i.status === 'pending')
    : [];
  const grantable = business.myPermissions.includes('owner')
    ? BUSINESS_PERMISSIONS
    : MANAGER_GRANTABLE;
  const sep = locale === 'ar' ? '، ' : ', ';

  return (
    <WorkspaceShell
      locale={locale}
      business={business}
      tab="team"
      returnTo={`/business/${businessId}/team`}
    >
      <main className="page">
        <div className="page-head">
          <div>
            <h1>{tr('business.team.title')}</h1>
            <p className="muted">{tr('joie.team.subtitle')}</p>
          </div>
          {canManage ? (
            <div className="page-actions">
              <a className="btn compact" href="#invite">
                {tr('business.team.invite')}
              </a>
            </div>
          ) : null}
        </div>
        <ErrorAlert locale={locale} code={query['error']} />
        {!canView ? (
          <div className="alert info">{tr('business.team.noAccess')}</div>
        ) : (
          <>
            <ul className="table-list team-list">
              {members.map((m) => (
                <li key={m.id} className="table-row">
                  <span className="avatar md" aria-hidden="true">
                    {initials(m.displayName ?? m.contact)}
                  </span>
                  <div className="row-main">
                    <strong>{m.displayName ?? m.contact}</strong>
                    <span className="muted ltr">{m.contact}</span>
                  </div>
                  <span className="muted team-perms">
                    {m.permissions.map((p) => tr(`permission.${p}`)).join(sep)}
                  </span>
                  <span className={`badge ${m.status}`}>
                    {tr(`business.team.status.${m.status}`)}
                  </span>
                  {canManage &&
                  !(
                    m.permissions.includes('owner') && !business.myPermissions.includes('owner')
                  ) ? (
                    <form action={removeMember}>
                      <input type="hidden" name="businessId" value={businessId} />
                      <input type="hidden" name="memberId" value={m.id} />
                      <button className="btn ghost compact" type="submit">
                        {m.status === 'invited'
                          ? tr('business.team.cancelInvite')
                          : tr('business.team.remove')}
                      </button>
                    </form>
                  ) : null}
                </li>
              ))}
            </ul>
            <p className="muted panel-note">{tr('joie.team.note')}</p>
          </>
        )}
        {canManage ? (
          <div className="panel-grid" style={{ marginTop: 24 }}>
            <section className="panel" id="invite">
              <h2 className="panel-title">{tr('business.team.invite')}</h2>
              <p className="muted">{tr('business.team.invite.hint')}</p>
              <form action={inviteMember}>
                <input type="hidden" name="businessId" value={businessId} />
                <div className="field">
                  <label htmlFor="identifier">{tr('auth.identifier')}</label>
                  <input id="identifier" name="identifier" type="text" dir="ltr" required />
                </div>
                <fieldset>
                  <legend>{tr('business.team.permissions')}</legend>
                  <div className="chips">
                    {grantable.map((p) => (
                      <label key={p} className="check" style={{ marginInlineEnd: 16 }}>
                        <input type="checkbox" name="permissions" value={p} />
                        <span>{tr(`permission.${p}`)}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                <button className="btn" type="submit">
                  {tr('business.team.invite')}
                </button>
              </form>
            </section>
            <section className="panel">
              <h2 className="panel-title">{tr('business.team.link.title')}</h2>
              <p className="muted">{tr('business.team.link.hint')}</p>
              <InviteLinkForm locale={locale} businessId={businessId} grantable={grantable} />
              {links.length > 0 ? (
                <ul className="table-list bare">
                  {links.map((l) => (
                    <li key={l.id} className="table-row">
                      <div className="row-main ltr">{l.contact}</div>
                      <span>{l.permissions.map((p) => tr(`permission.${p}`)).join(sep)}</span>
                      <form action={cancelInviteLink}>
                        <input type="hidden" name="businessId" value={businessId} />
                        <input type="hidden" name="invitationId" value={l.id} />
                        <button className="btn ghost" type="submit">
                          {tr('business.team.cancelInvite')}
                        </button>
                      </form>
                    </li>
                  ))}
                </ul>
              ) : null}
            </section>
          </div>
        ) : null}
      </main>
    </WorkspaceShell>
  );
}
