import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { Text } from './Typography/Text';
import { colors } from '../theme/tokens';
import { markHistory } from '../services/auth/AccessService';
import { readStats } from '../services/refereeStatsPages';

type Mark = { match_no: string; role: number };
type Entry = Mark & {
  local_date: string;
  tournament_name: string;
  referee_name: string;
  federation: string | null;
};
const key = (r: Mark) => r.match_no + '/' + r.role;
const normalize = (v: string) => v.normalize('NFD').replace(/[\u0300-\u036f.,]/g, '').toLowerCase();
const years = [2013, 2012, 2011, 2010, 2008];

export default function RefereeHistory() {
  const [year, setYear] = useState(2013);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [marks, setMarks] = useState(new Set<string>());
  const [filter, setFilter] = useState('');
  const [mine, setMine] = useState(false);
  const [limit, setLimit] = useState(30);
  const [busy, setBusy] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    setBusy(true);
    setError('');
    setEntries([]);
    setLimit(30);
    async function load() {
      try {
        const [rows, saved] = await Promise.all([
          readStats<Entry>('referee_history', `select=*&local_date=gte.${year}-01-01&local_date=lt.${year + 1}-01-01`),
          readStats<Mark>('referee_history_marks', 'select=match_no,role'),
        ]);
        if (!active) return;
        setEntries(rows);
        setMarks(new Set(saved.map(key)));
      } catch {
        if (active) setError('Could not load historical records.');
      } finally { if (active) setBusy(false); }
    }
    void load();
    return () => { active = false; };
  }, [year, retry]);

  async function toggle(row: Entry) {
    if (saving) return;
    setSaving(true);
    setError('');
    const id = key(row);
    const next = new Set(marks);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    try {
      await markHistory(row.match_no, row.role, next.has(id));
      setMarks(next);
    } catch {
      setError('Could not save this change.');
    } finally {
      setSaving(false);
    }
  }

  const terms = normalize(filter).trim().split(/\s+/);
  const rows = entries.filter(r => {
    if (mine && !marks.has(key(r))) return false;
    const label = normalize([r.referee_name, r.federation, r.tournament_name, r.match_no].join(' '));
    return terms.every(t => label.includes(t));
  });
  return (
    <View style={s.box}>
      <Text>Partial VIS records without referee IDs. Marks are private and do not change career totals.</Text>
      <View style={s.buttons}>
        {years.map(y => (
          <Pressable key={y} disabled={saving} onPress={() => setYear(y)} style={[s.button, year === y && s.selected]}>
            <Text style={year === y ? s.active : s.label}>{y}</Text>
          </Pressable>
        ))}
        <Pressable onPress={() => setMine(!mine)} style={[s.button, mine && s.selected]}>
          <Text style={mine ? s.active : s.label}>My marks</Text>
        </Pressable>
      </View>
      <TextInput style={s.input} placeholder="Name, federation, tournament or match number"
        value={filter} onChangeText={v => { setFilter(v); setLimit(30); }} />
      {error ? <Pressable onPress={() => setRetry(n => n + 1)}><Text>{error} Tap to reload.</Text></Pressable> :
        <Text>{busy ? 'Loading…' : `${rows.length} assignments in ${year}`}</Text>}
      {rows.slice(0, limit).map(r => (
        <View key={key(r)} style={s.row}>
          <View style={{ flex: 1 }}>
            <Text style={s.label}>{r.referee_name} · {r.federation || '—'} · R{r.role}</Text>
            <Text>{r.tournament_name}</Text>
            <Text style={s.meta}>{r.local_date} · VIS #{r.match_no}</Text>
          </View>
          <Pressable disabled={saving} onPress={() => void toggle(r)} style={s.button}>
            <Text style={s.label}>{marks.has(key(r)) ? 'Unmark' : 'Mark as mine'}</Text>
          </Pressable>
        </View>
      ))}
      {rows.length > limit && <Pressable style={s.button} onPress={() => setLimit(n => n + 30)}>
        <Text style={s.label}>Show more</Text>
      </Pressable>}
    </View>
  );
}

const s = StyleSheet.create({
  box: { padding: 16, gap: 12 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  button: { backgroundColor: colors.surfaceDisabled, borderRadius: 8, padding: 10 },
  selected: { backgroundColor: colors.primary },
  active: { color: colors.onPrimary, fontWeight: '700' },
  label: { color: colors.primary, fontWeight: '700' },
  input: { padding: 10, borderWidth: 1, borderRadius: 8, borderColor: colors.border },
  meta: { color: colors.textSecondary, fontSize: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 8,
    borderBottomWidth: 1, borderColor: colors.border },
});
