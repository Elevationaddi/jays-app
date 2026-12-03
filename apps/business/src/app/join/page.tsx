import { TopBar } from '../../components/TopBar';
import { translator } from '../../lib/i18n';
import { hasSession } from '../../lib/session';
import { JoinInvitation } from './JoinInvitation';

/** Accepting an invitation link from a business (ADR-0046). */
export default async function JoinPage() {
  const { locale, tr } = await translator();
  const signedIn = await hasSession();
  return (
    <>
      <TopBar locale={locale} returnTo="/join" signedIn={signedIn} />
      <main className="page narrow">
        <h1>{tr('business.join.title')}</h1>
        <JoinInvitation locale={locale} signedIn={signedIn} />
      </main>
    </>
  );
}
