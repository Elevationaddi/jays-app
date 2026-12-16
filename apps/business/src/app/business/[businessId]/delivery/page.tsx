import { Workspace, aedInput, loadBusiness } from '../../../../components/Workspace';
import { serverApi } from '../../../../lib/api';
import { translator } from '../../../../lib/i18n';
import { DELIVERY_METHODS, RETURN_WINDOW_MAX_DAYS, RETURN_WINDOW_MIN_DAYS } from '@jays/domain';
import { saveDeliveryZones, saveReturnPolicy } from '../catalog-actions';

type Search = Promise<Record<string, string | undefined>>;

export default async function DeliveryPage({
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
  const path = `/business/${businessId}/delivery`;
  const frame = { locale, business, tab: 'delivery' as const, path, title: tr('delivery.title') };
  if (!business.myCapabilities.includes('storefront.manage')) {
    return (
      <Workspace {...frame}>
        <div className="alert info">{tr('business.team.noAccess')}</div>
      </Workspace>
    );
  }
  const api = await serverApi();
  const [emirates, zones, returns] = await Promise.all([
    api.emirates(),
    api.deliveryZones(businessId),
    api.returnPolicy(businessId),
  ]);
  const byKey = new Map(zones.items.map((z) => [`${z.emirate}:${z.method}`, z]));
  return (
    <Workspace
      {...frame}
      title={tr('joie.delivery.title')}
      subtitle={tr('joie.delivery.subtitle')}
      actions={
        <button className="btn compact" type="submit" form="zones">
          {tr('delivery.save')}
        </button>
      }
      intro={tr('delivery.intro')}
      error={query['error']}
      notice={query['saved'] ? tr('common.saved') : undefined}
    >
      <form action={saveDeliveryZones} id="zones">
        <input type="hidden" name="businessId" value={businessId} />
        <div className="zone-grid">
          {emirates.items.map((e) => {
            const on = DELIVERY_METHODS.some((m) => byKey.has(`${e.code}:${m}`));
            return (
              <section key={e.code} className={`zone-card${on ? '' : ' off'}`}>
                <div className="zone-head">
                  <h2>{e.name[locale]}</h2>
                  <span className={`badge ${on ? 'active' : ''}`}>
                    {on ? tr('joie.delivery.active') : tr('joie.delivery.off')}
                  </span>
                </div>
                {DELIVERY_METHODS.map((method) => {
                  const z = byKey.get(`${e.code}:${method}`);
                  const k = method === 'standard' ? e.code : `${e.code}-${method}`;
                  const label = `${e.name[locale]} · ${tr(`delivery.method.${method}`)}`;
                  return (
                    <fieldset key={k} className="zone-method">
                      <legend>
                        <label className="check">
                          <input
                            type="checkbox"
                            name={`on-${k}`}
                            aria-label={label}
                            defaultChecked={Boolean(z)}
                          />
                          <span>{tr(`delivery.method.${method}`)}</span>
                        </label>
                      </legend>
                      <div className="zone-fields">
                        <label>
                          <span>{tr('delivery.fee')}</span>
                          <input
                            name={`fee-${k}`}
                            type="text"
                            aria-label={`${tr('delivery.fee')}: ${label}`}
                            dir="ltr"
                            inputMode="decimal"
                            defaultValue={
                              z ? aedInput(z.feeFils) : method === 'express' ? '30.00' : '15.00'
                            }
                          />
                        </label>
                        <label>
                          <span>{tr('delivery.freeOver')}</span>
                          <input
                            name={`free-${k}`}
                            type="text"
                            aria-label={`${tr('delivery.freeOver')}: ${label}`}
                            dir="ltr"
                            inputMode="decimal"
                            defaultValue={z?.freeOverFils ? aedInput(z.freeOverFils) : ''}
                          />
                        </label>
                        <label>
                          <span>{tr('joie.delivery.days')}</span>
                          <span className="zone-days">
                            <input
                              name={`min-${k}`}
                              aria-label={`${tr('delivery.minDays')}: ${label}`}
                              type="number"
                              min={0}
                              max={30}
                              dir="ltr"
                              defaultValue={z?.minDays ?? (method === 'express' ? 0 : 1)}
                            />
                            <span aria-hidden="true">–</span>
                            <input
                              name={`max-${k}`}
                              aria-label={`${tr('delivery.maxDays')}: ${label}`}
                              type="number"
                              min={0}
                              max={30}
                              dir="ltr"
                              defaultValue={z?.maxDays ?? (method === 'express' ? 1 : 3)}
                            />
                          </span>
                        </label>
                      </div>
                    </fieldset>
                  );
                })}
              </section>
            );
          })}
        </div>
      </form>
      <section
        className="panel"
        id="returns"
        style={{ marginTop: 24 }}
        aria-labelledby="returns-title"
      >
        <h2 id="returns-title">{tr('returnPolicy.title')}</h2>
        <p className="muted">{tr('returnPolicy.intro', { days: RETURN_WINDOW_MIN_DAYS })}</p>
        <form action={saveReturnPolicy}>
          <input type="hidden" name="businessId" value={businessId} />
          <div className="field">
            <label htmlFor="windowDays">{tr('returnPolicy.window')}</label>
            <input
              id="windowDays"
              name="windowDays"
              type="number"
              min={RETURN_WINDOW_MIN_DAYS}
              max={RETURN_WINDOW_MAX_DAYS}
              dir="ltr"
              style={{ width: 90 }}
              defaultValue={returns.windowDays}
              required
            />
          </div>
          <div className="field">
            <label htmlFor="noteEn">{tr('returnPolicy.noteEn')}</label>
            <textarea
              id="noteEn"
              name="noteEn"
              maxLength={500}
              rows={2}
              defaultValue={returns.note?.en ?? ''}
            />
          </div>
          <div className="field">
            <label htmlFor="noteAr">{tr('returnPolicy.noteAr')}</label>
            <textarea
              id="noteAr"
              name="noteAr"
              dir="rtl"
              maxLength={500}
              rows={2}
              defaultValue={returns.note?.ar ?? ''}
            />
          </div>
          <p className="muted">{tr('returnPolicy.excluded')}</p>
          <button className="btn" type="submit">
            {tr('common.save')}
          </button>
        </form>
      </section>
    </Workspace>
  );
}
