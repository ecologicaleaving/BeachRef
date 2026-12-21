import { FlagImage } from './FlagImage';
import { PlayerStatistics } from './PlayerStatistics';
import React from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { loadSetDetails, type SetFields } from '../services/matchSetDetails';
import type { BeachLive } from '../types/beach-live';
import { MatchStatus, type BeachMatchCore } from '../types/match-v2';
import { gameNo, teamName, withLiveScore } from '../utils/drawAnalysis';
import { slotLabel } from '../utils/tournamentDraw';
import { getChallengeRefereeSync } from '../utils/challengeRefereeSync';
import { getSupportingOfficialsSync } from '../utils/matchOfficialsSync';

type Game = BeachMatchCore & {
  localDate?: string; localTime?: string;
  DurationSet1?: string; DurationSet2?: string; DurationSet3?: string;
};

function duration(seconds: number) {
  if (!seconds) return '—';
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}

function officials(game: Game) {
  const list = game.refereeAssignments.map(r => ({
    role: r.function, name: r.refereeName, federationCode: r.federationCode ?? '',
  }));
  const challenge = getChallengeRefereeSync(game);
  if (challenge && !list.some(r => r.role === 'Challenge Referee')) {
    list.push({ role: 'Challenge Referee', ...challenge });
  }
  return list;
}

const supportRoles = {
  SC: 'Scorer', ASC: 'Assistant scorer', LJ1: 'Line judge 1', LJ2: 'Line judge 2',
  LJ3: 'Line judge 3', LJ4: 'Line judge 4',
};

function Official({ role, name, federationCode }: { role: string; name: string; federationCode: string }) {
  return <View style={s.section}>
    <Text style={s.note}>{role}</Text>
    <View style={s.inline}>
      {!!federationCode && <FlagImage countryCode={federationCode} showPlaceholder={false} />}
      <Text style={[s.text, s.fill]}>{[name, federationCode].filter(Boolean).join(' · ')}</Text>
    </View>
  </View>;
}

function Officials({ game }: { game: Game }) {
  const [open, setOpen] = React.useState(false);
  const refs = officials(game);
  const support = getSupportingOfficialsSync(game);
  if (!refs.length && !support.length) return null;
  return <View style={s.card}>
    <Text style={s.label}>Match officials</Text>
    {refs.map(r => <Official key={r.role} {...r} />)}
    {!!support.length && <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }}
      style={[s.section, s.row]} onPress={() => setOpen(!open)}>
      <Text style={s.label}>Scorers & line judges</Text>
      <Text style={s.score}>{open ? '−' : '+'}</Text>
    </Pressable>}
    {open && support.map(r => <Official key={r.role} {...r} role={supportRoles[r.role]} />)}
  </View>;
}

const metrics = [
  ['Timeouts', 'NbTimeout'], ['Set points', 'NbSetPoints'],
  ['Challenges requested', 'NbChallengeRequested'], ['Challenges used', 'NbChallengeUsed'],
] as const;

function SetStats({ fields }: { fields: SetFields | undefined }) {
  if (!fields) return null;
  return <>{metrics.map(([label, prefix]) => {
    const a = fields[prefix + 'TeamA'];
    const b = fields[prefix + 'TeamB'];
    if (!a && !b) return null;
    return <View style={s.row} key={prefix}>
      <Text style={s.note}>{label}</Text><Text style={s.note}>{a ?? '—'}  /  {b ?? '—'}</Text>
    </View>;
  })}</>;
}

function setsFor(game: Game, extra: SetFields[]) {
  const scores = game.result?.setScores ?? [];
  const times = [game.DurationSet1, game.DurationSet2, game.DurationSet3];
  return times.flatMap((time, i) => {
    const fields = extra.find(item => Number(item.No) === i + 1);
    const a = scores[i * 2] ?? Number(fields?.PointsTeamA ?? 0);
    const b = scores[i * 2 + 1] ?? Number(fields?.PointsTeamB ?? 0);
    if (!a && !b) return [];
    const seconds = Number(time || fields?.Duration) || 0;
    return [{ n: i + 1, a, b, seconds, fields }];
  });
}

function Scores({ game, extra }: { game: Game; extra: SetFields[] }) {
  const sets = setsFor(game, extra);
  if (!sets.length) return null;
  const total = sets.reduce((r, t) => ({
    a: r.a + t.a, b: r.b + t.b, seconds: r.seconds + t.seconds,
  }), { a: 0, b: 0, seconds: 0 });
  return <View style={s.card}>
    <View style={s.row}><Text style={s.label}>Set breakdown</Text><Text style={s.note}>A / B  ·  min:sec</Text></View>
    {sets.map(set => <View key={set.n} style={s.section}>
      <View style={s.row}>
        <Text style={s.text}>Set {set.n}</Text>
        <Text style={s.score}>{set.a} – {set.b}</Text>
        <Text style={s.text}>{duration(set.seconds)}</Text>
      </View>
      <SetStats fields={set.fields} />
    </View>)}
    <View style={[s.section, s.row]}>
      <Text style={s.label}>Set total</Text><Text style={s.score}>{total.a} – {total.b}</Text>
      <Text style={s.label}>{sets.every(t => t.seconds) ? duration(total.seconds) : '—'}</Text>
    </View>
  </View>;
}

function header(game: Game) {
  const gender = game.tournamentGender === '0' ? 'Men' : game.tournamentGender === '1' ? 'Women' : '';
  return [gender, game.roundName || game.round, game.court.courtNumber && 'Court ' + game.court.courtNumber]
    .filter(Boolean).join('  ·  ');
}

function useSetDetails(game: Game, live: BeachLive | null, bye: boolean) {
  const no = Number(game.visNo);
  const cached = live?.match?.no === no && (live.match.status === 'Finished' || Number(live.match.rawStatus) >= 9 || game.status !== MatchStatus.FINISHED) ? live.sets.flatMap(set =>
    set.rawAttributes ? [{ ...set.rawAttributes, No: String(set.no) }] : []) : [];
  const details = useQuery({
    queryKey: ['vis-set-details-v2', no],
    queryFn: () => loadSetDetails(no),
    enabled: game.status === MatchStatus.FINISHED && no > 0 && !bye && live?.playerStats == null && !!game.result?.winner,
    staleTime: 3600000, gcTime: 3600000, retry: false,
    refetchOnWindowFocus: false, refetchOnReconnect: false,
  });
  return { details, cached };
}

export function MatchSheet({ game, live, close }: { game: Game; live: BeachLive | null; close: () => void }) {
  const match = withLiveScore(game, live);
  const slots = [slotLabel(game.teamAType), slotLabel(game.teamBType)];
  const bye = slots.includes('Bye');
  const { details, cached } = useSetDetails(game, live, bye);
  const result = !bye && (match.status === MatchStatus.FINISHED || match.status === MatchStatus.RUNNING) && match.result;
  const when = [game.localDate, game.localTime?.slice(0, 5)].filter(Boolean).join('  ·  ');
  return <Modal transparent visible onRequestClose={close} animationType="fade">
    <View style={s.overlay}>
      <Pressable style={StyleSheet.absoluteFill} onPress={close} accessible={false} />
      <View style={s.panel}>
        <View style={[s.row, s.head]}>
          <Text style={s.title}>Match #{gameNo(game)}</Text>
          <Pressable accessibilityRole="button" onPress={close} hitSlop={10}><Text style={s.close}>Close</Text></Pressable>
        </View>
        <ScrollView contentContainerStyle={s.content}>
          <Text style={s.label}>{header(game)}</Text>
          {!!when && <Text style={s.note}>{when} · Local time</Text>}
          <View style={s.card}>
            <Text style={s.label}>{match.status === MatchStatus.RUNNING ? 'LIVE' : match.status}</Text>
            {[match.team1, match.team2].map((team, i) => {
              const name = teamName(team);
              const won = result && result.winner === i + 1;
              return <View key={i} style={[s.section, s.row]}>
                <Text style={s.note}>{i ? 'B' : 'A'}</Text>
                <View style={s.fill}>
                  <Text style={won ? s.score : s.text}>{name || slots[i] || 'TBD'}</Text>
                  <View style={s.inline}>
                    {!!team.countryCode && <FlagImage countryCode={team.countryCode} showPlaceholder={false} />}
                    <Text style={s.note}>{[team.countryCode, name && slots[i]].filter(Boolean).join(' · ')}</Text>
                  </View>
                </View>
                {result && <Text style={won ? s.score : s.text}>{i ? result.team2Sets : result.team1Sets}</Text>}
              </View>;
            })}
          </View>
          {!!result && <Scores game={match} extra={details.data?.sets ?? cached} />}
          {!!details.data?.elapsed && <Text style={s.label}>Match duration · {duration(details.data.elapsed)}</Text>}
          {details.isFetching && <Text style={s.note}>Loading set statistics…</Text>}
          {details.isError && <Text style={s.note}>Additional set statistics unavailable</Text>}
          <PlayerStatistics stats={details.data?.stats ?? (live?.match?.no === Number(game.visNo) ? live.playerStats : null)} />
          <Officials game={game} />
        </ScrollView>
      </View>
    </View>
  </Modal>;
}

const s = StyleSheet.create({
  inline: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  overlay: { flex: 1, backgroundColor: '#10192499', justifyContent: 'center', alignItems: 'center', padding: 12 },
  panel: { maxWidth: 520, width: '100%', maxHeight: '92%', backgroundColor: '#f2f5f7', borderRadius: 18, overflow: 'hidden' },
  head: { padding: 16, backgroundColor: '#18181b' },
  title: { fontSize: 19, color: 'white', fontWeight: '700' },
  close: { fontSize: 15, color: '#99f6e4', fontWeight: '700' },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  content: { padding: 14, gap: 10 },
  card: { backgroundColor: 'white', padding: 14, borderRadius: 12, gap: 10 },
  section: { borderTopColor: '#e1e7ed', borderTopWidth: 1, paddingTop: 9, gap: 5 },
  text: { color: '#213347', fontSize: 15 },
  fill: { flex: 1, gap: 3 },
  note: { color: '#526479', fontSize: 13 },
  score: { color: '#00675c', fontSize: 17, fontWeight: '700' },
  label: { color: '#213347', fontSize: 15, fontWeight: '700' },
});
