'use client';

import { t, type Locale, type MessageKey } from '@jays/i18n';
import { useEffect, useState } from 'react';
import { acceptInvite, previewInvite, type JoinState } from '../invitation-actions';
import { errorMessageKey } from '../../lib/errors';

const KEY = 'jays.invitation';

/**
 * Reads the token from the link's # part (never sent to any server log), keeps it in this tab
 * while the person signs in or signs up, then shows what they are joining.
 */
export function JoinInvitation({ locale, signedIn }: { locale: Locale; signedIn: boolean }) {
  const tr = (k: MessageKey, p?: Record<string, string | number>) => t(locale, k, p);
  const [token, setToken] = useState<string | null>(null);
  const [state, setState] = useState<JoinState>({ status: 'idle' });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const fromHash = window.location.hash.slice(1);
    let saved: string | null = null;
    try {
      if (fromHash) sessionStorage.setItem(KEY, fromHash);
      saved = fromHash || sessionStorage.getItem(KEY);
    } catch {
      saved = fromHash || null;
    }
    if (fromHash) history.replaceState(null, '', window.location.pathname);
    setToken(saved);
  }, []);

  useEffect(() => {
    if (token && signedIn) void previewInvite(token).then(setState);
  }, [token, signedIn]);

  if (!token) return <div className="alert error">{tr('business.join.noLink')}</div>;
  if (!signedIn) {
    return (
      <>
        <p>{tr('business.join.signInFirst')}</p>
        <p>
          <a className="btn" href="/sign-in?returnTo=%2Fjoin">
            {tr('common.signIn')}
          </a>{' '}
          <a className="btn secondary" href="/register">
            {tr('auth.noAccount')}
          </a>
        </p>
      </>
    );
  }
  if (state.status === 'error') {
    return (
      <div className="alert error" role="alert">
        {tr(errorMessageKey(state.code) ?? 'common.error')}
      </div>
    );
  }
  if (state.status !== 'preview') return <p className="muted">{tr('common.loading')}</p>;
  const name = state.businessName[locale];
  const sep = locale === 'ar' ? '، ' : ', ';
  return (
    <>
      <p>
        {tr('business.join.intro', {
          business: name,
          permissions: state.permissions.map((p) => tr(`permission.${p}` as MessageKey)).join(sep),
        })}
      </p>
      {state.contactMatches ? (
        <button
          className="btn"
          type="button"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            const result = await acceptInvite(token);
            setBusy(false);
            if ('businessId' in result) {
              try {
                sessionStorage.removeItem(KEY);
              } catch {
                // Nothing kept.
              }
              window.location.assign(`/business/${result.businessId}/dashboard`);
            } else setState({ status: 'error', code: result.code });
          }}
        >
          {tr('business.join.accept')}
        </button>
      ) : (
        <div className="alert error" role="alert">
          {tr('error.invitationOtherContact')}
        </div>
      )}
    </>
  );
}
