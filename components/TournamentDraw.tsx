import { FlagImage } from './FlagImage';
import { MatchSelection } from './MatchSelection';
import React, { useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { BeachMatchCore, MatchStatus } from '../types/match-v2';
import { poolTable, withLiveScore } from '../utils/drawAnalysis';
import type { BeachLive } from '../types/beach-live';
import { KnockoutBracket } from './KnockoutBracket';
import List from 'lucide-react-native/dist/esm/icons/list';
import Network from 'lucide-react-native/dist/esm/icons/network';
import Table from 'lucide-react-native/dist/esm/icons/table-2';
import Medal from 'lucide-react-native/dist/esm/icons/medal';
import { closed, shortRound, slotLabel, tournamentDraw } from '../utils/tournamentDraw';

const running = (match: BeachMatchCore) => match.status === MatchStatus.RUNNING;
type Stage = ReturnType<typeof tournamentDraw>[number]['stages'][number];

const ink = '#16283c';
const teal = '#006d65';
const muted = '#53677b';

function Choice({ label, selected, onPress, compact = false, live = false, kind = 'gender' }: {
  label: string; selected: boolean; onPress: () => void; compact?: boolean; live?: boolean;
  kind?: 'gender' | 'stage' | 'mode';
}) {
  const Icon = label === 'Bracket' ? Network : label === 'Standings' ? Table : List;
  const color = compact && selected ? 'white' : selected ? teal : muted;
  return (
    <Pressable accessibilityRole="button" accessibilityState={{ selected }} onPress={onPress}
      style={[s.choice, compact ? s.compact : s[kind], selected && (compact ? s.selected :
        kind === 'stage' ? s.underline : s.raised)]}>
      {live && <View style={s.dot} />}
      {!compact && kind === 'mode' && <Icon size={16} color={color} />}
      <Text style={[s.bold, compact && s.short, !compact && kind === 'stage' && s.tabText, { color }]}>{label}</Text>
    </Pressable>
  );
}

function SetPoints({ scores, side }: { scores: readonly number[]; side: number }) {
  return <View style={s.sets}>
    {[0, 2, 4].map(i => {
      const a = scores[i + side];
      const b = scores[i + 1 - side];
      if (!a && !b) return null;
      return <Text style={[s.point, Number(a) > Number(b) && s.winner]} key={i}>{a ?? '–'}</Text>;
    })}
  </View>;
}

// Let narrow cards wrap between partners before separating an initial from its surname.
function pairLabel(name: string) {
  return name.replace('/', '/\u200b').replace(/ ([A-Z]\.)(?=\/|$)/g, '\u00a0$1');
}

function Game({ match, compact = false }: { match: BeachMatchCore; compact?: boolean }) {
  const select = React.useContext(MatchSelection);
  const [open, setOpen] = useState(false);
  const sources = [slotLabel(match.teamAType), slotLabel(match.teamBType)];
  const live = running(match);
  const finished = match.status === MatchStatus.FINISHED;
  const result = (finished || live) && !sources.includes('Bye') ? match.result : undefined;
  const number = match.noInTournament || match.matchCode;
  const scores = result?.setScores ?? [];
  const time = (match as BeachMatchCore & { localTime?: string }).localTime?.slice(0, 5);
  return (
    <Pressable accessibilityRole="button" accessibilityState={select ? {} : { expanded: open }}
      onPress={() => select ? select(match) : setOpen(!open)} style={({ pressed }) => [s.game, compact && s.tight, (open || pressed) && s.open]}>
      <View style={s.row}>
        <View style={s.number}>
          <Text style={s.matchNo}>#{number}</Text>
          <Text style={live ? s.live : s.status}>{live ? 'LIVE' : finished ? 'FT' : time}</Text>
        </View>
        <View style={s.fill}>
          {[match.team1, match.team2].map((team, i) => {
            const name = team.teamName === 'TBD' ? '' : team.teamName;
            const source = sources[i];
            const winner = finished && result?.winner === i + 1;
            return (
              <View key={i}>
                <View style={s.row}>
                  {!!team.countryCode && name && <FlagImage countryCode={team.countryCode} showPlaceholder={false} />}
                  <Text style={[s.name, compact && s.compactName, winner && s.winner]}>
                    {name ? pairLabel(name) : source || 'TBD'}
                  </Text>
                  {result && <SetPoints scores={scores} side={i} />}
                  {result && <Text style={[s.score, compact && s.compactScore, winner && s.winningScore]}>{i ? result.team2Sets : result.team1Sets}</Text>}
                </View>
                {open && name && source && source !== 'Draw pending' && <Text style={s.small}>{source}</Text>}
              </View>
            );
          })}
        </View>
        <Text style={s.chevron}>{select ? '›' : open ? '−' : '+'}</Text>
      </View>
      {(open || !finished) && (
        <Text style={s.details}>{[match.status.toLowerCase(), match.court.courtNumber && `Court ${match.court.courtNumber}`].filter(Boolean).join('  ·  ')}</Text>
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
  const columns = Math.max(1, Math.floor((Math.min(width, 1440) - 12) / (340 * Math.max(1, fontScale))));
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
                    {['Gold', 'Bronze'].includes(medal) && <Medal size={18} color={ink} />}
                    <Text style={s.headingText}>{label}</Text>
                    <Text style={s.count}>{games.filter(closed).length}/{games.length} played</Text>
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

export function PoolView({ stage }: { stage: Stage }) {
  const { width } = useWindowDimensions();
  const [selection, choose] = useState('');
  const pool = stage.rounds.find(r => r.label === selection)
    || stage.rounds.find(r => r.games.some(running)) || stage.rounds[0]!;
  const all = selection === 'all';
  const columns = all ? Math.max(1, Math.floor(width / 740)) : 1;
  return (
    <View style={s.poolLayout}>
      <View style={s.options}>
        <Choice compact label="All" selected={all} onPress={() => choose('all')} />
        {stage.rounds.map(r => (
          <Choice key={r.label} compact label={shortRound(r.label)} selected={!all && r === pool}
            live={r.games.some(running)} onPress={() => choose(r.label)} />
        ))}
      </View>
      <View style={s.grid}>
        {(all ? stage.rounds : [pool]).map(group => <View key={group.label} style={[s.group, { width: `${100 / columns}%` }]}>
          <PoolCard pool={group} wide={width >= 680} />
        </View>)}
      </View>
    </View>
  );
}

function PoolCard({ pool, wide }: { pool: Stage['rounds'][number]; wide: boolean }) {
  const { table, settled } = poolTable(pool.games);
  return (
      <View style={[s.poolLayout, wide && s.wide]}>
      <View style={[s.card, wide && s.column]}>
        <View style={s.heading}>
          <Text style={s.headingText}>{pool.label} · Standings</Text>
        </View>
        <View style={[s.stats, s.legend]}>
          <Text style={s.place}>#</Text>
          <Text style={[s.small, s.fill]}>Team</Text>
          <Text style={s.record}>W–L</Text>
          <Text style={s.record}>Sets</Text>
          <Text style={s.points}>Points</Text>
        </View>
        {table.map(row => (
          <View key={row.country + ':' + row.name} style={[s.stats, row.won > 0 && row.place === 1 && s.leader]}>
            <Text style={s.place}>{row.won + row.lost ? row.place : '–'}</Text>
            <View style={[s.fill, s.row]}>
              {!!row.country && <FlagImage countryCode={row.country} showPlaceholder={false} />}
              <Text style={[s.team, s.fill]}>{pairLabel(row.name)}</Text>
            </View>
            <Text style={s.record}>{row.won}–{row.lost}</Text>
            <Text style={s.record}>{row.setsFor}–{row.setsAgainst}</Text>
            <Text style={s.points}>{row.complete ? row.pointsFor + '–' + row.pointsAgainst : '–'}</Text>
          </View>
        ))}
        <Text style={s.note}>{!table.length ? 'Teams pending in VIS.' : settled
          ? 'Calculated from the winners’ and elimination matches.'
          : 'Provisional · Completed matches only.'}</Text>
      </View>
      <View style={[s.card, wide && s.column]}>
        <View style={s.heading}>
          <Text style={s.headingText}>{pool.label} · Matches</Text>
          <Text style={s.count}>{pool.games.filter(closed).length}/{pool.games.length} played</Text>
        </View>
        {pool.games.map(game => <Game compact key={game.visNo} match={game} />)}
      </View>
      </View>
  );
}

function StageView({ stage, expand, initial }: { stage: Stage; expand: (() => void) | undefined; initial: boolean }) {
  const [visual, setVisual] = useState(initial || stage.label === 'Pools');
  const pools = stage.label === 'Pools';
  return (
    <>
      <View style={s.modes}>
        <Choice kind="mode" label="Match list" selected={!visual} onPress={() => setVisual(false)} />
        <Choice kind="mode" label={pools ? 'Standings' : 'Bracket'} selected={visual} onPress={() => setVisual(true)} />
        {!pools && expand && <Pressable accessibilityRole="button" accessibilityLabel="Full screen"
          style={s.choice} onPress={expand}><Text style={{ color: teal, paddingHorizontal: 8, fontSize: 13, fontWeight: '700' }}>Expand</Text></Pressable>}
      </View>
      {!visual ? <RoundList stage={stage} /> : pools
        ? <PoolView stage={stage} /> : <KnockoutBracket rounds={stage.rounds} />}
    </>
  );
}

export function TournamentDraw({ matches, loading, getLiveScore, initialEvent = '', initialStage = '', expand }: {
  initialEvent?: string; initialStage?: string; expand?: (id: string, stage: string) => void;
  matches: BeachMatchCore[]; loading: boolean; getLiveScore?: (no: number) => BeachLive | null;
}) {
  const events = useMemo(() => tournamentDraw(matches.map(m =>
    getLiveScore && !closed(m) ? withLiveScore(m, getLiveScore(Number(m.visNo))) : m
  )), [matches, getLiveScore]);
  const [eventId, setEventId] = useState(initialEvent);
  const [selection, setSelection] = useState(initialStage);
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
      <View style={s.header}>
        <View style={s.summary}>
          <View style={s.genders}>
            {events.map(e => <Choice key={e.id} label={events.some(other => other !== e && other.label === e.label)
              ? `${e.label} · ${e.id}` : e.label} selected={e === event} live={e.games.some(running)}
              onPress={() => { setEventId(e.id); setSelection(''); }} />)}
          </View>
          <View style={s.row}>
            {loading && <ActivityIndicator />}
            {!!live && <Text style={s.live}>{live} live</Text>}
            <Text style={s.small}>{done}/{games.length} played</Text>
          </View>
        </View>
        <View style={s.stages}>
          {stages.map(g => <Choice kind="stage" key={g.label} label={g.label} selected={g === stage}
            live={g.games.some(running)} onPress={() => setSelection(g.label)} />)}
        </View>
      </View>
      <StageView key={event.id + stage.label} stage={stage} initial={initialStage === stage.label}
        expand={expand ? () => expand(event.id, stage.label) : undefined} />
    </View>
  );
}

const s = StyleSheet.create({
  panel: { width: '100%', maxWidth: 1400, alignSelf: 'center', paddingHorizontal: 12, paddingBottom: 20, gap: 12 },
  header: { backgroundColor: 'white', paddingHorizontal: 14, marginHorizontal: -12, paddingTop: 10, gap: 6 },
  summary: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, alignItems: 'center', justifyContent: 'space-between' },
  genders: { flexDirection: 'row', flexWrap: 'wrap', padding: 3, backgroundColor: '#edf1f4', borderRadius: 10 },
  gender: { paddingHorizontal: 15, minHeight: 31, borderRadius: 8 },
  stages: { flexDirection: 'row', gap: 8 },
  stage: { flex: 1, borderBottomWidth: 3, borderColor: 'transparent', minHeight: 42 },
  tabText: { fontSize: 15 },
  underline: { borderColor: teal },
  modes: { flexDirection: 'row', padding: 3, borderRadius: 12, backgroundColor: '#e4e9ee', maxWidth: 480, width: '100%', alignSelf: 'center' },
  mode: { flex: 1, minHeight: 34, borderRadius: 9 },
  raised: { backgroundColor: 'white', borderWidth: 1, borderColor: '#d9e1e6' },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 3, justifyContent: 'center' },
  choice: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 5 },
  compact: { paddingHorizontal: 5, minWidth: 29, minHeight: 34, borderRadius: 17, backgroundColor: 'white', flexGrow: 1, maxWidth: 86 },
  selected: { backgroundColor: teal },
  short: { fontSize: 13 },
  bold: { fontSize: 14, fontWeight: '700' },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: '#f43f5e' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', marginHorizontal: -6 },
  group: { paddingHorizontal: 6, marginBottom: 12, gap: 12 },
  poolLayout: { gap: 12 },
  wide: { flexDirection: 'row', alignItems: 'flex-start' },
  column: { flex: 1 },
  card: { borderRadius: 15, backgroundColor: 'white', borderWidth: 1, borderColor: '#e1e7ec', overflow: 'hidden' },
  heading: { paddingHorizontal: 14, paddingVertical: 11, flexDirection: 'row', alignItems: 'center', gap: 7 },
  headingText: { fontSize: 16, letterSpacing: -0.3, fontWeight: '800', color: ink, flex: 1 },
  count: { fontSize: 12, fontWeight: '600', color: '#405569' },
  gold: { backgroundColor: '#ffedbb' },
  bronze: { backgroundColor: '#f7e1ce' },
  tight: { paddingVertical: 5, paddingHorizontal: 6 },
  compactName: { fontSize: 13, lineHeight: 16 },
  compactScore: { lineHeight: 19, width: 21 },
  game: { borderTopWidth: 1, borderColor: '#e6ebef', paddingVertical: 10, paddingHorizontal: 10 },
  open: { backgroundColor: '#e8f6f5' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  fill: { flex: 1, minWidth: 0, gap: 4 },
  number: { width: 34, alignItems: 'center', gap: 4 },
  matchNo: { fontSize: 12, color: muted, fontWeight: '600' },
  status: { fontSize: 11, color: muted, fontWeight: '700' },
  small: { fontSize: 12, color: muted },
  details: { paddingLeft: 40, paddingTop: 5, fontSize: 12, color: muted },
  live: { fontSize: 11, fontWeight: '800', color: '#bd2040' },
  name: { flex: 1, minWidth: 0, fontSize: 14, lineHeight: 18, color: muted },
  winner: { fontWeight: '700', color: ink },
  sets: { flexDirection: 'row', flexShrink: 0 },
  point: { fontSize: 13, color: muted, textAlign: 'center', width: 23, fontVariant: ['tabular-nums'] },
  score: { flexShrink: 0, fontSize: 14, fontWeight: '700', width: 25, lineHeight: 24, textAlign: 'center', borderRadius: 6, color: muted, backgroundColor: '#eef2f5' },
  winningScore: { backgroundColor: teal, color: 'white' },
  chevron: { fontSize: 21, color: '#8293a5' },
  stats: { flexDirection: 'row', paddingVertical: 8, paddingHorizontal: 8, alignItems: 'center', borderTopWidth: 1, borderColor: '#edf0f3' },
  legend: { paddingVertical: 7, backgroundColor: '#f5f7fa' },
  leader: { backgroundColor: '#e5f6f0' },
  place: { width: 23, color: teal, fontWeight: '800', textAlign: 'center', fontSize: 14, marginRight: 4 },
  team: { color: ink, fontSize: 13, fontWeight: '700' },
  record: { width: 38, fontSize: 12, textAlign: 'center', color: '#334155', fontVariant: ['tabular-nums'] },
  points: { width: 60, fontSize: 12, textAlign: 'center', color: '#334155', fontVariant: ['tabular-nums'] },
  note: { fontSize: 12, color: muted, lineHeight: 17, padding: 12, backgroundColor: '#f7f9fb' },
});
