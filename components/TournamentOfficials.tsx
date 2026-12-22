import React, { useContext, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { OfficialsService } from '../services/OfficialsService';
import {
  RefereeDirectoryService,
  type DirectoryOfficial,
  type DirectoryReferee,
} from '../services/RefereeDirectoryService';
import type { EventOfficialsRoster } from '../types/referee-v2';
import { buildOfficials, normalize, type Game, type Person } from '../utils/tournamentOfficials';
import { MatchSelection } from './MatchSelection';
import { FlagImage } from './FlagImage';

const sections = [
  ['referees', 'Referees', 'users'],
  ['judges', 'Line judges', 'flag'],
  ['scorers', 'Scorers', 'edit-3'],
  ['staff', 'Technical staff', 'briefcase'],
] as const;
type Section = (typeof sections)[number][0];
const roles = ['Technical Delegate', 'Referee Coach'];
const compact = (s: string) => normalize(s).replace(/[^a-z]/g, '');

function Staff({ event }: { event: string }) {
  const [data, setData] = useState<DirectoryOfficial[]>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let active = true;
    async function loadStaff() {
      try {
        const result = await RefereeDirectoryService.getEventOfficials(event);
        if (active) {
          setData(result.officials);
          setFailed(!!result.error);
        }
      } catch {
        if (active) setFailed(true);
      }
    }
    void loadStaff();
    return () => {
      active = false;
    };
  }, [event]);

  return (
    <>
      {roles.map((role) => {
        const staff = (data || []).filter(
          (x) =>
            [x.Role, x.Type].some((v) => compact(v || '') === compact(role)) && (x.FirstName || x.LastName),
        );
        return (
          <View key={role} style={s.detail}>
            <Text style={s.name}>{role}</Text>
            {staff.length ? (
              staff.map((x, i) => (
                <View key={i} style={s.line}>
                  {!!x.FederationCode && <FlagImage federationCode={x.FederationCode} />}
                  <Text style={s.sub}>
                    {x.FirstName} {x.LastName}
                  </Text>
                </View>
              ))
            ) : (
              <Text style={s.sub}>
                {failed ? 'Could not load VIS data' : data ? 'Name unavailable in public VIS' : 'Loading…'}
              </Text>
            )}
          </View>
        );
      })}
    </>
  );
}

function Assignments({ person }: { person: Person }) {
  const open = useContext(MatchSelection);
  const router = useRouter();
  return (
    <View style={s.detail}>
      {!!person.profile && (
        <Pressable
          style={s.line}
          onPress={() => router.push(`/arbitro/${encodeURIComponent(person.profile!)}`)}
        >
          <Text style={s.link}>Referee profile</Text>
          <Feather name="arrow-up-right" size={16} color="#076882" />
        </Pressable>
      )}
      {!person.games.length && <Text style={s.sub}>No assignments reported</Text>}
      {person.games.map(({ game, role }) => (
        <Pressable key={game.visNo + role} style={[s.line, s.game]} onPress={() => open?.(game)}>
          <Text style={s.tag}>{role}</Text>
          <View style={s.flex}>
            <Text style={s.sub}>
              {[
                game.tournamentGenderText,
                '#' + (game.noInTournament || game.matchCode || game.visNo),
                game.roundName || game.round,
                game.scheduled?.dateTournament,
              ]
                .filter(Boolean)
                .join(' · ')}
            </Text>
            <Text style={s.teams}>
              {game.team1?.teamName || 'TBD'} vs {game.team2?.teamName || 'TBD'}
            </Text>
          </View>
          <Feather name="chevron-right" color="#526781" size={16} />
        </Pressable>
      ))}
    </View>
  );
}

export default function TournamentOfficials({
  event,
  matches,
  loading,
}: {
  event: string;
  matches: readonly Game[] | null;
  loading: boolean;
}) {
  const [section, setSection] = useState<Section>('referees');
  const [query, setQuery] = useState('');
  const [expanded, setExpanded] = useState('');
  const [refs, setRefs] = useState<readonly DirectoryReferee[]>();
  const [roster, setRoster] = useState<EventOfficialsRoster>();
  const [error, setError] = useState(false);
  const [auxError, setAuxError] = useState(false);
  const eventNo = matches?.[0]?.NoEvent || event;
  useEffect(() => {
    let active = true;
    setRefs(undefined);
    setRoster(undefined);
    setError(false);
    setAuxError(false);
    async function loadReferees() {
      try {
        const r = await RefereeDirectoryService.getEventReferees(eventNo);
        if (active) {
          setRefs(r.referees);
          setError(!!r.error);
        }
      } catch {
        if (active) setError(true);
      }
    }
    void loadReferees();
    async function loadAuxiliary() {
      try {
        const r = await OfficialsService.getEventOfficials(eventNo);
        if (active) {
          setRoster(r);
          setAuxError(!!r.error);
        }
      } catch {
        if (active) setAuxError(true);
      }
    }
    void loadAuxiliary();
    return () => {
      active = false;
    };
  }, [eventNo]);
  const groups = useMemo(() => buildOfficials(matches || [], refs || [], roster), [matches, refs, roster]);
  const people = section === 'staff' ? [] : groups[section];
  const rows = people.filter((p) => normalize(p.name + ' ' + p.country).includes(normalize(query)));
  const columns =
    section === 'referees'
      ? ['R1', 'R2', ...(people.some((p) => p.games.some((g) => g.role === 'CR')) ? ['CR'] : [])]
      : section === 'scorers'
        ? ['S', 'AS']
        : [];
  const failed = section === 'referees' ? error : auxError;
  const pending = section === 'referees' ? !refs && !error : !roster && !auxError;
  return (
    <View style={s.wrap}>
      <View style={s.tabs}>
        {sections.map(([id, label, icon]) => {
          const selected = id === section;
          const ink = selected ? '#fff' : '#294563';
          return (
            <Pressable
              key={id}
              accessibilityRole="tab"
              accessibilityState={{ selected }}
              style={[s.tab, selected && s.active]}
              onPress={() => {
                setSection(id);
                setExpanded('');
                setQuery('');
              }}
            >
              <Feather name={icon} color={selected ? '#ff9852' : '#42718c'} size={16} />
              <Text style={[s.tabLabel, { color: ink }]}>{label}</Text>
              {id !== 'staff' && (
                <Text style={[s.count, { color: ink }]}>
                  {(id === 'referees' ? refs : roster) ? groups[id].length : '–'}
                </Text>
              )}
            </Pressable>
          );
        })}
      </View>
      {section === 'staff' ? (
        <View style={s.card}>
          <Staff key={eventNo} event={eventNo} />
        </View>
      ) : (
        <>
          <View style={[s.line, s.search]}>
            <Feather name="search" size={16} color="#54687b" />
            <TextInput
              style={s.input}
              value={query}
              onChangeText={setQuery}
              placeholder="Search by name or country"
              accessibilityLabel="Search by name or country"
              placeholderTextColor="#566d81"
            />
            {!!query && (
              <Pressable hitSlop={10} accessibilityLabel="Clear search" onPress={() => setQuery('')}>
                <Feather name="x" size={18} />
              </Pressable>
            )}
          </View>
          <View style={s.card}>
            <View style={[s.line, s.header]}>
              <Text style={[s.flex, s.label]}>ASSIGNMENTS</Text>
              {columns.map((c) => (
                <Text style={[s.num, s.label]} key={c}>
                  {c}
                </Text>
              ))}
              <Text style={[s.num, s.label, s.total]}>TOT</Text>
              <View style={{ width: 14 }} />
            </View>
            {(pending || loading || matches === null) && <ActivityIndicator style={s.note} />}
            {failed && (
              <Text style={s.note}>VIS roster unavailable. Only reported assignments are shown.</Text>
            )}
            {!pending && !loading && matches && !rows.length && (
              <Text style={s.note}>{query ? 'No results' : 'No officials listed by VIS'}</Text>
            )}
            {rows.map((p) => (
              <View key={p.key}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded: expanded === p.key }}
                  style={[s.line, s.row, expanded === p.key && s.highlight]}
                  onPress={() => setExpanded(expanded === p.key ? '' : p.key)}
                >
                  <View style={s.flex}>
                    <Text style={s.name}>{p.name}</Text>
                    {!!p.country && (
                      <View style={s.flag}>
                        <FlagImage federationCode={p.country} />
                        <Text style={s.country}>{p.country}</Text>
                      </View>
                    )}
                  </View>
                  {columns.map((c) => (
                    <Text key={c} style={s.num}>
                      {p.games.filter((g) => g.role === c).length}
                    </Text>
                  ))}
                  <Text style={[s.num, s.total]}>{p.games.length}</Text>
                  <Feather
                    name={expanded === p.key ? 'chevron-up' : 'chevron-down'}
                    size={14}
                    color="#526781"
                  />
                </Pressable>
                {expanded === p.key && <Assignments person={p} />}
              </View>
            ))}
          </View>
          <Text style={s.note}>
            {section === 'referees'
              ? 'R1 · First referee    R2 · Second referee' +
                (columns.includes('CR') ? '    CR · Challenge referee' : '')
              : section === 'scorers'
                ? 'S · Scorer    AS · Assistant scorer'
                : 'Total matches assigned as line judge'}
          </Text>
        </>
      )}
    </View>
  );
}

const s = StyleSheet.create({
  wrap: { width: '100%', maxWidth: 860, alignSelf: 'center', padding: 10, gap: 10 },
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  tab: {
    flexGrow: 1,
    flexBasis: 142,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#d9e2eb',
    borderRadius: 12,
    paddingHorizontal: 10,
    minHeight: 48,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  active: { backgroundColor: '#123456', borderColor: '#123456' },
  tabLabel: { fontSize: 13, fontWeight: '700', flex: 1 },
  count: { fontSize: 16, fontWeight: '800' },
  card: {
    borderRadius: 14,
    overflow: 'hidden',
    backgroundColor: 'white',
    borderWidth: 1,
    borderColor: '#dce5ed',
  },
  line: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  search: {
    paddingHorizontal: 13,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: '#dce5ed',
  },
  input: { flex: 1, minWidth: 0, fontSize: 14, color: '#123456', paddingVertical: 10 },
  flex: { flex: 1, minWidth: 0 },
  header: { padding: 10, backgroundColor: '#e6eef6' },
  label: { fontSize: 11, fontWeight: '800', color: '#395672', letterSpacing: 0.3 },
  num: { width: 28, textAlign: 'center', fontSize: 14, color: '#344960', fontVariant: ['tabular-nums'] },
  total: { fontWeight: '800', color: '#006b72' },
  row: { padding: 10, borderTopWidth: 1, borderColor: '#e5edf2', minHeight: 55 },
  highlight: { backgroundColor: '#eaf5fa' },
  name: { fontSize: 15, fontWeight: '700', color: '#122f4d' },
  flag: { flexDirection: 'row', gap: 6, alignItems: 'center', marginTop: 4 },
  country: { fontSize: 11, fontWeight: '600', color: '#526781' },
  detail: { padding: 12, backgroundColor: '#f6fafc', gap: 8, borderTopWidth: 1, borderColor: '#dce5ed' },
  game: { paddingVertical: 9, borderTopWidth: 1, borderColor: '#e1e9f0' },
  tag: { fontWeight: '800', color: '#006b72', width: 30, fontSize: 13 },
  link: { fontSize: 14, fontWeight: '700', color: '#076882', paddingVertical: 7 },
  teams: { color: '#193654', fontSize: 14, fontWeight: '600', marginTop: 3 },
  sub: { fontSize: 13, color: '#48647c' },
  note: { fontSize: 12, color: '#48647c', padding: 10, textAlign: 'center' },
});
