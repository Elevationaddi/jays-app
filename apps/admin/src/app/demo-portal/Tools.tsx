'use client';

import { useActionState } from 'react';
import { useFormStatus } from 'react-dom';
import { issueAdminMfaTest, type MfaTestState, resetDemoData, type ResetState } from './actions';

function Submit({ label, pending }: { label: string; pending: string }) {
  const status = useFormStatus();
  return (
    <button className="btn" type="submit" disabled={status.pending}>
      {status.pending ? pending : label}
    </button>
  );
}

/** Shows the demo super admin's new sign-in details once, to this operator only. */
export function AdminMfaTest({ adminUrl }: { adminUrl: string }) {
  const [state, action] = useActionState<MfaTestState>(issueAdminMfaTest, null);
  return (
    <div className="card">
      <h3>Test the admin sign-in with MFA</h3>
      <p className="muted">
        Gives the demo super admin a new password and a new authenticator secret, shown here once.
        Add it to your authenticator app, then sign in to the admin console the normal way (email,
        password and 6-digit code). Nothing about the real sign-in is relaxed.
      </p>
      <form action={action}>
        <Submit label="Issue a one-time MFA test login" pending="Issuing…" />
      </form>
      {state?.ok === false ? (
        <div className="alert error" role="alert">
          {state.message}
        </div>
      ) : null}
      {state?.ok ? (
        <div style={{ marginTop: 12 }}>
          <div
            aria-hidden="true"
            style={{ width: 180, height: 180 }}
            dangerouslySetInnerHTML={{ __html: state.qr }}
          />
          <dl className="kv">
            <dt>Email</dt>
            <dd className="ltr">{state.email}</dd>
            <dt>Password</dt>
            <dd className="secret">{state.password}</dd>
            <dt>Authenticator secret</dt>
            <dd className="secret">{state.secret.match(/.{1,4}/g)?.join(' ')}</dd>
          </dl>
          <p>
            <a
              className="btn secondary"
              href={`${adminUrl}/sign-in`}
              target="_blank"
              rel="noreferrer"
            >
              Open the admin sign-in
            </a>
          </p>
        </div>
      ) : null}
    </div>
  );
}

/** Rebuilds the staging database with fresh fictional demo data (about one to three minutes). */
export function ResetDemoData() {
  const [state, action] = useActionState<ResetState, FormData>(resetDemoData, null);
  return (
    <div className="card">
      <h3>Reset the demo data</h3>
      <p className="muted">
        Deletes everything in the staging database (orders, bookings, accounts you created) and
        loads a fresh fictional marketplace. Portal operators are kept. Takes one to three minutes;
        keep this page open.
      </p>
      <form action={action}>
        <div className="field">
          <label htmlFor="confirm">Type reset-demo-data to confirm</label>
          <input id="confirm" name="confirm" dir="ltr" autoComplete="off" required />
        </div>
        <Submit label="Reset demo data" pending="Resetting… (1 to 3 minutes)" />
      </form>
      {state?.status === 'error' ? (
        <div className="alert error" role="alert">
          {state.message}
        </div>
      ) : null}
      {state && state.status !== 'error' ? (
        <div
          className={state.status === 'succeeded' ? 'alert success' : 'alert error'}
          role="status"
        >
          {state.status === 'succeeded'
            ? `Done in ${Math.round(state.durationMs / 1000)} s: ${Object.entries(state.summary)
                .map(([k, v]) => `${v} ${k}`)
                .join(', ')}.`
            : state.detail}
        </div>
      ) : null}
    </div>
  );
}
