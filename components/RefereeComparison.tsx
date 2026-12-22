import type { RoundRoles } from '../utils/refereeRounds';
import React, { useEffect, useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { privateComparison, watchCoachSession } from '../services/auth/AccessService';
import { stats } from '../theme/refereeStats';
import { colors } from '../theme/tokens';
import { categoryLabel } from '../utils/englishLabels';
import { FlagImage } from './FlagImage';

type Official = { vis_referee_no: string; referee_name: string | null; federation_code: string | null };
type Totals = {
  id: string; season: number | null; assignments: number; tournaments: number;
  r1: number; r2: number; finals: number; bronze: number; semis: number; quarters: number;
  rounds: Record<string, RoundRoles>;
  shared: number; levels: Record<string, number>;
};
type Props = { officials: Official[]; season: number | null };
const normalize = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function RefereeComparison(props: Props) {
  const [allowed, setAllowed] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | undefined;
    async function check() {
      try {
        const sub = await watchCoachSession(() => {
          active = false;
          setAllowed(false);
          setOpen(false);
        });
        if (!active) return sub.unsubscribe();
        unsubscribe = () => sub.unsubscribe();
        const permission = await privateComparison();
        if (active) setAllowed(permission === true);
      } catch {
        if (active) setAllowed(false);
      }
    }
    void check();
    return () => { active = false; unsubscribe?.(); };
  }, []);
  if (!allowed) return null;
  return <>
    <Pressable style={s.launch} onPress={() => setOpen(true)} accessibilityRole="button">
      <Text style={s.launchText}>Compare referees</Text>
      <Text style={s.private}>Private  ›</Text>
    </Pressable>
    {open && <Dialog {...props} close={() => setOpen(false)} />}
  </>;
}

function Dialog({ officials, season, close }: Props & { close: () => void }) {
  const [left, setLeft] = useState<Official>();
  const [right, setRight] = useState<Official>();
  const [side, setSide] = useState<'A' | 'B' | null>('A');
  const [search, setSearch] = useState('');
  const [year, setYear] = useState(season);
  const [data, setData] = useState<Totals[]>([]);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!left || !right) return;
    let active = true;
    async function load(a: string, b: string) {
      try {
        const result = await privateComparison(a, b);
        if (!Array.isArray(result) || !result.length) throw new Error('Comparison unavailable');
        if (active) setData(result);
      } catch {
        if (active) setFailed(true);
      }
    }
    void load(left.vis_referee_no, right.vis_referee_no);
    return () => { active = false; };
  }, [left, right, attempt]);

  function choose(person: Official) {
    if (person !== (side === 'A' ? left : right)) {
      setData([]);
      setFailed(false);
    }
    if (side === 'A') setLeft(person);
    else setRight(person);
    setSearch('');
    setSide(side === 'A' && !right ? 'B' : side === 'B' && !left ? 'A' : null);
  }

  const excluded = side === 'A' ? right : left;
  const terms = normalize(search.trim()).split(/\s+/);
  const choices = side ? officials.filter(r => {
    if (r.vis_referee_no === excluded?.vis_referee_no) return false;
    const label = normalize([r.referee_name, r.federation_code, r.vis_referee_no].join(' '));
    return terms.every(t => label.includes(t));
  }).slice(0, 25) : [];
  const years = Array.from(new Set([...data.map(d => d.season), year]))
    .filter((n): n is number => n !== null).sort((a,b) => b-a);
  const find = (person?: Official) => data.find(d => d.id === person?.vis_referee_no && d.season === year);
  return <Modal visible animationType="slide" onRequestClose={close}>
    <View style={s.page}>
      <View style={s.container}>
        <View style={s.header}>
          <Text style={s.title}>Compare referees</Text>
          <Pressable onPress={close} hitSlop={8}><Text style={s.action}>Close</Text></Pressable>
        </View>
        <View style={s.pair}>
          {(['A','B'] as const).map(letter => {
            const person = letter === 'A' ? left : right;
            return <Pressable key={letter} style={[s.person, side === letter && s.focus]}
              onPress={() => { setSide(letter); setSearch(''); }}>
              <View style={s.inline}>
                <Text style={s.action}>{letter}</Text>
                {!!person?.federation_code && <FlagImage federationCode={person.federation_code} showPlaceholder={false} />}
                <Text style={s.meta}>{person?.federation_code}</Text>
              </View>
              <Text style={s.name}>{person ? person.referee_name || '#' + person.vis_referee_no : 'Select referee'}</Text>
              {person && <Text style={s.meta}>VIS {person.vis_referee_no} · Change</Text>}
            </Pressable>;
          })}
        </View>
        {side ? <>
          <View style={s.header}>
            <Text style={s.name}>Choose referee {side}</Text>
            {left && right && <Pressable onPress={() => setSide(null)}><Text style={s.action}>Cancel</Text></Pressable>}
          </View>
          <TextInput style={s.input} placeholder="Name, federation or VIS number" value={search} onChangeText={setSearch} />
          <ScrollView key={side + search} keyboardShouldPersistTaps="handled">
            {!choices.length && <Text style={s.hint}>No matching referees</Text>}
            {choices.map(r => <Pressable key={r.vis_referee_no} style={s.choice} onPress={() => choose(r)}>
              <Text style={s.name}>{r.referee_name || '—'}</Text>
              <Text style={s.meta}>{r.federation_code} · VIS {r.vis_referee_no}</Text>
            </Pressable>)}
            {choices.length === 25 && <Text style={s.hint}>Search to narrow the list.</Text>}
          </ScrollView>
        </> : failed ? <Pressable style={s.choice} onPress={() => { setFailed(false); setAttempt(n => n + 1); }}>
          <Text style={s.action}>Comparison unavailable. Tap to retry.</Text>
        </Pressable> : !data.length ? <Text style={s.hint}>Loading comparison…</Text> : <>
          <ScrollView horizontal style={s.periods} showsHorizontalScrollIndicator={false}>
            {[null, ...years].map(y => <Pressable key={y ?? 'career'} onPress={() => setYear(y)}
              style={[s.period, year === y && s.selected]}>
              <Text style={year === y ? s.active : s.action}>{y ?? 'Career'}</Text>
            </Pressable>)}
          </ScrollView>
          <Results key={year ?? 'career'} a={find(left)} b={find(right)} />
        </>}
      </View>
    </View>
  </Modal>;
}

function Results({ a, b }: { a: Totals | undefined; b: Totals | undefined }) {
  const categories = Array.from(new Set([...Object.keys(a?.levels || {}), ...Object.keys(b?.levels || {})]));
  const total = (c: string) => (a?.levels[c] ?? 0) + (b?.levels[c] ?? 0);
  const row = (label: string, value: (t: Totals) => number, format: 'count' | 'percent' | 'average' = 'count') => {
    const x = a && value(a);
    const y = b && value(b);
    const display = (n?: number) => n == null || !Number.isFinite(n) ? '—'
      : format === 'percent' ? Math.round(n) + '%' : format === 'average' ? n.toFixed(1) : n.toLocaleString('en-US');
    const compare = x != null && y != null && display(x) !== display(y);
    return <View key={label} style={s.row}>
      <Text style={[s.number, compare && x > y && s.high]}>{display(x)}</Text>
      <Text style={s.label}>{label}</Text>
      <Text style={[s.number, compare && y > x && s.high]}>{display(y)}</Text>
    </View>;
  };
  const phaseBlock = (label: string, phase: string, key: 'finals' | 'bronze' | 'semis' | 'quarters') => {
    const count = (t: Totals, role: keyof RoundRoles) => t.rounds[phase]?.[role] ?? 0;
    const has = (role: keyof RoundRoles) => [a, b].some(t => t && count(t, role) > 0);
    return <>
      <Text style={s.section}>{label}</Text>
      {row('Total', t => t[key])}
      {row('R1 · First referee', t => count(t, 'r1'))}
      {row('R2 · Second referee', t => count(t, 'r2'))}
      {has('unknown') && row('Unknown role', t => count(t, 'unknown'))}
      {has('cup') && row('Cup tie matches', t => count(t, 'cup'))}
      {has('cup') && row('Other matches', t => t[key] - count(t, 'cup'))}
    </>;
  };
  return <ScrollView contentContainerStyle={s.results}>
    {(!a || !b) && <Text style={s.hint}>A dash means no record for this season.</Text>}
    <Text style={s.section}>Assignments</Text>
    {row('Total', t => t.assignments)}
    {row('Tournaments', t => t.tournaments)}
    {row('Per tournament', t => t.assignments / t.tournaments, 'average')}
    {row('First referee', t => t.r1)}
    {row('Second referee', t => t.r2)}
    {row('First referee %', t => 100 * t.r1 / t.assignments, 'percent')}
    <Text style={s.shared}>Matches together · {a?.shared ?? b?.shared ?? '—'}</Text>
    {phaseBlock('Gold medal matches', 'Finale', 'finals')}
    {phaseBlock('Bronze medal matches', 'Finale 3o posto', 'bronze')}
    {phaseBlock('Semifinals', 'Semifinale', 'semis')}
    {phaseBlock('Quarterfinals', 'Quarti', 'quarters')}
    <Text style={s.hint}>Each match in a Nations or Continental Cup tie counts separately. Scheduled placeholders are excluded from these rounds.</Text>
    <Text style={s.section}>Tournament level</Text>
    {categories.sort((x,y) => total(y)-total(x)).map(c => row(categoryLabel(c), t => t.levels[c] ?? 0))}
    <Text style={s.hint}>Only assignments with VIS referee IDs. Higher values are highlighted. Coverage is partial in 2014 and earlier.</Text>
  </ScrollView>;
}

const s = StyleSheet.create({
  launch: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', backgroundColor: stats.tint, borderRadius: 10, padding: 12, marginBottom: 12 },
  launchText: { color: stats.accent, fontWeight: '800', fontSize: 15 },
  private: { color: stats.accent, fontSize: 12, fontWeight: '600' },
  page: { flex: 1, backgroundColor: stats.canvas, alignItems: 'center' },
  container: { flex: 1, width: '100%', maxWidth: 700, padding: 12 },
  header: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingVertical: 10 },
  title: { color: stats.ink, fontSize: 21, fontWeight: '800' },
  pair: { flexDirection: 'row', gap: 8 },
  person: { flex: 1, borderRadius: 12, padding: 10, backgroundColor: colors.surface, borderColor: stats.edge, borderWidth: 1, gap: 4 },
  focus: { borderColor: stats.accent, backgroundColor: stats.tint },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  action: { color: stats.accent, fontSize: 14, fontWeight: '700' },
  name: { color: stats.ink, fontSize: 15, lineHeight: 19, fontWeight: '700' },
  meta: { color: stats.muted, fontSize: 12, lineHeight: 17 },
  input: { backgroundColor: colors.surface, fontSize: 15, padding: 12, borderRadius: 10, borderWidth: 1, borderColor: stats.edge, marginBottom: 8 },
  choice: { padding: 12, borderBottomWidth: 1, borderColor: stats.edge, backgroundColor: colors.surface, gap: 3 },
  hint: { color: stats.muted, fontSize: 13, lineHeight: 18, marginVertical: 10 },
  periods: { flexGrow: 0, flexShrink: 0, marginVertical: 10 },
  period: { paddingHorizontal: 14, paddingVertical: 10, borderRadius: 10, marginRight: 6, backgroundColor: colors.surface },
  selected: { backgroundColor: stats.accent },
  active: { color: colors.surface, fontWeight: '700' },
  results: { paddingBottom: 36 },
  section: { padding: 12, backgroundColor: stats.ink, color: colors.surface, fontWeight: '700', borderTopLeftRadius: 12, borderTopRightRadius: 12, marginTop: 6 },
  row: { flexDirection: 'row', alignItems: 'center', paddingVertical: 9, backgroundColor: colors.surface, borderBottomWidth: 1, borderColor: stats.track },
  label: { flex: 2, textAlign: 'center', fontSize: 13, color: stats.ink, fontWeight: '500' },
  number: { flex: 1, textAlign: 'center', fontSize: 16, color: stats.ink, fontVariant: ['tabular-nums'] },
  high: { color: stats.accent, fontWeight: '800' },
  shared: { textAlign: 'center', padding: 12, backgroundColor: stats.tint, fontWeight: '700', color: stats.accent },
});
