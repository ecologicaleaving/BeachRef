import React from 'react';
import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import NavigationHeader from '../components/navigation/NavigationHeader';
import { useTournamentLevels, saveLevels } from '../hooks/useTournamentLevels';
import { defaults, levels, type Level } from '../utils/tournamentLevels';
import { colors } from '../theme/tokens';

const labels: Record<Level, [string, string]> = {
  world: ['World', 'World Championships, Olympics and Beach Pro Tour'],
  continental: ['Continental', 'AVC, CAVB, CEV, CSV and NORCECA competitions'],
  zonal: ['Zonal', 'Regional tours and zone championships'],
  national: ['National', 'Domestic tours and national championships'],
  other: ['Other', 'Events without a recognized level'],
};

export default function Settings() {
  const router = useRouter();
  const selected = useTournamentLevels();
  return (
    <View style={styles.page}>
      <NavigationHeader title="Settings" showStatusBar={false} />
      <ScrollView contentContainerStyle={styles.content}>
        <Text accessibilityRole="header" style={styles.heading}>Tournament levels</Text>
        <Text style={styles.body}>Choose one or more levels. Changes save automatically.</Text>
        <View style={styles.panel}>
          {levels.map((level) => {
            const checked = selected.includes(level);
            const [title, description] = labels[level];
            return (
              <Pressable
                key={level}
                accessibilityRole="checkbox"
                accessibilityLabel={title}
                accessibilityHint={description}
                aria-checked={checked}
                disabled={checked && selected.length === 1}
                onPress={() => saveLevels(checked ? selected.filter(v => v !== level) : [...selected, level])}
                style={({ pressed }) => [styles.chip, checked && styles.selected, pressed && styles.pressed]}
              >
                <Text style={[styles.mark, checked && styles.on]}>{checked ? '✓' : '+'}</Text>
                <Text style={[styles.label, checked && styles.on]}>{title}</Text>
              </Pressable>
            );
          })}
        </View>
        <View style={styles.actions}>
          <Pressable accessibilityRole="button" onPress={() => saveLevels(levels)}>
            <Text style={styles.link}>Select all</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => saveLevels(defaults)}>
            <Text style={styles.link}>Restore defaults</Text>
          </Pressable>
        </View>
        <Pressable accessibilityRole="button" style={styles.button}
          onPress={() => router.navigate('/tournament-selection')}>
          <Text style={styles.buttonText}>View tournaments</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: '#f5f7fa' },
  content: { width: '100%', maxWidth: 600, alignSelf: 'center', padding: 20, paddingBottom: 48 },
  heading: { fontSize: 24, fontWeight: '700', color: colors.primary, marginBottom: 6 },
  body: { fontSize: 15, lineHeight: 22, color: '#475569', marginBottom: 20 },
  panel: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6,
    minHeight: 44, paddingHorizontal: 13, borderRadius: 24, borderWidth: 1,
    borderColor: '#bac8d5', backgroundColor: '#fff',
  },
  selected: { backgroundColor: '#006b63', borderColor: '#006b63' },
  pressed: { opacity: 0.8 },
  mark: { width: 16, textAlign: 'center', fontSize: 18, color: '#526579' },
  label: { fontSize: 15, fontWeight: '600', color: '#334155' },
  on: { color: '#fff' },
  actions: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 },
  link: { paddingVertical: 15, color: colors.primary, fontSize: 15, fontWeight: '600' },
  button: { backgroundColor: colors.primary, alignItems: 'center', borderRadius: 10, padding: 15 },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
});
