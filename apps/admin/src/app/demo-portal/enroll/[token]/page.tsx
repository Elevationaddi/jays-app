import QRCode from 'qrcode';
import { PortalApiError, portalApi } from '../../../../lib/demo-portal';
import { confirmEnrollment } from '../../actions';

export const dynamic = 'force-dynamic';

type Params = Promise<{ token: string }>;
type Search = Promise<Record<string, string | undefined>>;

/** One-time enrolment: add the portal to an authenticator app and confirm with a first code. */
export default async function EnrollPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: Search;
}) {
  const { token } = await params;
  const query = await searchParams;
  let view: { label: string; secret: string; otpauthUri: string; expiresAt: string };
  try {
    view = await portalApi(`/enrollments/${encodeURIComponent(token)}`);
  } catch (error) {
    if (error instanceof PortalApiError && error.status < 500) {
      return (
        <section className="card narrow" style={{ maxWidth: 480 }}>
          <h1>Enrolment link not valid</h1>
          <p>{error.message}</p>
          <p>
            <a href="/demo-portal">Go to the demo portal</a>
          </p>
        </section>
      );
    }
    throw error;
  }
  const svg = await QRCode.toString(view.otpauthUri, { type: 'svg', margin: 1, width: 200 });
  const grouped = view.secret.match(/.{1,4}/g)?.join(' ') ?? view.secret;
  return (
    <section className="card narrow" style={{ maxWidth: 520 }}>
      <div className="wordmark">JOIE</div>
      <h1>Enrol in the demo portal</h1>
      <p>
        Hello {view.label}. Scan this code with an authenticator app (for example Google
        Authenticator, Microsoft Authenticator or 1Password), then type the 6-digit code it shows.
        You will sign in with your name and a fresh code each time.
      </p>
      {query['error'] ? (
        <div className="alert error" role="alert">
          {query['message'] ?? 'That code is not correct.'}
        </div>
      ) : null}
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 16, alignItems: 'center' }}>
        {/* QR generated on the server from the otpauth URI; no third-party request is made. */}
        <div
          aria-hidden="true"
          style={{ width: 200, height: 200 }}
          dangerouslySetInnerHTML={{ __html: svg }}
        />
        <div>
          <div className="muted">Or enter this key by hand</div>
          <div className="secret">{grouped}</div>
          <p className="muted">
            On a phone: <a href={view.otpauthUri}>open in authenticator app</a>
          </p>
        </div>
      </div>
      <form action={confirmEnrollment} style={{ marginTop: 16 }}>
        <input type="hidden" name="token" value={token} />
        <div className="field">
          <label htmlFor="code">6-digit code</label>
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
          Confirm and sign in
        </button>
      </form>
    </section>
  );
}
