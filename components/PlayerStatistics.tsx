import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { PlayerStats } from '../utils/playerStatistics';

const errorLabels = ['Attack', 'Block', 'Serve', 'Reception', 'Dig', 'Setting'];

export function PlayerStatistics({ stats }: { stats: PlayerStats | null | undefined }) {
  const [period, setPeriod] = useState('Match');
  const [expanded, setExpanded] = useState('');
  if (!stats) return null;
  const options = ['Match', ...stats.sets.map(n => 'Set ' + n)];
  const index = Math.max(0, options.indexOf(period));
  return <View style={s.card}>
    <Text style={s.title}>Player statistics</Text>
    <View style={s.row}>
      {options.map((label, i) => <Pressable key={label} accessibilityRole="button"
        accessibilityState={{ selected: i === index }} onPress={() => setPeriod(label)}
        style={[s.tab, i === index && s.selected]}>
        <Text style={[s.text, i === index && s.white]}>{label}</Text>
      </Pressable>)}
    </View>
    <Text style={s.hint}>Attacks show kills / attempts. Tap a player for errors by skill.</Text>
    <View style={s.row}>
      {['Pts', 'Attacks', 'Blocks', 'Aces', 'Errors'].map(label =>
        <Text key={label} style={[s.cell, s.hint]}>{label}</Text>)}
    </View>
    {stats.players.map(player => {
      const values = player.scores[index];
      const open = expanded === player.id;
      return <Pressable key={player.id} accessibilityRole="button" disabled={!values}
        accessibilityState={{ expanded: open }} style={s.player}
        onPress={() => setExpanded(open ? '' : player.id)}>
        <View style={s.row}>
          <Text style={s.side}>{player.side}</Text>
          <Text style={[s.text, s.name]}>{player.name}</Text>
          {!!values && <Text style={s.side}>{open ? '−' : '+'}</Text>}
        </View>
        {values ? <View style={s.row}>
          <Text style={[s.cell, s.side]}>{values[0]}</Text>
          <Text style={s.cell}>{values[1]}/{values[2]}</Text>
          {values.slice(3, 6).map((v, i) => <Text style={s.cell} key={i}>{v}</Text>)}
        </View> : <Text style={s.hint}>Incomplete statistics</Text>}
        {open && values && <View style={s.errors}>
          {errorLabels.map((label, i) => <Text style={s.error} key={label}>{label} · {values[i + 6]}</Text>)}
        </View>}
      </Pressable>;
    })}
  </View>;
}

const s = StyleSheet.create({
  card: { backgroundColor: 'white', padding: 14, borderRadius: 12, gap: 10 },
  title: { fontSize: 15, fontWeight: '700', color: '#213347' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  tab: { flex: 1, borderRadius: 8, paddingVertical: 9, alignItems: 'center', backgroundColor: '#edf2f5' },
  selected: { backgroundColor: '#00675c' },
  white: { color: 'white' },
  text: { color: '#213347', fontSize: 14, fontWeight: '600' },
  name: { flex: 1, marginLeft: 6 },
  hint: { color: '#526479', fontSize: 12, lineHeight: 17 },
  side: { fontWeight: '700', color: '#00675c', fontSize: 15 },
  player: { borderTopColor: '#e1e7ed', borderTopWidth: 1, paddingTop: 8, gap: 7 },
  cell: { textAlign: 'center', flex: 1, fontSize: 14, color: '#213347', fontVariant: ['tabular-nums'] },
  errors: { backgroundColor: '#f2f5f7', borderRadius: 8, padding: 8, flexDirection: 'row', flexWrap: 'wrap' },
  error: { width: '50%', color: '#213347', fontSize: 13, lineHeight: 22 },
});
