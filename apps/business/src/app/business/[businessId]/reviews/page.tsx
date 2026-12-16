import Link from 'next/link';
import { Workspace, loadBusiness } from '../../../../components/Workspace';
import { serverApi } from '../../../../lib/api';
import { translator } from '../../../../lib/i18n';
import { replyToReview, reportReview } from '../aftercare-actions';

type Search = Promise<Record<string, string | undefined>>;

/**
 * Reviews (docs/03-business.md; T10): reply publicly (a new reply supersedes the last, history is
 * kept) or report a review to moderation. Merchants can never hide or edit a review.
 */
export default async function ReviewsPage({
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
  const path = `/business/${businessId}/reviews`;
  const frame = { locale, business, tab: 'reviews' as const, path, title: tr('reviews.title') };
  if (!business.myCapabilities.includes('reviews.respond')) {
    return (
      <Workspace {...frame}>
        <div className="alert info">{tr('business.team.noAccess')}</div>
      </Workspace>
    );
  }
  const page = await (
    await serverApi()
  ).businessReviews(businessId, {
    limit: 30,
    ...(query['cursor'] ? { cursor: query['cursor'] } : {}),
  });
  const date = new Intl.DateTimeFormat(locale === 'ar' ? 'ar-AE' : 'en-AE', {
    dateStyle: 'medium',
    timeZone: 'Asia/Dubai',
  });
  const counts = [5, 4, 3, 2, 1].map((n) => ({
    n,
    count: page.items.filter((r) => r.rating === n).length,
  }));
  const rated = page.items.length;
  const avg = rated ? page.items.reduce((sum, r) => sum + r.rating, 0) / rated : 0;
  const maxCount = Math.max(1, ...counts.map((c) => c.count));
  return (
    <Workspace
      {...frame}
      subtitle={
        rated
          ? tr('joie.reviews.subtitle', {
              avg: avg.toFixed(1),
              n: `${rated}${page.nextCursor ? '+' : ''}`,
            })
          : undefined
      }
      error={query['error']}
      notice={query['saved'] ? tr('reviews.saved') : undefined}
    >
      {page.items.length === 0 ? <p className="muted">{tr('reviews.empty')}</p> : null}
      <div className="panel-grid wide-left">
        <div className="panel-stack">
          {page.items.map((r) => (
            <section key={r.id} className="panel review">
              <div className="panel-head">
                <p>
                  <strong>{r.author ?? tr('reviews.anonymous')}</strong>
                  <span className="muted"> · {r.subject[locale]}</span>
                </p>
                <span className="panel-note">{date.format(new Date(r.createdAt))}</span>
              </div>
              <p className="stars" aria-label={tr('reviews.stars', { n: r.rating })}>
                {'★'.repeat(r.rating)}
                <span>{'★'.repeat(5 - r.rating)}</span>
                {r.status === 'hidden' ? (
                  <span className="badge canceled">{tr('reviews.hidden')}</span>
                ) : null}
                {r.reported ? (
                  <span className="badge pending_approval">{tr('reviews.reported')}</span>
                ) : null}
              </p>
              {r.body ? <p>{r.body}</p> : null}
              {r.replies.length > 0 ? (
                <div className="reply-box">
                  <strong>{tr('reviews.yourReply')}:</strong>{' '}
                  {r.replies[r.replies.length - 1]?.body}
                  {r.replies.length > 1 ? (
                    <details>
                      <summary>{tr('reviews.history', { n: r.replies.length - 1 })}</summary>
                      <ul>
                        {r.replies.slice(0, -1).map((p, i) => (
                          <li key={i}>
                            <span className="muted">{date.format(new Date(p.at))}</span> {p.body}
                          </li>
                        ))}
                      </ul>
                    </details>
                  ) : null}
                </div>
              ) : null}
              <div className="action-row">
                <form action={replyToReview} className="action-row grow">
                  <input type="hidden" name="businessId" value={businessId} />
                  <input type="hidden" name="reviewId" value={r.id} />
                  <label className="sr-only" htmlFor={`reply-${r.id}`}>
                    {tr('reviews.reply')}
                  </label>
                  <input
                    id={`reply-${r.id}`}
                    name="body"
                    type="text"
                    required
                    maxLength={2000}
                    placeholder={tr('reviews.replyPlaceholder')}
                  />
                  <button className="btn compact">{tr('reviews.reply')}</button>
                </form>
                {!r.reported ? (
                  <details className="inline-details">
                    <summary>{tr('reviews.report')}</summary>
                    <form action={reportReview} className="action-row">
                      <input type="hidden" name="businessId" value={businessId} />
                      <input type="hidden" name="reviewId" value={r.id} />
                      <label className="sr-only" htmlFor={`report-${r.id}`}>
                        {tr('reviews.reportReason')}
                      </label>
                      <input
                        id={`report-${r.id}`}
                        name="reason"
                        type="text"
                        required
                        minLength={3}
                        maxLength={1000}
                        placeholder={tr('reviews.reportReason')}
                      />
                      <button className="btn secondary compact">{tr('reviews.sendReport')}</button>
                    </form>
                  </details>
                ) : null}
              </div>
            </section>
          ))}
        </div>
        {rated ? (
          <section className="panel" aria-labelledby="breakdown-title">
            <h2 id="breakdown-title">{tr('joie.reviews.breakdown')}</h2>
            <ul className="rating-bars">
              {counts.map((c) => (
                <li key={c.n}>
                  <span>{c.n}</span>
                  <span className="bar" aria-hidden="true">
                    <span style={{ width: `${(c.count / maxCount) * 100}%` }} />
                  </span>
                  <span>{c.count}</span>
                </li>
              ))}
            </ul>
            <p className="panel-note">{tr('joie.reviews.note')}</p>
          </section>
        ) : null}
      </div>
      {page.nextCursor ? (
        <p>
          <Link href={`${path}?cursor=${encodeURIComponent(page.nextCursor)}`}>
            {tr('common.more')}
          </Link>
        </p>
      ) : null}
    </Workspace>
  );
}
