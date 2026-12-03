import type { Mode } from '@jays/domain';
import { colors, minTouchTarget, radius } from '@jays/ui';
import { Pressable, StyleSheet, View } from 'react-native';
import { Text } from './Text';
import { useApp } from '../context';

/** Persistent, accessible Shop Products / Book Services switch shown in every main tab. */
export function ModeSwitch() {
  const { state, dispatch, tr } = useApp();
  const option = (mode: Mode) => {
    const selected = state.mode === mode;
    return (
      <Pressable
        key={mode}
        accessibilityRole="tab"
        accessibilityState={{ selected }}
        onPress={() => dispatch({ type: 'chooseMode', mode })}
        style={({ pressed }) => [
          styles.option,
          selected && styles.selected,
          pressed && { opacity: 0.85 },
        ]}
      >
        <Text style={[styles.text, selected && styles.selectedText]}>
          {tr(mode === 'shop' ? 'mode.shop' : 'mode.services')}
        </Text>
      </Pressable>
    );
  };
  return (
    <View accessibilityRole="tablist" accessibilityLabel={tr('mode.switch')} style={styles.track}>
      {option('shop')}
      {option('services')}
    </View>
  );
}

// JOIE design: a squared two-part switch outlined in coffee bean; the chosen mode is filled.
const styles = StyleSheet.create({
  track: {
    flexDirection: 'row',
    borderWidth: 1,
    borderColor: colors.ink,
    borderRadius: radius.xs,
    overflow: 'hidden',
    backgroundColor: colors.surfaceRaised,
  },
  option: {
    flex: 1,
    minHeight: minTouchTarget,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 8,
  },
  selected: { backgroundColor: colors.ink },
  text: { color: colors.text, fontSize: 15, fontWeight: '600' },
  selectedText: { color: colors.textOnDark },
});
