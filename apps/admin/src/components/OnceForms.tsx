'use client';

import { t, type Locale } from '@jays/i18n';
import { PLATFORM_ROLES } from '@jays/domain';
import { useActionState } from 'react';
import { errorMessageKey } from '../lib/errors';
import {
  inviteAdminOnce,
  issueAssistedCode,
  type OnceState,
} from '../app/admin/marketplace-actions';

/**
 * Forms whose result is a one-time secret (an assisted verification code or an admin invite
 * link). The secret comes back from the server action and is rendered once in this page only:
 * it is never put in a URL, cookie or log, and leaving the page loses it.
 */

function Failure({ locale, state }: { locale: Locale; state: OnceState }) {
  if (state.status !== 'error') return null;
  return (
    <div className="alert error" role="alert">
      {t(locale, errorMessageKey(state.code) ?? 'common.error')}
    </div>
  );
}

export function AssistedCodeForm({
  locale,
  userId,
  purposes,
}: {
  locale: Locale;
  userId: string;
  purposes: ('verify_contact' | 'password_reset')[];
}) {
  const [state, action, pending] = useActionState(issueAssistedCode, {
    status: 'idle',
  } as OnceState);
  const tr = (k: Parameters<typeof t>[1], p?: Record<string, string | number>) => t(locale, k, p);
  return (
    <form action={action}>
      <input type="hidden" name="userId" value={userId} />
      <Failure locale={locale} state={state} />
      {state.status === 'done' && state.value ? (
        <div className="alert info" role="status">
          <p>{tr('admin.customers.codeIssued')}</p>
          <p style={{ fontSize: 28, letterSpacing: 6, fontWeight: 700 }} dir="ltr">
            {state.value}
          </p>
          {state.expiresAt ? (
            <p className="muted">
              {tr('admin.customers.codeExpires', {
                time: new Intl.DateTimeFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
                  timeStyle: 'short',
                  timeZone: 'Asia/Dubai',
                }).format(new Date(state.expiresAt)),
              })}
            </p>
          ) : null}
        </div>
      ) : null}
      <div className="field">
        <label htmlFor="purpose">{tr('admin.customers.purpose')}</label>
        <select id="purpose" name="purpose" defaultValue={purposes[0]}>
          {purposes.map((p) => (
            <option key={p} value={p}>
              {tr(`admin.customers.purpose.${p}`)}
            </option>
          ))}
        </select>
      </div>
      <div className="field">
        <label htmlFor="assist-reason">{tr('admin.customers.verifiedHow')}</label>
        <input id="assist-reason" name="reason" required minLength={5} maxLength={1000} />
      </div>
      <button className="btn" type="submit" disabled={pending}>
        {tr('admin.customers.issueCode')}
      </button>
    </form>
  );
}

export function InviteAdminForm({ locale }: { locale: Locale }) {
  const [state, action, pending] = useActionState(inviteAdminOnce, { status: 'idle' } as OnceState);
  const tr = (k: Parameters<typeof t>[1]) => t(locale, k);
  return (
    <form action={action}>
      <Failure locale={locale} state={state} />
      {state.status === 'done' ? (
        <div className="alert info" role="status">
          <p>{tr('admin.security.invited')}</p>
          {state.value ? (
            <>
              <p>{tr('admin.security.inviteLinkOnce')}</p>
              <p dir="ltr" style={{ wordBreak: 'break-all' }}>
                <code>{state.value}</code>
              </p>
            </>
          ) : null}
        </div>
      ) : null}
      <div className="field">
        <label htmlFor="email">{tr('auth.email')}</label>
        <input id="email" name="email" type="email" dir="ltr" required />
      </div>
      <div className="field">
        <label htmlFor="displayName">{tr('admin.security.displayName')}</label>
        <input id="displayName" name="displayName" type="text" required maxLength={80} />
      </div>
      <fieldset>
        <legend>{tr('admin.roles')}</legend>
        <div className="chips">
          {PLATFORM_ROLES.map((r) => (
            <label key={r} className="check" style={{ marginInlineEnd: 16 }}>
              <input type="checkbox" name="roles" value={r} />
              <span>{tr(`role.${r}`)}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <div className="field">
        <label htmlFor="reason">{tr('admin.security.reason')}</label>
        <input id="reason" name="reason" type="text" required minLength={5} maxLength={1000} />
      </div>
      <button className="btn" type="submit" disabled={pending}>
        {tr('admin.security.invite')}
      </button>
    </form>
  );
}
