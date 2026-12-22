import React from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useQuery } from '@tanstack/react-query';
import { DEFAULT_RETRY_CONFIG, isSuccessResponse } from '../types/api-v2';
import { getVisApiBaseUrl } from '../utils/visApiConfig';
import { stats } from '../theme/refereeStats';
import { colors } from '../theme/tokens';
import { MatchSheet } from './MatchSheet';

type RecordMatch = {
  match_no: string;
  tournament_no: string | null;
  tournament_name: string | null;
  gender: string | null;
  local_date: string | null;
  team_a_name: string | null;
  team_b_name: string | null;
  match_points_a: number | null;
  match_points_b: number | null;
};

async function fetchGame(row: RecordMatch) {
  const no = Number(row.match_no);
  if (!Number.isSafeInteger(no) || no < 1) throw new Error('Invalid match number');
  const [{ VisApiClient }, { VisResponseParser }] = await Promise.all([
    import('../services/api/VisApiClient'), import('../services/parsing/VisResponseParser'),
  ]);
  const client = new VisApiClient({
    baseUrl: getVisApiBaseUrl(), timeoutMs: 8000, maxRetries: 0,
    retryDelayMs: 0, exponentialBackoff: false, enableLogging: false,
  }, { ...DEFAULT_RETRY_CONFIG, maxAttempts: 1 });
  const response = await client.getBeachMatch({ matchNo: no });
  if (!isSuccessResponse(response)) throw new Error('Match unavailable');
  const gender = row.gender === 'M' ? '0' : row.gender === 'W' ? '1' : undefined;
  const games = VisResponseParser.parseBeachMatches(response.xmlData, row.tournament_no ?? '', undefined, gender);
  const game = games.find(g => Number(g.visNo) === no);
  if (!game) throw new Error('No corresponding VIS match');
  return game;
}

export function RefereeMatchSheet({ row, close }: { row: RecordMatch; close: () => void }) {
  const query = useQuery({
    queryKey: ['referee-match', row.match_no],
    queryFn: () => fetchGame(row),
    staleTime: 3600000, gcTime: 3600000, retry: false,
    refetchOnWindowFocus: false, refetchOnReconnect: false,
  });
  if (query.data) return <MatchSheet game={query.data} live={null} close={close} />;
  return (
    <Modal transparent visible onRequestClose={close}>
      <View style={s.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={close} accessible={false} />
        <View style={s.card}>
          <Text style={s.title}>{row.tournament_name || 'Match details'}</Text>
          <Text>{row.local_date} · VIS #{row.match_no}</Text>
          <Text style={s.title}>{row.team_a_name || '—'} vs {row.team_b_name || '—'}</Text>
          {row.match_points_a != null && row.match_points_b != null && row.match_points_a + row.match_points_b > 0 &&
            <Text style={s.title}>{row.match_points_a} – {row.match_points_b}</Text>}
          <Text>{query.isFetching ? 'Loading match details…' : 'VIS details unavailable. Showing the archived record.'}</Text>
          <View style={s.actions}>
            {!query.isFetching && <Pressable onPress={() => void query.refetch()}><Text style={s.action}>Retry</Text></Pressable>}
            <Pressable onPress={close}><Text style={s.action}>Close</Text></Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  overlay: { flex: 1, justifyContent: 'center', alignItems: 'center', backgroundColor: 'rgba(10,23,37,0.55)', padding: 16 },
  card: { width: '100%', maxWidth: 480, padding: 18, gap: 12, borderRadius: 16, backgroundColor: colors.surface },
  title: { fontSize: 17, color: stats.ink, fontWeight: '700' },
  actions: { flexDirection: 'row', gap: 20, justifyContent: 'flex-end' },
  action: { paddingVertical: 10, color: stats.accent, fontWeight: '700' },
});
