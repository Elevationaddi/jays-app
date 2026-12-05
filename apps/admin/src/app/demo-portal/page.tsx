import { DEMO_PERSONA_LABELS, type DemoPersona, type DemoPortalOverview } from '@jays/contracts';
import { demoUrls, PortalApiError, portalApi, portalSession } from '../../lib/demo-portal';
import {
  addOperator,
  bootstrapPortal,
  revokeOperator,
  signInPortal,
  signOutPortal,
} from './actions';
import { AdminMfaTest, ResetDemoData } from './Tools';

export const dynamic = 'force-dynamic';
// A demo-data reset runs inside the request (Hobby allows up to 300 seconds).
export const maxDuration = 300;

type Search = Promise<Record<string, string | undefined>>;

const ERRORS: Record<string, string> = {
  HANDOFF_INVALID: 'That demo link expired or was already used. Choose the account again.',
  DEMO_DATA_MISSING: 'This demo account does not exist yet. Load the demo data below first.',
  INVALID_CREDENTIALS: 'Name or code is not correct.',
  RATE_LIMITED: 'Too many attempts. Wait a few minutes and try again.',
  PORTAL_SESSION_REQUIRED: 'Your portal sign-in has ended. Sign in again.',
};

function Problem({ code, message }: { code?: string | undefined; message?: string | undefined }) {
  if (!code) return null;
  return (
    <div className="alert error" role="alert">
      {ERRORS[code] ?? message ?? 'Something went wrong.'}
    </div>
  );
}

function Header({ operator }: { operator?: string }) {
  return (
    <div className="demo-portal-head">
      <div>
        <div className="wordmark">JOIE</div>
        <h1>Demo portal</h1>
        <p className="muted">
          Private staging. Every business, person, order and payment here is fictional, and payments
          are simulated.
        </p>
      </div>
      {operator ? (
        <form action={signOutPortal} className="row">
          <span className="muted">Signed in as {operator}</span>
          <button className="btn secondary" type="submit">
            Sign out
          </button>
        </form>
      ) : null}
    </div>
  );
}

function Tile({
  persona,
  info,
  primary,
  title,
}: {
  persona: DemoPersona;
  info: DemoPortalOverview['personas'][number] | undefined;
  primary?: boolean;
  title?: string;
}) {
  const available = info?.available ?? false;
  const body = (
    <>
      <span className="demo-tile-title">{title ?? DEMO_PERSONA_LABELS[persona]}</span>
      <span className="muted">{info?.detail}</span>
      {info?.account ? <span className="demo-tile-account muted">{info.account}</span> : null}
      {!available ? <span className="badge">Load demo data first</span> : null}
    </>
  );
  return available ? (
    <a className={`demo-tile${primary ? ' primary' : ''}`} href={`/demo-portal/go/${persona}`}>
      {body}
    </a>
  ) : (
    <div className="demo-tile" aria-disabled="true">
      {body}
    </div>
  );
}

function Unavailable() {
  return (
    <>
      <Header />
      <section className="card narrow" style={{ maxWidth: 520 }}>
        <h2>Staging backend unavailable</h2>
        <p className="muted">
          The portal could not reach the staging API, so no demo account can be opened right now.
          Nothing has changed on your side. Try again in a minute; if it persists, the staging
          database or API needs attention.
        </p>
      </section>
    </>
  );
}

export default async function DemoPortalPage({ searchParams }: { searchParams: Search }) {
  const params = await searchParams;
  const session = await portalSession();
  const urls = demoUrls();

  let overview: DemoPortalOverview | null = null;
  let expired = false;
  if (session) {
    try {
      overview = await portalApi<DemoPortalOverview>('/overview', { session });
    } catch (error) {
      if (!(error instanceof PortalApiError && error.status === 401)) {
        return <Unavailable />;
      }
      expired = true;
    }
  }

  if (!overview) {
    let state: { operatorsExist: boolean };
    try {
      state = await portalApi<{ operatorsExist: boolean }>('/state');
    } catch {
      return <Unavailable />;
    }
    return (
      <>
        <Header />
        <Problem
          code={expired ? 'PORTAL_SESSION_REQUIRED' : params['error']}
          message={params['message']}
        />
        {params['confirm'] ? (
          <p className="alert info">
            Sign in to continue to {params['confirm'].replace(/_/g, ' ')}.
          </p>
        ) : null}
        {state.operatorsExist ? (
          <section className="card narrow" style={{ maxWidth: 420 }}>
            <h2>Sign in</h2>
            <p className="muted">Use your name and the 6-digit code from your authenticator app.</p>
            <form action={signInPortal}>
              <input type="hidden" name="next" value={params['next'] ?? params['confirm'] ?? ''} />
              <div className="field">
                <label htmlFor="label">Name</label>
                <input
                  id="label"
                  name="label"
                  autoComplete="username"
                  required
                  defaultValue={params['label'] ?? ''}
                />
              </div>
              <div className="field">
                <label htmlFor="code">Authenticator code</label>
                <input
                  id="code"
                  name="code"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  dir="ltr"
                  required
                />
              </div>
              <button className="btn block" type="submit">
                Sign in
              </button>
            </form>
          </section>
        ) : (
          <section className="card narrow" style={{ maxWidth: 480 }}>
            <h2>First-time set-up</h2>
            <p className="muted">
              No one is enrolled yet. Enter your name to create the first portal operator; you will
              then add the portal to your authenticator app.
            </p>
            <form action={bootstrapPortal}>
              <div className="field">
                <label htmlFor="label">Your name</label>
                <input id="label" name="label" required minLength={2} maxLength={60} />
              </div>
              <button className="btn block" type="submit">
                Continue
              </button>
            </form>
          </section>
        )}
      </>
    );
  }

  const persona = (p: DemoPersona) => overview.personas.find((x) => x.persona === p);
  const invite = params['invite'];
  return (
    <>
      <Header operator={overview.operator.label} />
      <Problem code={params['error']} message={params['message']} />
      {!overview.data.demoLoaded ? (
        <div className="alert info" role="status">
          The staging database has no demo data yet. Use “Reset the demo data” at the bottom of this
          page to load the fictional marketplace (one to three minutes).
        </div>
      ) : null}

      <section className="demo-portal-section">
        <h2>Customer</h2>
        <div className="demo-grid">
          <Tile persona="customer" info={persona('customer')} primary />
          <Tile persona="customer_new" info={persona('customer_new')} />
        </div>
      </section>

      <section className="demo-portal-section">
        <h2>Business</h2>
        <div className="demo-grid">
          <Tile persona="business_product" info={persona('business_product')} primary />
          <Tile persona="business_service" info={persona('business_service')} primary />
          <Tile persona="business_hybrid" info={persona('business_hybrid')} primary />
          <Tile persona="business_new" info={persona('business_new')} />
        </div>
      </section>

      <section className="demo-portal-section">
        <h2>Administrator</h2>
        <div className="demo-grid">
          <Tile persona="admin" info={persona('admin')} primary title="Admin console" />
        </div>
      </section>

      <section className="demo-portal-section">
        <h2>How the new-user journeys work</h2>
        <div className="card">
          <ol className="demo-steps">
            <li>
              <strong>New customer:</strong> opens the customer app signed out. Register with any
              address ending in <span className="ltr-inline">@demo.jays.example</span>. Staging
              sends no email, so switch to Administrator → Customers, find the address and press
              “Issue a one-time code”, then switch back and enter it.
            </li>
            <li>
              <strong>New business:</strong> opens the business portal as a brand-new verified owner
              with no business. Create the business, complete onboarding and submit it; then switch
              to Administrator → Businesses to approve it. To try the sign-up form itself, use{' '}
              <a href={`${urls.business}/demo/enter?signout=1&next=/register`}>
                business registration
              </a>
              .
            </li>
          </ol>
        </div>
      </section>

      <section className="demo-portal-section">
        <h2>Tools</h2>
        <div
          className="demo-grid"
          style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))' }}
        >
          <AdminMfaTest adminUrl={urls.admin} />
          <ResetDemoData />
        </div>
      </section>

      <section className="demo-portal-section" id="operators">
        <h2>Who can use this portal</h2>
        <p className="muted">
          Each person signs in with their own authenticator code. Add a tester to get a one-time
          enrolment link (valid 24 hours). Testers also need access to this private staging site.
        </p>
        {invite ? (
          <div className="alert success" role="status">
            Send this enrolment link to the tester (it works once, for 24 hours):
            <div className="secret" style={{ marginTop: 8, wordBreak: 'break-all' }}>
              {`${urls.portal}/demo-portal/enroll/${invite}`}
            </div>
          </div>
        ) : null}
        <div className="card">
          <table className="list">
            <thead>
              <tr>
                <th>Name</th>
                <th>Status</th>
                <th>Last sign-in</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {overview.operators
                .filter((o) => o.status !== 'revoked')
                .map((o) => (
                  <tr key={o.id}>
                    <td>{o.label}</td>
                    <td>{o.status === 'active' ? 'Active' : 'Enrolment pending'}</td>
                    <td>{o.lastSignInAt ? new Date(o.lastSignInAt).toUTCString() : '—'}</td>
                    <td>
                      {o.id !== overview.operator.id ? (
                        <form action={revokeOperator}>
                          <input type="hidden" name="id" value={o.id} />
                          <button className="btn ghost" type="submit">
                            Revoke
                          </button>
                        </form>
                      ) : (
                        <form action={revokeOperator}>
                          <input type="hidden" name="id" value={o.id} />
                          <button className="btn ghost" type="submit">
                            Remove my access
                          </button>
                        </form>
                      )}
                    </td>
                  </tr>
                ))}
            </tbody>
          </table>
          <form action={addOperator} className="inline-form" style={{ marginTop: 12 }}>
            <div className="field">
              <label htmlFor="new-label">Tester name</label>
              <input id="new-label" name="label" required minLength={2} maxLength={60} />
            </div>
            <button className="btn secondary" type="submit">
              Add tester
            </button>
          </form>
        </div>
      </section>

      <section className="demo-portal-section">
        <h2>Staging data</h2>
        <div className="card">
          <dl className="kv">
            {Object.entries(overview.data.counts).map(([k, v]) => (
              <div key={k} style={{ display: 'contents' }}>
                <dt>{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
            <dt>Last reset</dt>
            <dd>
              {overview.data.lastReset
                ? `${new Date(overview.data.lastReset.at).toUTCString()} by ${overview.data.lastReset.by}: ${overview.data.lastReset.status}`
                : 'Never'}
            </dd>
          </dl>
          <h3 style={{ marginTop: 16 }}>Recent portal activity</h3>
          <ul className="list">
            {overview.recentActivity.map((a, i) => (
              <li key={i}>
                <span className="muted">{new Date(a.at).toUTCString()}</span> ·{' '}
                {a.operator ?? 'someone'} · {a.action}
              </li>
            ))}
          </ul>
        </div>
      </section>
    </>
  );
}
