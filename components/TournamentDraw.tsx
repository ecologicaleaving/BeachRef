import { FlagImage } from './FlagImage';
import { MatchSelection } from './MatchSelection';
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { BeachMatchCore, MatchStatus } from '../types/match-v2';
import { poolTable, withLiveScore } from '../utils/drawAnalysis';
import type { BeachLive } from '../types/beach-live';
import { KnockoutBracket } from './KnockoutBracket';
import { colors } from '../theme/tokens';
import { closed, shortRound, slotLabel, tournamentDraw } from '../utils/tournamentDraw';

const running = (match: BeachMatchCore) => match.status === MatchStatus.RUNNING;
type Stage = ReturnType<typeof tournamentDraw>[number]['stages'][number];

function Choice({ label, selected, onPress, compact = false, live = false }: {
  label: string; selected: boolean; onPress: () => void; compact?: boolean; live?: boolean;
}) {
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress}
      style={[s.choice, compact && s.compact, selected && s.selected]}>
      {live && <View style={s.dot} />}
      <Text style={[s.bold, compact && s.short, selected && s.white]}>{label}</Text>
    </Pressable>
  );
}

function Game({ match }: { match: BeachMatchCore }) {
  const select = React.useContext(MatchSelection);
  const [open, setOpen] = useState(false);
  const sources = [slotLabel(match.teamAType), slotLabel(match.teamBType)];
  const live = running(match);
  const finished = match.status === MatchStatus.FINISHED;
  const result = (finished || live) && !sources.includes('Bye') ? match.result : undefined;
  const number = match.noInTournament || match.matchCode;
  const scores = result?.setScores ?? [];
  const sets = [];
  for (let i = 0; i + 1 < scores.length; i += 2) {
    if (scores[i] || scores[i + 1]) sets.push(`${scores[i]}–${scores[i + 1]}`);
  }
  return (
    <Pressable accessibilityRole="button" accessibilityState={select ? {} : { expanded: open }}
      onPress={() => select ? select(match) : setOpen(!open)} style={[s.game, open && s.open]}>
      <View style={s.row}>
        <View style={s.number}>
          <Text style={s.small}>#{number}</Text>
          {live && <Text style={s.live}>LIVE</Text>}
        </View>
        <View style={s.fill}>
          {[match.team1, match.team2].map((team, i) => {
            const name = team.teamName === 'TBD' ? '' : team.teamName;
            const source = sources[i];
            const winner = finished && result?.winner === i + 1;
            return (
              <View key={i}>
                <View style={s.row}>
                  <Text numberOfLines={open ? undefined : 1} style={[s.name, winner && s.winner]}>
                    {name || source || 'TBD'}
                  </Text>
                  {result && <Text style={[s.score, winner && s.winningScore]}>{i ? result.team2Sets : result.team1Sets}</Text>}
                </View>
                {open && name && source && source !== 'Draw pending' && <Text style={s.small}>{source}</Text>}
              </View>
            );
          })}
        </View>
        <Text style={s.small}>{select ? '›' : open ? '−' : '+'}</Text>
      </View>
      {(open || !finished) && (
        <Text style={s.details}>{[match.status.toLowerCase(), match.court.courtNumber && `Court ${match.court.courtNumber}`,
          sets.join('  ')].filter(Boolean).join('  ·  ')}</Text>
      )}
    </Pressable>
  );
}

function RoundList({ stage }: { stage: Stage }) {
  const [filter, setFilter] = useState('');
  const { width, fontScale } = useWindowDimensions();
  const live = stage.games.filter(running).length;
  const available = filter === 'live' ? live > 0 : stage.rounds.some(r => r.label === filter);
  const active = available ? filter : '';
  const rounds = stage.rounds.map(round => ({
    ...round, visible: active === 'live' ? round.games.filter(running) : round.games,
  })).filter(r => r.visible.length && (!active || active === 'live' || r.label === active));
  const columns = Math.max(1, Math.floor((Math.min(width, 1440) - 12) / (270 * Math.max(1, fontScale))));
  // Stack short final rounds in the same column to keep the knockout path on one row.
  const groups = rounds.map(round => [round]);
  if (stage.label === 'Draw' && columns > 1) {
    const capacity = Math.max(4, ...rounds.map(r => r.visible.length));
    while (groups.length > columns) {
      const tail = groups.slice(-2).flat();
      if (tail.reduce((sum, r) => sum + r.visible.length, 0) > capacity) break;
      groups.splice(-2, 2, tail);
    }
  }
  if (groups.length > columns) {
    const priority = (group: typeof rounds) => {
      if (group.some(r => r.visible.some(running))) return 0;
      return group.every(r => r.visible.every(closed)) ? 2 : 1;
    };
    if (stage.label === 'Draw' && stage.games.every(closed)) groups.reverse();
    else groups.sort((a, b) => priority(a) - priority(b));
  }
  return (
    <>
      <View style={s.options}>
        <Choice compact label="All" selected={!active} onPress={() => setFilter('')} />
        {live > 0 && <Choice compact live label={`Live ${live}`} selected={active === 'live'} onPress={() => setFilter('live')} />}
        {stage.rounds.map(r => (
          <Choice key={r.label} compact label={shortRound(r.label)} selected={active === r.label}
            live={r.games.some(running)} onPress={() => setFilter(active === r.label ? '' : r.label)} />
        ))}
      </View>
      <View style={s.grid}>
        {groups.map(group => (
          <View key={group[0]!.label} style={[s.group, { width: `${100 / Math.min(columns, groups.length)}%` }]}>
            {group.map(({ label, games, visible }) => {
              const medal = shortRound(label);
              return (
                <View key={label} style={s.card}>
                  <View style={[s.heading, medal === 'Gold' && s.gold, medal === 'Bronze' && s.bronze]}>
                    <Text style={s.headingText}>{label} · {games.filter(closed).length}/{games.length}</Text>
                  </View>
                  {visible.map(match => <Game key={match.visNo} match={match} />)}
                </View>
              );
            })}
          </View>
        ))}
      </View>
    </>
  );
}

function PoolView({ stage }: { stage: Stage }) {
  const [selection, choose] = useState('');
  const pool = stage.rounds.find(r => r.label === selection)
    || stage.rounds.find(r => r.games.some(running)) || stage.rounds[0]!;
  const { table, settled } = poolTable(pool.games);
  return (
    <>
      <View style={s.options}>
        {stage.rounds.map(r => (
          <Choice key={r.label} compact label={shortRound(r.label)} selected={r === pool}
            live={r.games.some(running)} onPress={() => choose(r.label)} />
        ))}
      </View>
      <View style={s.card}>
        <View style={s.heading}>
          <Text style={s.headingText}>{pool.label} · Standings</Text>
        </View>
        <View style={s.stats}>
          <Text style={s.place}>#</Text>
          <Text style={[s.small, s.fill]}>Team</Text>
          <Text style={s.record}>W–L</Text>
          <Text style={s.record}>Sets</Text>
          <Text style={s.points}>Points</Text>
        </View>
        {table.map(row => (
          <View key={row.country + ':' + row.name} style={s.stats}>
            <Text style={s.place}>{row.won + row.lost ? row.place : '–'}</Text>
            <View style={s.fill}>
              <Text style={s.team}>{row.name}</Text>
              {!!row.country && <View style={s.row}>
                <FlagImage countryCode={row.country} showPlaceholder={false} />
                <Text style={s.small}>{row.country}</Text>
              </View>}
            </View>
            <Text style={s.record}>{row.won}–{row.lost}</Text>
            <Text style={s.record}>{row.setsFor}–{row.setsAgainst}</Text>
            <Text style={s.points}>{row.complete ? row.pointsFor + '–' + row.pointsAgainst : '–'}</Text>
          </View>
        ))}
        <Text style={s.note}>{!table.length ? 'Teams pending in VIS.' : settled
          ? 'Calculated from the winners’ and elimination matches. Points show rallies won and lost.'
          : 'Provisional · Completed matches only. Ordered by wins, fewer losses, then set and rally ratios when available.'}</Text>
      </View>
      <View style={s.card}>
        <View style={s.heading}>
          <Text style={s.headingText}>{pool.label} · Matches · {pool.games.filter(closed).length}/{pool.games.length}</Text>
        </View>
        {pool.games.map(game => <Game key={game.visNo} match={game} />)}
      </View>
    </>
  );
}

function StageView({ stage }: { stage: Stage }) {
  const [visual, setVisual] = useState(false);
  const pools = stage.label === 'Pools';
  return (
    <>
      <View style={s.options}>
        <Choice label="Match list" selected={!visual} onPress={() => setVisual(false)} />
        <Choice label={pools ? 'Standings' : 'Bracket'} selected={visual} onPress={() => setVisual(true)} />
      </View>
      {!visual ? <RoundList stage={stage} /> : pools
        ? <PoolView stage={stage} /> : <KnockoutBracket rounds={stage.rounds} />}
    </>
  );
}

export function TournamentDraw({ matches, loading, getLiveScore }: {
  matches: BeachMatchCore[]; loading: boolean; getLiveScore?: (no: number) => BeachLive | null;
}) {
  const events = useMemo(() => tournamentDraw(matches.map(m =>
    getLiveScore && !closed(m) ? withLiveScore(m, getLiveScore(Number(m.visNo))) : m
  )), [matches, getLiveScore]);
  const [eventId, setEventId] = useState('');
  const [selection, setSelection] = useState('');
  const event = events.find(e => e.id === eventId) || events.find(e => e.games.some(running)) || events[0];
  if (!event) return loading ? <ActivityIndicator /> :
    <Text style={s.panel}>No matches available from VIS. Use refresh to try again.</Text>;

  const { games, stages } = event;
  const stage = stages.find(g => g.label === selection)
    || stages.find(g => g.games.some(running))
    || stages.find(g => !g.games.every(closed))
    || stages[stages.length - 1]!;
  const done = games.filter(closed).length;
  const live = games.filter(running).length;

  return (
    <View style={s.panel}>
      {events.length > 1 && <View style={s.options}>
        {events.map(e => <Choice key={e.id} label={events.some(other => other !== e && other.label === e.label)
          ? `${e.label} · ${e.id}` : e.label} selected={e === event} live={e.games.some(running)}
          onPress={() => { setEventId(e.id); setSelection(''); }} />)}
      </View>}
      <View style={s.row}>
        <Text style={s.small}>{done}/{games.length} VIS matches closed · {live} live</Text>
        <View style={s.track}><View style={{ backgroundColor: colors.success, height: 5, width: `${100 * done / games.length}%` }} /></View>
        {loading && <ActivityIndicator />}
      </View>
      <View style={s.options}>
        {stages.map(g => <Choice key={g.label} label={g.label} selected={g === stage}
          live={g.games.some(running)} onPress={() => setSelection(g.label)} />)}
      </View>
      <StageView key={event.id + stage.label} stage={stage} />
    </View>
  );
}

const s = StyleSheet.create({
  stats: { flexDirection: 'row', paddingVertical: 9, paddingHorizontal: 6, alignItems: 'center',
    borderBottomWidth: 1, borderColor: '#e2e8f0' },
  place: { width: 22, color: '#006b63', fontWeight: '700', textAlign: 'center', fontSize: 13 },
  team: { color: colors.primary, fontSize: 13, fontWeight: '600' },
  record: { width: 38, fontSize: 12, textAlign: 'center', color: '#334155' },
  points: { width: 62, fontSize: 12, textAlign: 'center', color: '#334155' },
  note: { fontSize: 12, color: '#475569', lineHeight: 17, padding: 10 },
  panel: { padding: 10, gap: 9, width: '100%', maxWidth: 1440, alignSelf: 'center' },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 5 },
  choice: { flexGrow: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4,
    paddingHorizontal: 8, minHeight: 38, borderRadius: 9, backgroundColor: 'white' },
  compact: { paddingHorizontal: 4, minWidth: 32, minHeight: 34, borderWidth: 1, borderColor: '#d9dce1' },
  selected: { backgroundColor: colors.primary, borderColor: colors.primary },
  white: { color: 'white' },
  short: { fontSize: 12 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#ef4444' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -4 },
  group: { paddingHorizontal: 4, marginBottom: 9, gap: 9 },
  card: { borderRadius: 10, backgroundColor: 'white', overflow: 'hidden' },
  heading: { paddingHorizontal: 11, paddingVertical: 7, backgroundColor: '#e3e7ed' },
  headingText: { fontSize: 13, fontWeight: '700', color: colors.primary },
  gold: { backgroundColor: '#fbe29a' },
  bronze: { backgroundColor: '#f4d7be' },
  game: { borderTopWidth: 1, borderColor: '#e7e8ec', paddingVertical: 6, paddingHorizontal: 9 },
  open: { backgroundColor: '#f0f6ff' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 7 },
  fill: { flex: 1, minWidth: 0, gap: 2 },
  number: { width: 33 },
  track: { flex: 1, backgroundColor: '#dce3e8', borderRadius: 3, overflow: 'hidden' },
  small: { fontSize: 12, color: colors.textSecondary },
  details: { paddingLeft: 40, paddingTop: 4, fontSize: 12, color: colors.textSecondary },
  live: { fontSize: 11, fontWeight: '800', color: '#bb2020' },
  name: { flex: 1, fontSize: 14, lineHeight: 20, color: colors.textSecondary },
  bold: { fontWeight: '600', color: colors.primary },
  winner: { fontWeight: '700', color: colors.primary },
  score: { fontSize: 13, width: 22, lineHeight: 20, textAlign: 'center', borderRadius: 4, color: colors.textSecondary },
  winningScore: { fontWeight: '700', backgroundColor: '#dcf5e6', color: colors.success },
});
