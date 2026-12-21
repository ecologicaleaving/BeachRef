import React from 'react';
import { useRouter } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Switch, Text, View } from 'react-native';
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
        <Text style={styles.body}>Choose at least one level for the calendar and live list. Changes are saved in this browser.</Text>
        <View style={styles.panel}>
          {levels.map((level, i) => {
            const checked = selected.includes(level);
            const [title, description] = labels[level];
            return (
              <View key={level} style={[styles.row, i > 0 && styles.divider]}>
                <View style={styles.copy}>
                  <Text style={styles.title}>{title}</Text>
                  <Text style={styles.detail}>{description}</Text>
                </View>
                <Switch accessibilityLabel={title} value={checked}
                  disabled={checked && selected.length === 1}
                  trackColor={{ false: '#94a3b8', true: colors.primary }}
                  thumbColor="#ffffff"
                  onValueChange={on => saveLevels(on ? [...selected, level] : selected.filter(v => v !== level))}
                />
              </View>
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
  panel: { borderRadius: 14, backgroundColor: '#fff', borderColor: '#dbe3ec', borderWidth: 1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 16, padding: 16 },
  divider: { borderTopWidth: 1, borderColor: '#e2e8f0' },
  copy: { flex: 1 },
  title: { color: colors.primary, fontSize: 16, fontWeight: '600' },
  detail: { color: '#475569', fontSize: 14, lineHeight: 19, marginTop: 3 },
  actions: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 10 },
  link: { paddingVertical: 15, color: colors.primary, fontSize: 15, fontWeight: '600' },
  button: { backgroundColor: colors.primary, alignItems: 'center', borderRadius: 10, padding: 15 },
  buttonText: { color: '#fff', fontSize: 16, fontWeight: '600' },
});
