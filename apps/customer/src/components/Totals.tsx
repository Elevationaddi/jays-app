import { colors, spacing } from '@jays/ui';
import { StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { useApp } from '../context';
import { money } from '../format';

/**
 * Subtotal, delivery, JOIE's service fee (ADR-0049; only for stores on a plan), VAT (included in
 * prices) and total, from server-computed amounts.
 */
export function Totals({
  t,
}: {
  t: {
    subtotalFils: number;
    deliveryFils: number;
    discountFils: number;
    taxFils: number;
    serviceFeeFils?: number;
    serviceFeeVatFils?: number;
    totalFils: number;
  };
}) {
  const { state, tr } = useApp();
  const row = (label: string, value: string, strong = false) => (
    <View style={styles.row} key={label}>
      <Text style={[styles.text, strong && styles.strong]}>{label}</Text>
      <Text style={[styles.text, strong && styles.strong]}>{value}</Text>
    </View>
  );
  return (
    <View style={{ gap: 6 }}>
      {row(tr('money.subtotal'), money(t.subtotalFils, state.locale))}
      {row(
        tr('money.delivery'),
        t.deliveryFils ? money(t.deliveryFils, state.locale) : tr('money.free'),
      )}
      {t.discountFils ? row(tr('money.discount'), `−${money(t.discountFils, state.locale)}`) : null}
      {t.serviceFeeFils
        ? row(
            tr('money.serviceFee'),
            money(t.serviceFeeFils + (t.serviceFeeVatFils ?? 0), state.locale),
          )
        : null}
      {row(tr('money.total'), money(t.totalFils, state.locale), true)}
      {row(tr('money.vat'), money(t.taxFils, state.locale))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: spacing[2] },
  text: { color: colors.textMuted, fontSize: 15 },
  strong: { color: colors.text, fontWeight: '600', fontSize: 17 },
});
