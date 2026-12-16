import type { TaxDocumentSummary } from '@jays/contracts';
import { useEffect, useState } from 'react';
import { colors } from '@jays/ui';
import { FileText } from 'lucide-react-native';
import { Pressable, View } from 'react-native';
import { Text } from './Text';
import { Eyebrow } from './joie';
import { useApp } from '../context';
import { money } from '../format';
import type { Route } from '../state';

/** The invoices and credit notes the sellers issued for an order or appointment (D3). */
export function Invoices({
  orderId,
  bookingId,
  back,
}: {
  orderId?: string;
  bookingId?: string;
  back: Route;
}) {
  const { state, api, dispatch, tr } = useApp();
  const [docs, setDocs] = useState<TaxDocumentSummary[] | null>(null);
  useEffect(() => {
    api
      .myDocuments({ ...(orderId ? { orderId } : {}), ...(bookingId ? { bookingId } : {}) })
      .then((p) => setDocs(p.items))
      .catch(() => setDocs([]));
  }, [api, orderId, bookingId]);
  if (!docs || docs.length === 0) return null;
  // JOIE: an eyebrow and underlined document links (C-18, C-20 "Tax invoice").
  return (
    <View style={{ gap: 4, marginTop: 8 }}>
      <Eyebrow>{tr('tax.documents')}</Eyebrow>
      {docs.map((d) => (
        <Pressable
          key={d.id}
          accessibilityRole="link"
          onPress={() => dispatch({ type: 'openDocument', documentId: d.id, back })}
          style={{ flexDirection: 'row', gap: 8, alignItems: 'center', minHeight: 44 }}
        >
          <FileText size={18} color={colors.text} strokeWidth={1.5} />
          <Text
            style={{
              flex: 1,
              fontSize: 14,
              fontWeight: '600',
              color: colors.text,
              textDecorationLine: 'underline',
            }}
          >
            {tr(d.kind === 'customer_credit_note' ? 'tax.title.creditNote' : 'tax.title.invoice')}{' '}
            {d.number}
          </Text>
          <Text style={{ fontSize: 14, color: colors.textMuted, writingDirection: 'ltr' }}>
            {money(d.totalFils, state.locale)}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
