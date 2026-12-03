'use client';

import { t, type Locale, type MessageKey } from '@jays/i18n';
import { useActionState } from 'react';
import { createInviteLink, type LinkState } from '../app/invitation-actions';
import { errorMessageKey } from '../lib/errors';

/** Makes an invitation link and shows it once (ADR-0046). Leaving the page loses it. */
export function InviteLinkForm({
  locale,
  businessId,
  grantable,
}: {
  locale: Locale;
  businessId: string;
  grantable: readonly string[];
}) {
  const [state, action, pending] = useActionState(createInviteLink, {
    status: 'idle',
  } as LinkState);
  const tr = (k: MessageKey, p?: Record<string, string | number>) => t(locale, k, p);
  return (
    <form action={action}>
      <input type="hidden" name="businessId" value={businessId} />
      {state.status === 'error' ? (
        <div className="alert error" role="alert">
          {tr(errorMessageKey(state.code) ?? 'common.error')}
        </div>
      ) : null}
      {state.status === 'done' ? (
        <div className="alert info" role="status">
          <p>{tr('business.team.link.ready')}</p>
          <p>
            <input
              readOnly
              value={state.link}
              dir="ltr"
              aria-label={tr('business.team.link.label')}
              onFocus={(e) => e.currentTarget.select()}
              style={{ width: '100%' }}
            />
          </p>
        </div>
      ) : null}
      <div className="field">
        <label htmlFor="link-identifier">{tr('auth.identifier')}</label>
        <input id="link-identifier" name="identifier" type="text" dir="ltr" required />
      </div>
      <fieldset>
        <legend>{tr('business.team.permissions')}</legend>
        <div className="chips">
          {grantable.map((p) => (
            <label key={p} className="check" style={{ marginInlineEnd: 16 }}>
              <input type="checkbox" name="permissions" value={p} />
              <span>{tr(`permission.${p}` as MessageKey)}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <button className="btn" type="submit" disabled={pending}>
        {tr('business.team.link.create')}
      </button>
    </form>
  );
}
