import { championshipSummary, championshipPhases as FASI_DI_VERTICE } from '../../utils/refereeRounds';
import { RefereeMatchSheet } from '../../components/RefereeMatchSheet';
import { stats } from '../../theme/refereeStats';
import { FlagImage } from '../../components/FlagImage';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
} from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Text } from '../../components/Typography/Text';
import { colors, spacing } from '../../theme/tokens';
import { categoryLabel, phaseLabel } from '../../utils/englishLabels';
import { statoAccesso, type StatoAccesso } from '../../services/auth/AccessService';

import { readStats as leggi } from '../../services/refereeStatsPages';


type Carriera = {
  vis_referee_no: string;
  referee_name: string | null;
  federation_code: string | null;
  matches: number;
  as_first: number;
  as_second: number;
  tournaments: number;
  seasons: number;
  first_match: string | null;
  last_match: string | null;
};

type PerStagione = {
  season: number;
  matches: number;
  as_first: number;
  as_second: number;
  tournaments: number;
};

type PerCategoria = {
  season: number;
  category: string;
  matches: number;
  rank: number | null;
};

type Partita = {
  match_no: string;
  team_cup: boolean;
  season: number | null;
  local_date: string | null;
  phase: string | null;
  category: string | null;
  confederation: string | null;
  tournament_name: string | null;
  tournament_no: string | null;
  gender: string | null;
  role: string | null;
  team_a_name: string | null;
  team_b_name: string | null;
  match_points_a: number | null;
  match_points_b: number | null;
};

const ORDINE_FASI = [
  'Finale',
  'Finale 3o posto',
  'Semifinale',
  'Quarti',
  'Ottavi',
  'Sedicesimi',
  'Tabellone',
  'Pool',
  'Turno preliminare',
  'Quota nazionale',
  'Piazzamento',
];

export default function SchedaArbitro() {
  const { vis, season } = useLocalSearchParams<{ vis: string; season?: string }>();
  const { width } = useWindowDimensions();
  const stretto = width < 760;

  const [accesso, setAccesso] = useState<StatoAccesso | null>(null);
  const [carriera, setCarriera] = useState<Carriera | null>(null);
  const [stagioni, setStagioni] = useState<PerStagione[]>([]);
  const [categorie, setCategorie] = useState<PerCategoria[]>([]);
  const [visibleMatches, setVisibleMatches] = useState(50);
  const [selected, setSelected] = useState<Partita | null>(null);
  const [partite, setPartite] = useState<Partita[]>([]);
  const [stagione, setStagione] = useState<number | 'carriera'>('carriera');
  const [caricamento, setCaricamento] = useState(true);
  const [errore, setErrore] = useState<string | null>(null);

  const carica = useCallback(async () => {
    if (!vis) return;
    const f = `vis_referee_no=eq.${encodeURIComponent(String(vis))}`;
    try {
      const [c, s, k, p] = await Promise.all([
        leggi<Carriera>('referee_career_stats', `select=*&${f}`),
        leggi<PerStagione>('referee_season_stats', `select=*&${f}`),
        leggi<PerCategoria>('referee_category_stats', `select=*&${f}`),
        leggi<Partita>('referee_match_log', `select=*&${f}`),
      ]);
      setCarriera(c[0] ?? null);
      setStagione(s.some(row => row.season === Number(season)) ? Number(season) : 'carriera');
      setStagioni(s.reverse());
      setCategorie(k);
      setPartite(p);
    } catch (e) {
      setErrore(e instanceof Error ? e.message : String(e));
    } finally {
      setCaricamento(false);
    }
  }, [vis, season]);

  useEffect(() => {
    (async () => {
      const a = await statoAccesso();
      setAccesso(a);
      if (a.stato === 'autorizzato') await carica();
      else setCaricamento(false);
    })();
  }, [carica]);

  useEffect(() => setVisibleMatches(50), [vis, stagione]);

  const inSelezione = useMemo(
    () => (stagione === 'carriera' ? partite : partite.filter((p) => p.season === stagione)),
    [partite, stagione]
  );

  const vertice = useMemo(() => championshipSummary(inSelezione), [inSelezione]);

  const perFase = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of inSelezione) m.set(p.phase ?? 'Senza fase', (m.get(p.phase ?? 'Senza fase') ?? 0) + 1);
    return [...m.entries()].sort((a, b) => {
      const i = ORDINE_FASI.indexOf(a[0]);
      const j = ORDINE_FASI.indexOf(b[0]);
      return (i < 0 ? 999 : i) - (j < 0 ? 999 : j);
    });
  }, [inSelezione]);

  const perCategoria = useMemo(() => {
    const m = new Map<string, { n: number; rank: number }>();
    for (const c of categorie) {
      if (stagione !== 'carriera' && c.season !== stagione) continue;
      const v = m.get(c.category) ?? { n: 0, rank: c.rank ?? 9999 };
      v.n += c.matches;
      m.set(c.category, v);
    }
    return [...m.entries()].sort((a, b) => a[1].rank - b[1].rank);
  }, [categorie, stagione]);

  const perConfederazione = useMemo(() => {
    const m = new Map<string, number>();
    for (const p of inSelezione) m.set(p.confederation ?? 'n.d.', (m.get(p.confederation ?? 'n.d.') ?? 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [inSelezione]);

  const maxStagione = useMemo(
    () => stagioni.reduce((a, s) => Math.max(a, s.matches), 0),
    [stagioni]
  );

  if (caricamento) {
    return (
      <View style={st.centro}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (accesso && accesso.stato !== 'autorizzato') {
    return (
      <View style={st.centro}>
        <Text style={st.vuotoTitolo}>{accesso.stato === 'anonimo' ? 'Sign in required' : 'Statistics are temporarily unavailable'}</Text>
        <Text style={st.vuotoTesto}>Sign in with Google to view statistics. Anyone can create an account.</Text>
        <Pressable style={st.bottone} onPress={() => router.push('/accedi')}>
          <Text style={st.testoBottone}>Go to sign in</Text>
        </Pressable>
      </View>
    );
  }

  if (errore || !carriera) {
    return (
      <View style={st.centro}>
        <Text style={st.vuotoTitolo}>Referee not found</Text>
        <Text style={st.vuotoTesto}>{errore ?? `No statistics for VIS ${vis}.`}</Text>
        <Pressable style={st.bottone} onPress={() => router.push('/referee-stats-lab')}>
          <Text style={st.testoBottone}>Back to the list</Text>
        </Pressable>
      </View>
    );
  }

  const sel = stagione === 'carriera' ? null : stagioni.find((s) => s.season === stagione);
  const nPartite = sel ? sel.matches : carriera.matches;
  const nPrimo = sel ? sel.as_first : carriera.as_first;
  const nSecondo = sel ? sel.as_second : carriera.as_second;
  const nTornei = sel ? sel.tournaments : carriera.tournaments;
  const quotaPrimo = nPartite > 0 ? Math.round((100 * nPrimo) / nPartite) : 0;

  return (
    <ScrollView style={st.pagina} contentContainerStyle={st.contenuto}>
      {selected && <RefereeMatchSheet row={selected} close={() => setSelected(null)} />}
      <View style={st.colonna}>
        <Pressable onPress={() => router.push('/referee-stats-lab')} hitSlop={8}>
          <Text style={st.indietro}>← Referee list</Text>
        </Pressable>

        {/* ---- Testata ---------------------------------------------------- */}
        <View style={st.testata}>
          <View style={st.medaglione}>
            <Text style={st.iniziali}>{iniziali(carriera.referee_name)}</Text>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={st.nome}>{carriera.referee_name ?? `#${carriera.vis_referee_no}`}</Text>
            <View style={st.targhette}>
              {!!carriera.federation_code && <FlagImage federationCode={carriera.federation_code} showPlaceholder={false} />}
              <Targhetta testo={carriera.federation_code ?? '—'} forte />
              <Targhetta testo={`VIS ${carriera.vis_referee_no}`} />
              <Targhetta
                testo={`${(carriera.first_match ?? '').slice(0, 4)} – ${(carriera.last_match ?? '').slice(0, 4)}`}
              />
              <Targhetta testo={`${carriera.seasons} ${carriera.seasons === 1 ? 'season' : 'seasons'}`} />
            </View>
          </View>
        </View>

        {/* ---- Selettore stagione ----------------------------------------- */}
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={st.selettore}>
          <Chip attivo={stagione === 'carriera'} onPress={() => setStagione('carriera')}>
            Career
          </Chip>
          {[...stagioni].reverse().map((s) => (
            <Chip key={s.season} attivo={stagione === s.season} onPress={() => setStagione(s.season)}>
              {String(s.season)}
            </Chip>
          ))}
        </ScrollView>

        {/* ---- I numeri --------------------------------------------------- */}
        <Sezione titolo={stagione === 'carriera' ? 'Career totals' : `Season ${stagione}`}>
          <View style={st.numeri}>
            <Numero n={nPartite} etichetta="assignments" grande />
            <Numero n={nTornei} etichetta="tournaments" />
            <Numero n={nPrimo} etichetta="as 1st referee" sotto={`${quotaPrimo}%`} />
            <Numero n={nSecondo} etichetta="as 2nd referee" sotto={`${nPartite ? Math.round(100 * nSecondo / nPartite) : 0}%`} />
          </View>
        </Sezione>

        {/* ---- Le finali, per prime --------------------------------------- */}
        <Sezione titolo="Championship rounds" nota="R1 · First referee   /   R2 · Second referee">
          <View style={st.vertice}>
            {vertice.map((v) => (
              <View key={v.fase} style={[st.cartaVertice, v.fase === 'Finale' && st.cartaOro, v.fase === 'Finale 3o posto' && st.cartaBronzo]}>
                <Text style={[st.verticeN, v.fase === 'Finale' && st.verticeNOro]}>{v.totale}</Text>
                <Text style={st.verticeFase}>{phaseLabel(v.fase)}</Text>
                <View style={st.roles}>
                  <Text style={st.role}>R1  {v.r1}</Text>
                  <Text style={st.role}>R2  {v.r2}</Text>
                </View>
                {v.unknown > 0 && <Text style={st.verticeDettaglio}>Unknown role · {v.unknown}</Text>}
                {v.cup > 0 && <Text style={st.verticeDettaglio}>Cup ties · {v.cup} matches{ '\n' }Other · {v.totale - v.cup}</Text>}
                {v.per.length > 0 && (
                  <Text style={st.verticeDettaglio}>
                    {v.per.map(([c, n]) => `${n} ${categoryLabel(c)}`).join('\n')}
                  </Text>
                )}
              </View>
            ))}
          </View>
          <Text style={st.nota}>Each match counts once, including individual matches in Nations and Continental Cup ties. Scheduled placeholders and placement rounds are excluded.</Text>
        </Sezione>

        {/* ---- La forma della carriera ------------------------------------ */}
        {stagione === 'carriera' && stagioni.length > 1 && (
          <Sezione titolo="Career over time" nota="Tap a season to see its assignments">
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={st.timeline}>
              {stagioni.map((s) => (
                <Pressable key={s.season} style={st.annoCol} onPress={() => setStagione(s.season)}>
                  <Text style={st.annoN}>{s.matches}</Text>
                  <View style={st.annoFondo}>
                    <View
                      style={[
                        st.annoBarra,
                        { height: Math.max(3, Math.round((72 * s.matches) / (maxStagione || 1))) },
                      ]}
                    />
                  </View>
                  <Text style={st.annoEtichetta}>{String(s.season)}</Text>
                </Pressable>
              ))}
            </ScrollView>
          </Sezione>
        )}

        {/* ---- Livello e area --------------------------------------------- */}
        <View style={st.duecolonne}>
          <View style={st.mezza}>
            <Sezione titolo="Tournament level" nota="Ordered by tournament level">
              {perCategoria.map(([c, v], i) => (
                <Barra
                  key={c}
                  etichetta={categoryLabel(c)}
                  n={v.n}
                  max={Math.max(...perCategoria.map(([, x]) => x.n), 1)}
                  evidenzia={i === 0}
                />
              ))}
            </Sezione>
          </View>
          <View style={st.mezza}>
            <Sezione titolo="Confederation">
              {perConfederazione.map(([c, n], i) => (
                <Barra
                  key={c}
                  etichetta={c === 'n.d.' ? 'Unknown' : c}
                  n={n}
                  max={perConfederazione[0]?.[1] ?? 1}
                  evidenzia={i === 0}
                />
              ))}
            </Sezione>
          </View>
        </View>

        {/* ---- Tutte le fasi ---------------------------------------------- */}
        <Sezione titolo="All rounds">
          <View style={st.fasi}>
            {perFase.map(([f, n]) => (
              <View key={f} style={st.fasePillola}>
                <Text style={st.fasePillolaN}>{n}</Text>
                <Text style={st.fasePillolaT}>{phaseLabel(f)}</Text>
              </View>
            ))}
          </View>
        </Sezione>

        <Text style={st.avviso}>
          Includes VIS assignments with a referee ID, even without a reported score. A dash indicates an unknown role or score. Coverage is partial, especially in 2014 and earlier.
        </Text>

        {/* ---- Partite ----------------------------------------------------- */}
        <Sezione titolo={`Matches (${inSelezione.length})`}>
          {inSelezione.slice(0, visibleMatches).map((p) => (
            <Pressable key={p.match_no} accessibilityRole="button" onPress={() => setSelected(p)} style={[st.riga, stretto && st.mobileRow]}>
              {stretto && <Text style={st.mobileTitle}>{p.tournament_name ?? `Tournament ${p.tournament_no}`}{p.gender ? ` · ${p.gender}` : ''}</Text>}
              <View style={st.matchMeta}>
              <Text style={st.rData}>{p.local_date ?? '—'}</Text>
              {!stretto && (
                <Text style={st.rTorneo} numberOfLines={1}>
                  {p.tournament_name ?? `Tournament ${p.tournament_no}`}
                  {p.gender ? ` · ${p.gender === 'W' ? 'W' : p.gender === 'M' ? 'M' : 'M+W'}` : ''}
                </Text>
              )}
              <Text
                style={[st.rFase, stretto && st.mobilePhase, FASI_DI_VERTICE.includes(p.phase ?? '') && st.rFaseVertice]}
              >
                {phaseLabel(p.phase)}
              </Text>
              <Text style={st.rRuolo}>{p.role === 'FIRST' ? 'R1' : p.role === 'SECOND' ? 'R2' : '—'}</Text>
              </View>
              <View style={st.matchTeams}>
              <Text style={st.rSquadre}>
                {p.team_a_name ?? '—'} vs {p.team_b_name ?? '—'}
              </Text>
              <Text style={st.rPunti}>
                {p.match_points_a != null && p.match_points_b != null && (p.match_points_a > 0 || p.match_points_b > 0)
                  ? `${p.match_points_a}–${p.match_points_b}`
                  : '—'}
              </Text>
              <Text style={st.arrow}>›</Text>
              </View>
            </Pressable>
          ))}
          {inSelezione.length > visibleMatches && (
            <Pressable onPress={() => setVisibleMatches(n => n + 50)} accessibilityRole="button">
              <Text style={st.indietro}>Show more · {visibleMatches} of {inSelezione.length}</Text>
            </Pressable>
          )}
        </Sezione>
      </View>
    </ScrollView>
  );
}

/* ------------------------------------------------------------------------- */

function iniziali(nome: string | null): string {
  if (!nome) return '?';
  // `split` non restituisce mai un array vuoto, ma con `noUncheckedIndexedAccess`
  // TypeScript non lo sa — e ha ragione a non fidarsi: una stringa di soli spazi
  // darebbe `['']`, e `''[0]` e' undefined.
  const p = nome.trim().split(/\s+/).filter(Boolean);
  const primo = p[0]?.[0] ?? '';
  const ultimo = p.length > 1 ? (p[p.length - 1]?.[0] ?? '') : '';
  return (primo + ultimo).toUpperCase() || '?';
}

function Targhetta({ testo, forte }: { testo: string; forte?: boolean }) {
  return (
    <View style={[st.targhetta, forte && st.targhettaForte]}>
      <Text style={[st.targhettaT, forte && st.targhettaTForte]}>{testo}</Text>
    </View>
  );
}

function Chip({
  children,
  attivo,
  onPress,
}: {
  children: React.ReactNode;
  attivo: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable style={[st.chip, attivo && st.chipAttivo]} onPress={onPress}>
      <Text style={[st.chipT, attivo && st.chipTAttivo]}>{children}</Text>
    </Pressable>
  );
}

function Sezione({
  titolo,
  nota,
  children,
}: {
  titolo: string;
  nota?: string;
  children: React.ReactNode;
}) {
  return (
    <View style={st.sezione}>
      <View style={st.sezioneTestata}>
        <Text style={st.sezioneTitolo}>{titolo}</Text>
        {nota ? <Text style={st.sezioneNota}>{nota}</Text> : null}
      </View>
      {children}
    </View>
  );
}

function Numero({
  n,
  etichetta,
  sotto,
  grande,
}: {
  n: number;
  etichetta: string;
  sotto?: string;
  grande?: boolean;
}) {
  return (
    <View style={st.numero}>
      <Text style={[st.numeroN, grande && st.numeroNGrande]}>{n.toLocaleString('en-US')}</Text>
      <Text style={st.numeroE}>{etichetta}</Text>
      {sotto ? <Text style={st.numeroS}>{sotto}</Text> : null}
    </View>
  );
}

function Barra({
  etichetta,
  n,
  max,
  evidenzia,
}: {
  etichetta: string;
  n: number;
  max: number;
  evidenzia?: boolean;
}) {
  const quota = max > 0 ? (100 * n) / max : 0;
  return (
    <View style={st.barraRiga}>
      <View style={st.barLabel}>
        <Text style={st.barraE}>{etichetta}</Text>
        <Text style={st.barraN}>{n.toLocaleString('en-US')}</Text>
      </View>
      <View style={st.barraFondo}>
        <View style={[st.barraPieno, evidenzia && st.barraPienoOro, { width: `${quota}%` }]} />
      </View>
    </View>
  );
}

/* ------------------------------------------------------------------------- */

const st = StyleSheet.create({
  pagina: { flex: 1, backgroundColor: stats.canvas },
  contenuto: { paddingBottom: spacing.xxl, alignItems: 'center' },
  colonna: { width: '100%', maxWidth: 1040, paddingHorizontal: 12 },
  centro: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
    backgroundColor: stats.canvas,
  },

  indietro: { color: stats.accent, fontWeight: '700', paddingVertical: 12, fontSize: 14 },
  testata: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 16, backgroundColor: stats.ink, borderRadius: 16 },
  medaglione: { width: 52, height: 52, borderRadius: 26, backgroundColor: stats.tint, alignItems: 'center', justifyContent: 'center' },
  iniziali: { color: stats.accent, fontSize: 20, fontWeight: '800' },
  nome: { fontSize: 23, lineHeight: 28, fontWeight: '800', color: colors.surface },
  targhette: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  targhetta: { paddingHorizontal: 5, paddingVertical: 2 },
  targhettaForte: { backgroundColor: stats.tint, borderRadius: 5 },
  targhettaT: { fontSize: 12, lineHeight: 17, color: stats.light, fontWeight: '600' },
  targhettaTForte: { color: stats.accent },
  selettore: { flexGrow: 0, flexShrink: 0, marginTop: 12 },
  chip: { paddingHorizontal: 14, paddingVertical: 8, borderRadius: 10, borderWidth: 1, borderColor: stats.edge, backgroundColor: colors.surface, marginRight: 6 },
  chipAttivo: { backgroundColor: stats.accent, borderColor: stats.accent },
  chipT: { color: stats.muted, fontSize: 14, lineHeight: 20, fontWeight: '600' },
  chipTAttivo: { color: colors.surface },
  sezione: { marginTop: 12, padding: 14, borderRadius: 14, borderWidth: 1, borderColor: stats.edge, backgroundColor: colors.surface },
  sezioneTestata: { gap: 2, marginBottom: 12 },
  sezioneTitolo: { fontSize: 18, lineHeight: 24, fontWeight: '800', color: stats.ink },
  sezioneNota: { fontSize: 12, lineHeight: 17, color: stats.muted },
  vertice: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  cartaVertice: { flexGrow: 1, flexBasis: 124, padding: 10, borderRadius: 10, backgroundColor: stats.canvas },
  roles: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 8 },
  role: { fontSize: 13, lineHeight: 18, fontWeight: '700', color: stats.ink, backgroundColor: colors.surface, borderRadius: 6, paddingHorizontal: 6, paddingVertical: 3 },
  cartaBronzo: { backgroundColor: stats.bronze },
  cartaOro: { backgroundColor: stats.medal },
  verticeN: { fontSize: 28, fontWeight: '800', color: stats.ink, lineHeight: 32 },
  verticeNOro: { color: colors.accent },
  verticeFase: { fontSize: 13, lineHeight: 18, color: stats.ink, fontWeight: '700' },
  verticeDettaglio: { marginTop: 6, fontSize: 12, color: stats.muted, lineHeight: 17 },
  timeline: { flexGrow: 1, alignItems: 'flex-end', gap: 5 },
  annoCol: { flexGrow: 1, alignItems: 'center', minWidth: 42 },
  annoN: { fontSize: 12, fontWeight: '700', color: stats.ink },
  annoFondo: { height: 76, justifyContent: 'flex-end' },
  annoBarra: { width: 24, backgroundColor: stats.fill, borderTopLeftRadius: 5, borderTopRightRadius: 5 },
  annoEtichetta: { fontSize: 12, color: stats.muted, marginTop: 4 },
  avviso: {
    marginTop: spacing.md,
    fontSize: 12,
    lineHeight: 17,
    color: colors.textTertiary,
    borderLeftWidth: 3,
    borderLeftColor: colors.warning,
    paddingLeft: spacing.sm,
  },

  numeri: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  numero: { flexBasis: 124, flexGrow: 1, backgroundColor: stats.tint, padding: 10, borderRadius: 10 },
  numeroN: { fontSize: 25, lineHeight: 30, fontWeight: '800', color: stats.ink },
  numeroNGrande: { color: stats.accent },
  numeroE: { fontSize: 13, lineHeight: 18, color: stats.ink },
  numeroS: { fontSize: 13, lineHeight: 18, color: stats.accent, fontWeight: '700' },

  // Wrap along the horizontal axis. Each chart keeps its own natural height.
  duecolonne: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'flex-start', columnGap: 12 },
  mezza: { flexBasis: 350, flexGrow: 1, flexShrink: 1, minWidth: 0, maxWidth: '100%' },
  barraRiga: { paddingVertical: 6, gap: 5 },
  barLabel: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  barraE: { flex: 1, color: stats.ink, fontSize: 14, lineHeight: 19, fontWeight: '500' },
  barraFondo: { height: 5, backgroundColor: stats.track, borderRadius: 4 },
  barraPieno: { height: 5, minWidth: 2, backgroundColor: stats.fill, borderRadius: 4 },
  barraPienoOro: { backgroundColor: stats.gold },
  barraN: { color: stats.ink, fontSize: 15, lineHeight: 20, fontWeight: '800', fontVariant: ['tabular-nums'] },

  fasi: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  fasePillola: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: 8,
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    flexBasis: 122, flexGrow: 1,
  },
  fasePillolaN: { fontSize: 18, fontWeight: '700', color: colors.textPrimary },
  fasePillolaT: { fontSize: 11, color: colors.textTertiary },

  riga: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: 7,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  mobileRow: { flexDirection: 'column', alignItems: 'stretch', gap: 4, paddingVertical: 12 },
  mobileTitle: { color: stats.ink, fontWeight: '700', fontSize: 14, lineHeight: 19 },
  mobilePhase: { flex: 1 },
  matchMeta: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  matchTeams: { flexDirection: 'row', alignItems: 'center', gap: 6, flexGrow: 1, flexBasis: 'auto', flexShrink: 1 },
  rData: { width: 88, color: colors.textTertiary, fontSize: 12 },
  rTorneo: { width: 190, color: colors.textPrimary, fontSize: 13 },
  rFase: { width: 104, color: colors.textTertiary, fontSize: 12 },
  rFaseVertice: { color: colors.accent, fontWeight: '700' },
  rRuolo: { width: 24, color: colors.textSecondary, fontSize: 12, fontWeight: '700' },
  rSquadre: { flex: 1, color: colors.textSecondary, fontSize: 13 },
  arrow: { color: stats.accent, fontWeight: '700', fontSize: 20 },
  rPunti: { width: 40, fontWeight: '800', textAlign: 'right', color: colors.textPrimary, fontSize: 13 },

  nota: { marginTop: spacing.md, fontSize: 12, color: colors.textTertiary, lineHeight: 17 },
  vuotoTitolo: { fontSize: 22, fontWeight: '700', color: colors.textPrimary, marginBottom: 6 },
  vuotoTesto: { color: colors.textSecondary, textAlign: 'center', maxWidth: 420 },
  bottone: {
    marginTop: spacing.lg,
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: spacing.borderRadius,
  },
  testoBottone: { color: colors.onPrimary, fontWeight: '600' },
});
