import React from 'react';
import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import NavigationHeader from '../components/navigation/NavigationHeader';
import { useTournamentLevels, saveLevels, useGeography, saveGeography } from '../hooks/useTournamentLevels';
import { defaults, levels, type Level } from '../utils/tournamentLevels';
import { confederations, nations } from '../utils/tournamentGeography';
import { colors } from '../theme/tokens';

const labels: Record<Level, [string, string]> = {
  world: ['World', 'World Championships, Olympics and Beach Pro Tour'],
  continental: ['Continental', 'AVC, CAVB, CEV, CSV and NORCECA competitions'],
  zonal: ['Zonal', 'Regional tours and zone championships'],
  national: ['National', 'Domestic tours and national championships'],
  other: ['Other', 'Events without a recognized level'],
};

function Chip({ title, checked, onPress, hint = '', disabled = false }: {
  title: string; checked: boolean; onPress: () => void; hint?: string; disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox" accessibilityLabel={title} accessibilityHint={hint}
      aria-checked={checked} disabled={disabled} onPress={onPress}
      style={({ pressed }) => [styles.chip, checked && styles.selected, pressed && styles.pressed]}
    >
      <Text style={[styles.mark, checked && styles.on]}>{checked ? '✓' : '+'}</Text>
      <Text style={[styles.label, checked && styles.on]}>{title}</Text>
    </Pressable>
  );
}

function toggle<T extends string>(values: readonly T[], code: T) {
  return values.includes(code) ? values.filter(v => v !== code) : [...values, code];
}

const names = typeof Intl.DisplayNames === 'function'
  ? new Intl.DisplayNames(['en'], { type: 'region' }) : null;
const nationName = (code: string) => names?.of(code) || code;
const sortedNations = [...nations].sort((a, b) => nationName(a).localeCompare(nationName(b)));

function NationPicker({ selected, change }: { selected: string[]; change: (codes: string[]) => void }) {
  const [query, setQuery] = React.useState('');
  const [open, setOpen] = React.useState(false);
  const term = query.trim().toLowerCase();
  const results = sortedNations.filter(code => !selected.includes(code) &&
    (nationName(code).toLowerCase().includes(term) || code.toLowerCase() === term));
  function choose(code: string) {
    change([...selected, code]);
    setQuery('');
    setOpen(false);
  }
  return (
    <View style={styles.group}>
      <Text style={styles.subheading}>National · Host nations</Text>
      <View style={styles.panel}>
        <Chip title="All nations" checked={!selected.length} onPress={() => change([])} />
        {selected.map(code => (
          <Chip key={code} title={nationName(code)} checked onPress={() => change(toggle(selected, code))} />
        ))}
      </View>
      <View style={styles.searchRow}>
        <TextInput accessibilityLabel="Search nations" placeholder="Search nations" style={styles.input}
          value={query} onFocus={() => setOpen(true)} onPressIn={() => setOpen(true)}
          onChangeText={text => { setQuery(text); setOpen(true); }}
          onSubmitEditing={() => { if (results.length === 1 && results[0]) choose(results[0]); }}
        />
        {open && <Pressable accessibilityRole="button" onPress={() => { setOpen(false); setQuery(''); }}>
          <Text style={styles.link}>Close</Text>
        </Pressable>}
      </View>
      {open && (
        <ScrollView style={styles.results} keyboardShouldPersistTaps="handled" nestedScrollEnabled>
          {results.map(code => (
            <Pressable key={code} accessibilityRole="button" accessibilityLabel={'Add ' + nationName(code)}
              onPress={() => choose(code)} style={styles.result}>
              <Text style={styles.label}>{nationName(code)}</Text>
              <Text style={styles.mark}>+</Text>
            </Pressable>
          ))}
          {!results.length && <Text style={styles.empty}>No more matching nations</Text>}
        </ScrollView>
      )}
    </View>
  );
}

export default function Settings() {
  const router = useRouter();
  const selected = useTournamentLevels();
  const { zonal, national } = useGeography();
  function reset(selection: readonly Level[]) {
    saveGeography([], []);
    saveLevels(selection);
  }
  return (
    <View style={styles.page}>
      <NavigationHeader title="Settings" showStatusBar={false} />
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <Text accessibilityRole="header" style={styles.heading}>Tournament levels</Text>
        <Text style={styles.body}>Choose one or more levels. Changes save automatically.</Text>
        <View style={styles.panel}>
          {levels.map((level) => {
            const checked = selected.includes(level);
            const [title, description] = labels[level];
            return (
              <Chip key={level} title={title} hint={description} checked={checked}
                disabled={checked && selected.length === 1} onPress={() => saveLevels(toggle(selected, level))} />
            );
          })}
        </View>
        <View style={styles.actions}>
          <Pressable accessibilityRole="button" onPress={() => reset(levels)}>
            <Text style={styles.link}>Select all</Text>
          </Pressable>
          <Pressable accessibilityRole="button" onPress={() => reset(defaults)}>
            <Text style={styles.link}>Restore defaults</Text>
          </Pressable>
        </View>
        {selected.includes('zonal') && (
          <View style={styles.group}>
            <Text style={styles.subheading}>Zonal · Confederations</Text>
            <View style={styles.panel}>
              <Chip title="All" hint="All confederations" checked={!zonal.length}
                onPress={() => saveGeography([], national)} />
              {confederations.map(code => (
                <Chip key={code} title={code} checked={zonal.includes(code)}
                  onPress={() => saveGeography(toggle(zonal, code), national)} />
              ))}
            </View>
          </View>
        )}
        {selected.includes('national') && (
          <NationPicker selected={national} change={codes => saveGeography(zonal, codes)} />
        )}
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
  group: { marginBottom: 20, gap: 10 },
  subheading: { fontWeight: '700', fontSize: 17, color: colors.primary },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  input: { flex: 1, fontSize: 16, color: colors.primary, backgroundColor: 'white', borderWidth: 1,
    borderColor: '#bac8d5', borderRadius: 10, minHeight: 44, paddingHorizontal: 12 },
  results: { maxHeight: 188, borderRadius: 10, backgroundColor: 'white' },
  result: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between',
    minHeight: 46, paddingHorizontal: 12, borderBottomWidth: 1, borderColor: '#e2e8f0' },
  empty: { padding: 12, color: '#475569' },
  actions: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 },
  link: { paddingVertical: 15, color: colors.primary, fontSize: 15, fontWeight: '600' },
  button: { backgroundColor: colors.primary, alignItems: 'center', borderRadius: 10, padding: 15 },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
});
