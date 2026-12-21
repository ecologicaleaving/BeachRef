import { FlagImage } from './FlagImage';
import { MatchSelection } from './MatchSelection';
import React, { useMemo, useRef, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { MatchStatus, type BeachMatchCore } from '../types/match-v2';
import { bracket, gameNo, isBronze, teamName, type Round } from '../utils/drawAnalysis';
import { shortRound, slotLabel } from '../utils/tournamentDraw';

const width = 242;
const gap = 38;
const step = width + gap;
const pitch = 132;
const top = 38;
const line = '#378980';
const bronze = '#ae632f';

function MatchBox({ game }: { game: BeachMatchCore }) {
  const select = React.useContext(MatchSelection);
  const [showSources, setShowSources] = useState(false);
  const live = game.status === MatchStatus.RUNNING;
  const finished = game.status === MatchStatus.FINISHED;
  const result = live || finished ? game.result : undefined;
  const round = shortRound(game.roundName || game.round);
  const medal = round === 'Gold' || isBronze(game);
  const sets = result?.setScores ?? [];
  const details = [];
  for (let i = 0; i + 1 < sets.length; i += 2) {
    if (sets[i] || sets[i + 1]) details.push(sets[i] + '–' + sets[i + 1]);
  }
  const slots = [slotLabel(game.teamAType), slotLabel(game.teamBType)];
  const canToggle = slots.some((slot, i) => slot && teamName(i ? game.team2 : game.team1));
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={'Match ' + gameNo(game)}
      disabled={!select && !canToggle} onPress={() => select ? select(game) : setShowSources(!showSources)}
      style={[s.box, live && s.active]}>
      <View style={[s.head, medal && (isBronze(game) ? s.bronze : s.gold)]}>
        <Text style={s.key}>#{gameNo(game)}{medal ? '  ·  ' + round : ''}</Text>
        <Text style={[s.tag, live && s.live]}>{live ? 'LIVE' : finished ? 'FT' : game.status}</Text>
      </View>
      {[game.team1, game.team2].map((team, i) => {
        const won = finished && result?.winner === i + 1;
        const source = slots[i];
        const name = teamName(team);
        return (
          <View style={[s.team, won && s.won]} key={i}>
            {!!team.countryCode && name && !showSources && <FlagImage countryCode={team.countryCode} showPlaceholder={false} />}
            <Text numberOfLines={1} style={[s.name, won && s.bold]}>
              {(showSources && source) || name || source || 'TBD'}
            </Text>
            {result && !slots.includes('Bye') && <Text style={s.bold}>{i ? result.team2Sets : result.team1Sets}</Text>}
          </View>
        );
      })}
      <Text numberOfLines={1} style={s.detail}>
        {details.join('   ') || slots.filter(Boolean).join(' • ') || (game.court.courtNumber ? 'Court ' + game.court.courtNumber : 'Time pending')}
      </Text>
    </Pressable>
  );
}

export function KnockoutBracket({ rounds }: { rounds: Round[] }) {
  const [start, setStart] = useState('');
  const scroll = useRef<ScrollView>(null);
  const first = Math.max(0, rounds.findIndex(r => r.label === start));
  const layout = useMemo(() => bracket(rounds.slice(first)), [rounds, first]);
  const choices = rounds.filter(r => !['Gold', 'Bronze'].includes(shortRound(r.label)));
  return (
    <View style={s.panel}>
      {choices.length > 1 && (
        <View style={s.choices}>
          <Text style={s.hint}>Start at</Text>
          {choices.map(r => {
            const active = rounds[first] === r;
            return (
              <Pressable key={r.label} accessibilityRole="button" aria-pressed={active}
                onPress={() => { setStart(r.label); scroll.current?.scrollTo({ x: 0, animated: false }); }}
                style={[s.choice, active && s.selected]}>
                <Text style={[s.key, active && s.white]}>{shortRound(r.label)}</Text>
              </Pressable>
            );
          })}
        </View>
      )}
      <Text style={s.hint}>Scroll across the draw. Tap a match for details.</Text>
      <ScrollView ref={scroll} horizontal showsHorizontalScrollIndicator nestedScrollEnabled>
        <View style={{ width: step * layout.columns.length - gap, height: top + pitch * layout.height }}>
          {layout.columns.map((column, i) => (
            <Text key={column.label} style={[s.heading, { left: i * step }]}>{column.label}</Text>
          ))}
          {layout.links.map(({ from, to, side, loser }) => {
            const x = from.column * step + width;
            const winner = from.game.result?.winner;
            const offset = winner ? ((winner === 2) !== loser ? 67 : 38) : (loser ? 78 : 50);
            const y = top + from.row * pitch + offset;
            const end = top + to.row * pitch + (side ? 67 : 38);
            const bend = loser ? 30 : 12;
            const backgroundColor = loser ? bronze : line;
            return (
              <React.Fragment key={to.game.visNo + '-' + side}>
                <View style={[s.wire, { backgroundColor, left: x, top: y, width: bend + 2 }]} />
                <View style={[s.wire, { backgroundColor, left: x + bend, top: Math.min(y, end),
                  width: 2, height: Math.abs(y - end) + 2 }]} />
                <View style={[s.wire, { backgroundColor, left: x + bend, top: end, width: gap - bend }]} />
              </React.Fragment>
            );
          })}
          {layout.nodes.map(node => (
            <View key={node.game.visNo} style={{ position: 'absolute', top: top + node.row * pitch, left: node.column * step }}>
              <MatchBox game={node.game} />
            </View>
          ))}
        </View>
      </ScrollView>
      {layout.links.some(l => l.loser) && <Text style={s.hint}>Teal lines · winners     Brown lines · losers</Text>}
    </View>
  );
}

const s = StyleSheet.create({
  panel: { gap: 8, paddingBottom: 18 },
  choices: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6 },
  choice: { padding: 9, minWidth: 40, alignItems: 'center', backgroundColor: 'white', borderRadius: 18 },
  selected: { backgroundColor: '#006b63' },
  white: { color: 'white' },
  hint: { fontSize: 12, color: '#475569', lineHeight: 18 },
  wire: { position: 'absolute', height: 2 },
  heading: { position: 'absolute', width, color: '#23374c', fontWeight: '800', fontSize: 16, top: 6 },
  box: { width, borderRadius: 13, borderWidth: 1, borderColor: '#cbd5e1', overflow: 'hidden', backgroundColor: 'white' },
  active: { borderColor: '#ce3030' },
  head: { height: 25, backgroundColor: '#edf2f5', flexDirection: 'row', paddingHorizontal: 9, alignItems: 'center', justifyContent: 'space-between' },
  gold: { backgroundColor: '#ffedbb' },
  bronze: { backgroundColor: '#f7e1ce' },
  key: { fontSize: 13, fontWeight: '700', color: '#26354a' },
  tag: { fontSize: 10, fontWeight: '700', color: '#425269' },
  live: { color: '#be2020' },
  team: { height: 28, flexDirection: 'row', gap: 6, paddingHorizontal: 9, alignItems: 'center' },
  name: { flex: 1, fontSize: 13, color: '#334155' },
  bold: { color: '#075e52', fontWeight: '700', fontSize: 13 },
  won: { backgroundColor: '#e0f5ee' },
  detail: { fontSize: 12, color: '#475569', lineHeight: 24, paddingHorizontal: 9, borderTopWidth: 1, borderColor: '#edf2f5' },
});
