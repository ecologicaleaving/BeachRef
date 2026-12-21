import React, { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { entryGroups, loadEntries, type Entry } from '../services/teamEntries';
import { FlagImage } from './FlagImage';

import type { DrawId } from '../utils/upcomingDraws';

function Choice({ label, selected, choose }: { label: string; selected: boolean; choose: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={choose}
    style={[s.choice, selected && s.active]}>
    <Text style={[s.bold, selected && s.white]}>{label}</Text>
  </Pressable>;
}

function Team({ team, phase }: { team: Entry; phase: number }) {
  const position = phase === 2 ? team.rank : phase === 0 ? team.mainSeed : team.qualificationSeed;
  return <View style={[s.row, s.team]}>
    <Text style={[s.num, s.rank]}>{position ?? '—'}</Text>
    <View style={s.fill}>
      <Text style={s.bold}>{team.name}</Text>
      <View style={s.row}>
        {team.countries.map(code => <React.Fragment key={code}>
          <FlagImage countryCode={code} showPlaceholder={false} /><Text style={s.small}>{code}</Text>
        </React.Fragment>)}
        {team.main && team.qualification && <Text style={s.tag}>{phase ? 'To main draw' : 'Qualifier'}</Text>}
      </View>
    </View>
    <Text style={s.num}>{team.points ?? '—'}</Text>
    {phase < 2 && <Text style={s.num}>{team.rank ?? '—'}</Text>}
    {phase === 1 && <Text style={s.num}>{team.qualificationPoints ?? '—'}</Text>}
  </View>;
}

function List({ entries }: { entries: Entry[] }) {
  const groups = React.useMemo(() => entryGroups(entries), [entries]);
  const [selected, select] = useState<number | null>(null);
  const phase = selected ?? Math.max(0, groups.findIndex(g => g.length));
  const group = groups[phase]!;
  if (!entries.length) return <Text style={s.small}>No registered teams published by VIS yet.</Text>;
  return <>
    <View style={s.row}>
      {['Main draw', 'Qualification', 'Other'].map((label, i) =>
        <Choice key={label} label={label + ' ' + groups[i]!.length} selected={phase === i} choose={() => select(i)} />)}
    </View>
    <Text style={s.small}>Entry is the VIS entry rank. Pts are the pair’s entry points. A dash means unavailable.</Text>
    {phase === 1 && <Text style={s.small}>Q seed and Q pts refer to qualifying only.</Text>}
    {phase === 2 && <Text style={s.small}>Registered teams without a confirmed place in either draw.</Text>}
    <View style={s.card}>
      <View style={[s.row, s.head]}>
        <Text style={[s.num, s.small]}>{phase === 2 ? 'Entry' : phase ? 'Q seed' : 'Seed'}</Text>
        <Text style={[s.fill, s.small]}>Team</Text>
        <Text style={[s.num, s.small]}>Pts</Text>
        {phase < 2 && <Text style={[s.num, s.small]}>Entry</Text>}
        {phase === 1 && <Text style={[s.num, s.small]}>Q pts</Text>}
      </View>
      {group.map(team => <Team key={team.id} team={team} phase={phase} />)}
      {!group.length && <Text style={s.team}>No teams listed for this phase.</Text>}
    </View>
  </>;
}

export function TeamEntries({ draws, loading = false }: { draws: DrawId[]; loading?: boolean }) {
  const [selection, choose] = useState('');
  const current = draws.find(d => d.no === selection) ?? draws[0];
  const query = useQuery({
    queryKey: ['vis-entries', current?.no], queryFn: () => loadEntries(current!.no),
    enabled: !!current, staleTime: 600000, gcTime: 3600000,
    retry: false, refetchOnWindowFocus: false, refetchOnReconnect: false,
  });
  if (!current) return loading ? <ActivityIndicator /> : <Text style={s.small}>No tournament draws available yet.</Text>;
  return <View style={s.panel}>
    <View style={s.row}>
      {draws.map(d => {
        const label = d.gender === '0' ? 'Men' : d.gender === '1' ? 'Women' : 'Draw';
        const duplicate = draws.some(other => other.no !== d.no && other.gender === d.gender);
        return <Choice key={d.no} label={duplicate ? label + ' ' + d.no : label}
          selected={current.no === d.no} choose={() => choose(d.no)} />;
      })}
      <Pressable accessibilityRole="button" accessibilityLabel="Refresh teams" disabled={query.isFetching}
        onPress={() => void query.refetch()} style={s.refresh}>
        {query.isFetching ? <ActivityIndicator /> : <Text style={s.rank}>↻</Text>}
      </Pressable>
    </View>
    {query.isError && <Text style={s.small}>Could not refresh teams. Please retry.</Text>}
    {query.data && <List key={current.no} entries={query.data} />}
  </View>;
}

const s = StyleSheet.create({
  panel: { gap: 10, padding: 10, paddingBottom: 90 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 5, flexWrap: 'wrap' },
  choice: { flexGrow: 1, backgroundColor: 'white', paddingHorizontal: 6, paddingVertical: 11, borderRadius: 10, alignItems: 'center' },
  active: { backgroundColor: '#18181b' },
  refresh: { padding: 8, minWidth: 36, alignItems: 'center' },
  bold: { fontSize: 13, fontWeight: '700', color: '#213347' },
  white: { color: 'white' },
  small: { color: '#526479', fontSize: 12, lineHeight: 16 },
  card: { backgroundColor: 'white', borderRadius: 12, overflow: 'hidden' },
  head: { backgroundColor: '#e1e7ed', padding: 7 },
  team: { paddingHorizontal: 7, paddingVertical: 10, borderTopWidth: 1, borderColor: '#e1e7ed' },
  num: { width: 40, fontSize: 13, color: '#213347', textAlign: 'center', fontVariant: ['tabular-nums'] },
  rank: { fontWeight: '700', fontSize: 16, color: '#00675c' },
  tag: { color: '#00675c', fontSize: 11, fontWeight: '600' },
  fill: { flex: 1, gap: 4 },
});
