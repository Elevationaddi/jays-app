import type { TaxDocument } from '@jays/contracts';
import { colors } from '@jays/ui';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { BackRow, PageTitle, Skeleton } from '../components/joie';
import { Text } from '../components/Text';
import { Tabs } from '../components/Tabs';
import { Banner, Screen } from '../components/ui';
import { useApp } from '../context';
import { money } from '../format';

/** /documents/detail: one invoice or credit note from a seller, with its VAT. */
export function DocumentScreen() {
  const { state, api, dispatch, tr } = useApp();
  const L = state.locale;
  const [doc, setDoc] = useState<TaxDocument | 'error' | null>(null);
  useEffect(() => {
    if (!state.documentId) return;
    api
      .myDocument(state.documentId)
      .then(setDoc)
      .catch(() => setDoc('error'));
  }, [api, state.documentId]);

  const title = (d: TaxDocument) => {
    const credit = d.kind.endsWith('credit_note');
    if (d.taxDocument) return tr(credit ? 'tax.title.taxCreditNote' : 'tax.title.taxInvoice');
    if (d.kind === 'service_fee_receipt') return tr('tax.title.receipt');
    return tr(credit ? 'tax.title.creditNote' : 'tax.title.invoice');
  };
  const date = (iso: string) =>
    new Intl.DateTimeFormat(L === 'ar' ? 'ar-AE' : 'en-AE', {
      dateStyle: 'long',
      timeZone: 'Asia/Dubai',
    }).format(new Date(iso));

  // C-24: back to where it came from, the document title, the draft notice and one invoice card
  // with seller, buyer, a line table and totals.
  return (
    <Screen bleed footer={<Tabs />}>
      <BackRow
        label={tr('common.back')}
        onPress={() => dispatch({ type: 'navigate', route: state.documentBack })}
      />
      {doc === null ? (
        <View style={st.pad}>
          <Skeleton style={{ height: 300 }} />
        </View>
      ) : doc === 'error' ? (
        <View style={st.pad}>
          <Banner kind="error">{tr('common.error')}</Banner>
        </View>
      ) : (
        <>
          <PageTitle>{title(doc)}</PageTitle>
          {!doc.rulesApproved ? (
            <View style={st.draft}>
              <Text style={st.draftText}>{tr('tax.draftBanner')}</Text>
            </View>
          ) : null}
          <View style={st.card}>
            <View style={st.rowBetween}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text style={st.strong}>{doc.seller.name[L]}</Text>
                {doc.seller.address ? <Text style={st.meta}>{doc.seller.address}</Text> : null}
                {doc.seller.trn ? (
                  <Text style={st.meta}>{tr('tax.trn', { trn: doc.seller.trn })}</Text>
                ) : null}
              </View>
              <View style={{ alignItems: 'flex-end', gap: 2 }}>
                <Text style={st.kicker}>{title(doc)}</Text>
                <Text style={st.meta}>{doc.number}</Text>
                <Text style={st.meta}>{date(doc.issuedAt)}</Text>
              </View>
            </View>
            {doc.credits ? (
              <Text style={st.meta}>{tr('tax.credits', { number: doc.credits.number })}</Text>
            ) : null}
            <View style={{ gap: 2 }}>
              <Text style={st.label}>{tr('tax.to')}</Text>
              <Text style={st.meta}>{doc.buyer.name[L]}</Text>
            </View>
            <View style={st.table}>
              {doc.lines.map((l, i) => (
                <View key={i} style={st.line}>
                  <Text style={[st.cell, { flex: 1 }]}>{l.description[L]}</Text>
                  <Text style={[st.cell, { width: 28, textAlign: 'center' }]}>{l.qty}</Text>
                  <Text style={[st.cell, st.num]}>{money(l.totalFils, L)}</Text>
                </View>
              ))}
            </View>
            <View style={{ gap: 4 }}>
              <View style={st.rowBetween}>
                <Text style={st.meta}>{tr('tax.net')}</Text>
                <Text style={[st.meta, st.num]}>{money(doc.netFils, L)}</Text>
              </View>
              <View style={st.rowBetween}>
                <Text style={st.meta}>{tr('tax.vat')}</Text>
                <Text style={[st.meta, st.num]}>{money(doc.vatFils, L)}</Text>
              </View>
              <View style={st.rowBetween}>
                <Text style={st.strong}>{tr('tax.total')}</Text>
                <Text style={[st.strong, st.num]}>{money(doc.totalFils, L)}</Text>
              </View>
            </View>
            <Text style={st.small}>
              {tr(doc.issuer === 'platform' ? 'tax.serviceFeeNote' : 'tax.intermediaryNote')}
            </Text>
          </View>
        </>
      )}
    </Screen>
  );
}

const st = StyleSheet.create({
  pad: { paddingHorizontal: 20, marginTop: 12 },
  draft: { marginHorizontal: 20, marginTop: 16, padding: 12, backgroundColor: colors.surfaceWarm },
  draftText: { fontSize: 13, color: colors.warning, lineHeight: 19 },
  card: {
    marginHorizontal: 20,
    marginTop: 16,
    padding: 16,
    backgroundColor: colors.surfaceRaised,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 16,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', gap: 12 },
  strong: { fontSize: 14, fontWeight: '600', color: colors.text },
  kicker: { fontSize: 12, fontWeight: '600', color: colors.text, textTransform: 'uppercase' },
  label: { fontSize: 12, fontWeight: '600', color: colors.text },
  meta: { fontSize: 12, color: colors.textMuted, lineHeight: 17 },
  small: { fontSize: 11, color: colors.textMuted, lineHeight: 16 },
  table: {
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderColor: colors.border,
    paddingVertical: 6,
  },
  line: { flexDirection: 'row', gap: 8, paddingVertical: 4 },
  cell: { fontSize: 13, color: colors.text },
  num: { writingDirection: 'ltr', fontVariant: ['tabular-nums'], textAlign: 'right' },
});
