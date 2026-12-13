import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { BeachMatchCore, MatchStatus } from '../types/match-v2';
import { colors } from '../theme/tokens';
import { closed, slotLabel, tournamentDraw } from '../utils/tournamentDraw';

function Choice({ label, selected, onPress }: { label: string; selected: boolean; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress}
      style={[s.choice, selected && { backgroundColor: colors.primary }]}>
      <Text style={[s.bold, selected && { color: 'white' }]}>{label}</Text>
    </Pressable>
  );
}

function Game({ match }: { match: BeachMatchCore }) {
  const sources = [slotLabel(match.teamAType), slotLabel(match.teamBType)];
  const live = match.status === MatchStatus.RUNNING;
  const finished = match.status === MatchStatus.FINISHED;
  const result = finished && !sources.includes('Bye') ? match.result : undefined;
  const status = live ? 'LIVE' : finished ? 'Finished' : match.status.toLowerCase();
  return (
    <View style={s.game}>
      <Text style={[s.small, live && s.winner]}>#{match.noInTournament || match.matchCode} · {status}</Text>
      {[match.team1, match.team2].map((team, i) => {
        const name = team.teamName === 'TBD' ? '' : team.teamName;
        const source = sources[i];
        const winner = result?.winner === i + 1;
        return (
          <View style={s.row} key={i}>
            <View style={{ flex: 1 }}>
              <Text style={winner ? s.winner : s.name}>{name || source || 'TBD'}</Text>
              {name && source && source !== 'Draw pending' && <Text style={s.small}>{source}</Text>}
            </View>
            {result && <Text style={winner ? s.winner : s.name}>{i ? result.team2Sets : result.team1Sets}</Text>}
          </View>
        );
      })}
    </View>
  );
}

export function TournamentDraw({ matches, loading }: { matches: BeachMatchCore[]; loading: boolean }) {
  const events = useMemo(() => tournamentDraw(matches), [matches]);
  const [eventId, setEventId] = useState('');
  const [selection, setSelection] = useState('');
  const { width } = useWindowDimensions();
  const event = events.find(e => e.id === eventId) || events[0];
  if (!event) return loading ? <ActivityIndicator /> :
    <Text style={s.panel}>No matches available from VIS. Use refresh to try again.</Text>;

  const { games, stages } = event;
  const stage = stages.find(g => g.label === selection)
    || stages.find(g => g.games.some(m => m.status === MatchStatus.RUNNING))
    || stages.find(g => !g.games.every(closed))
    || stages[stages.length - 1]!;
  const done = games.filter(closed).length;
  const live = games.filter(m => m.status === MatchStatus.RUNNING).length;
  const bracket = stage.label !== 'Pools';
  const rounds = stage.rounds.map(group => (
    <View key={group.label} style={bracket ? { width: Math.min(300, width * 0.78) } : s.pool}>
      <Text style={s.heading}>{group.label} · {group.games.filter(closed).length}/{group.games.length}</Text>
      {group.games.map(match => <Game key={match.visNo} match={match} />)}
    </View>
  ));

  return (
    <View style={s.panel}>
      {events.length > 1 && <View style={s.options}>
        {events.map(e => <Choice key={e.id} label={events.some(other => other !== e && other.label === e.label)
          ? `${e.label} · ${e.id}` : e.label} selected={e === event}
          onPress={() => { setEventId(e.id); setSelection(''); }} />)}
      </View>}
      <View style={s.row}>
        <Text style={s.bold}>{done}/{games.length} VIS matches closed · {live} live</Text>
        {loading && <ActivityIndicator />}
      </View>
      <View style={s.track}><View style={{ backgroundColor: colors.success, height: 6, width: `${100 * done / games.length}%` }} /></View>
      <View style={s.options}>
        {stages.map(g => <Choice key={g.label} label={g.label} selected={g === stage} onPress={() => setSelection(g.label)} />)}
      </View>
      {bracket ? (
        <ScrollView key={event.id + stage.label} horizontal showsHorizontalScrollIndicator contentContainerStyle={s.columns}>
          {rounds}
        </ScrollView>
      ) : <View style={s.options}>{rounds}</View>}
    </View>
  );
}

const s = StyleSheet.create({
  panel: { padding: 14, gap: 12 },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  columns: { gap: 12, paddingBottom: 14 },
  pool: { flexGrow: 1, flexBasis: 280, maxWidth: 480 },
  choice: { paddingHorizontal: 14, paddingVertical: 12, borderRadius: 22, backgroundColor: 'white' },
  heading: { color: colors.primary, fontSize: 17, fontWeight: '700', marginVertical: 10 },
  game: { borderRadius: 12, padding: 12, backgroundColor: 'white', marginBottom: 10, gap: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  track: { backgroundColor: '#dce3e8', borderRadius: 3, overflow: 'hidden' },
  small: { fontSize: 12, color: colors.textSecondary },
  name: { color: colors.textPrimary },
  bold: { fontWeight: '600', color: colors.primary },
  winner: { fontWeight: '700', color: colors.success },
});
