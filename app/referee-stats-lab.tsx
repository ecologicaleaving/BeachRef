import { RefereeComparison } from '../components/RefereeComparison';
import { RefereeMatchSheet } from '../components/RefereeMatchSheet';
/** Referee statistics are available to signed-in users via the side menu. */
import { stats } from '../theme/refereeStats';
import { FlagImage } from '../components/FlagImage';
import RefereeHistory from '../components/RefereeHistory';
import { NavigationHeader } from '../components/navigation/NavigationHeader';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  useWindowDimensions,
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { router } from 'expo-router';
import { Text } from '../components/Typography/Text';
import { colors, spacing } from '../theme/tokens';
import { categoryLabel, phaseLabel, shortCategoryLabel } from '../utils/englishLabels';
import { statoAccesso, type StatoAccesso } from '../services/auth/AccessService';

import { readStats as leggi } from '../services/refereeStatsPages';


type Riga = {
  vis_referee_no: string;
  referee_name: string | null;
  federation_code: string | null;
  season?: number;
  matches: number;
  as_first: number;
  as_second: number;
  tournaments: number;
  seasons?: number;
  first_match: string | null;
  last_match: string | null;
};

type Torneo = {
  tournament_no: string;
  tournament_name: string | null;
  country: string | null;
  gender: string | null;
  tournament_type: string | null;
  category: string | null;
  confederation: string | null;
  rank: number | null;
  season: number | null;
  matches: number;
  as_first: number;
  as_second: number;
  first_match: string | null;
  last_match: string | null;
};

type Partita = {
  match_no: string;
  tournament_no: string | null;
  tournament_name: string | null;
  season: number | null;
  local_date: string | null;
  local_time: string | null;
  round_name: string | null;
  phase: string | null;
  gender: string | null;
  category: string | null;
  confederation: string | null;
  role: string | null;
  team_a_name: string | null;
  team_b_name: string | null;
  match_points_a: number | null;
  match_points_b: number | null;
  status: string | null;
};

type PerCategoria = {
  vis_referee_no: string;
  season: number;
  category: string;
  matches: number;
  /** Ordine di importanza: piu' basso = piu' importante. Viene dal database
   *  (`category_rank`), non da un elenco duplicato qui: due copie della stessa
   *  scala divergono, e quella sbagliata sarebbe la nostra. */
  rank: number | null;
};

/** Le colonne fisse. Quelle per categoria si aggiungono a runtime: quali
 *  categorie esistano lo dicono i dati, non il codice. */
type Ordine = 'matches' | 'as_first' | 'as_second' | 'tournaments' | 'referee_name' | string;

/** Quante categorie mostrare come colonne. Oltre, la tabella non si legge piu'
 *  e il pannello resta il posto giusto per il dettaglio. */
const COLONNE_CATEGORIA = 6;

const COLONNE: { chiave: Ordine; etichetta: string; larghezza: number; numerica: boolean }[] = [
  { chiave: 'referee_name', etichetta: 'Referee', larghezza: 200, numerica: false },
  { chiave: 'matches', etichetta: 'Assignments', larghezza: 110, numerica: true },
  { chiave: 'as_first', etichetta: 'R1', larghezza: 60, numerica: true },
  { chiave: 'as_second', etichetta: 'R2', larghezza: 60, numerica: true },
  { chiave: 'firstRate', etichetta: 'R1 %', larghezza: 78, numerica: true },
  { chiave: 'tournaments', etichetta: 'Tournaments', larghezza: 110, numerica: true },
  { chiave: 'average', etichetta: 'Per tournament', larghezza: 112, numerica: true },
  { chiave: 'seasons', etichetta: 'Seasons', larghezza: 84, numerica: true },
];

const overviewColumns = ['referee_name', 'tournaments', 'firstRate', 'matches']
  .map(key => COLONNE.find(c => c.chiave === key)!);

function metric(r: Riga, key: string) {
  if (key === 'firstRate') return r.matches ? 100 * r.as_first / r.matches : 0;
  if (key === 'average') return r.tournaments ? r.matches / r.tournaments : 0;
  if (key === 'seasons') return r.seasons ?? 1;
  return Number(r[key as keyof Riga]);
}

function displayMetric(r: Riga, key: string) {
  const n = metric(r, key);
  if (key === 'firstRate') return r.matches ? Math.round(n) + '%' : '—';
  if (key === 'average') return r.tournaments ? n.toFixed(1) : '—';
  return n.toLocaleString('en-US');
}

/** Il VIS parla per cifre; qui si parla a un umano. */
const ALTRO = 'Altro';
const ALTRA = 'Non determinata';

/** Le intestazioni devono stare in due righe da 92px. */
function etichettaCorta(c: string): string {
  return shortCategoryLabel(c);
}

function etichettaGenere(g: string | null): string {
  if (g === 'M') return 'M';
  if (g === 'W') return 'W';
  // "M + W" e' l'etichetta che l'app usa gia' nella selezione tornei: non
  // vale la pena inventarne una seconda per la stessa cosa.
  if (g === 'MIXED') return 'M + W';
  return '';
}

export default function RefereeStatsLab() {
  return (
    <View style={stili.pagina}>
      <NavigationHeader
        title="Statistics"
        showStatusBar={false}
        rightComponent={
          <Pressable
            accessibilityRole="button"
            hitSlop={8}
            onPress={() => router.canGoBack() ? router.back() : router.replace('/tournament-selection')}
          >
            <Text style={{ color: '#fff', fontWeight: '600' }}>Back</Text>
          </Pressable>
        }
      />
      <StatisticsContent />
    </View>
  );
}

function StatisticsContent() {
  const { width } = useWindowDimensions();
  const [table, setTable] = useState<boolean | null>(null);
  const [limit, setLimit] = useState(40);
  const full = table ?? width >= 850;
  const [history, setHistory] = useState(false);
  const [carriera, setCarriera] = useState<Riga[]>([]);
  const [stagionali, setStagionali] = useState<Riga[]>([]);
  const [perCategoria, setPerCategoria] = useState<PerCategoria[]>([]);
  const [stagione, setStagione] = useState<number | 'carriera'>('carriera');
  const columns = stagione === 'carriera' ? COLONNE : COLONNE.filter(c => c.chiave !== 'seasons');
  const [ordine, setOrdine] = useState<Ordine>('matches');
  const [crescente, setCrescente] = useState(false);
  const [cerca, setCerca] = useState('');
  const [caricamento, setCaricamento] = useState(true);
  const [errore, setErrore] = useState<string | null>(null);
  const [accesso, setAccesso] = useState<StatoAccesso | null>(null);

  // Il pannello di dettaglio. I dati NON si caricano insieme al resto: sono
  // decine di migliaia di righe una volta che lo storico sara' completo, e
  // servono solo per l'arbitro su cui si e' cliccato.
  const [aperto, setAperto] = useState<Riga | null>(null);
  const [tornei, setTornei] = useState<Torneo[]>([]);
  const [selected, setSelected] = useState<Partita | null>(null);
  const [partite, setPartite] = useState<Partita[]>([]);
  const [torneoEspanso, setTorneoEspanso] = useState<string | null>(null);
  const [categoria, setCategoria] = useState<string | null>(null);
  const [confed, setConfed] = useState<string | null>(null);
  const [caricaDettaglio, setCaricaDettaglio] = useState(false);
  const [erroreDettaglio, setErroreDettaglio] = useState<string | null>(null);

  const carica = useCallback(async () => {
    setErrore(null);
    try {
      const [c, s, k] = await Promise.all([
        leggi<Riga>('referee_career_stats', 'select=*'),
        leggi<Riga>('referee_season_stats', 'select=*'),
        leggi<PerCategoria>(
          'referee_category_stats',
          'select=vis_referee_no,season,category,matches,rank'
        ),
      ]);
      setCarriera(c);
      setStagionali(s);
      setPerCategoria(k);
    } catch (e) {
      setErrore(e instanceof Error ? e.message : String(e));
    } finally {
      setCaricamento(false);
    }
  }, []);

  useEffect(() => {
    let vivo = true;
    (async () => {
      const a = await statoAccesso();
      if (!vivo) return;
      setAccesso(a);
      // Si carica solo se il database ci risponderebbe. Chiedere lo stesso
      // produrrebbe zero righe e un "nessun dato" indistinguibile da un
      // database vuoto.
      if (a.stato === 'autorizzato') await carica();
      else setCaricamento(false);
    })();
    return () => {
      vivo = false;
    };
  }, [carica]);

  const detailRequest = useRef(0);
  const apriDettaglio = useCallback(
    async (riga: Riga) => {
      const request = ++detailRequest.current;
      setAperto(riga);
      setTornei([]);
      setPartite([]);
      setTorneoEspanso(null);
      setErroreDettaglio(null);
      setCaricaDettaglio(true);
      try {
        const filtro = `vis_referee_no=eq.${encodeURIComponent(riga.vis_referee_no)}`;
        const [t, p] = await Promise.all([
          leggi<Torneo>(
            'referee_tournament_stats',
            // Prima i tornei che contano, poi i piu' recenti fra pari grado.
            `select=*&${filtro}`
          ),
          leggi<Partita>(
            'referee_match_log',
            `select=*&${filtro}${riga.season ? `&season=eq.${riga.season}` : ''}`
          ),
        ]);
        if (request !== detailRequest.current) return;
        setTornei(t);
        setPartite(p);
      } catch (e) {
        if (request !== detailRequest.current) return;
        setErroreDettaglio(e instanceof Error ? e.message : String(e));
      } finally {
        if (request === detailRequest.current) setCaricaDettaglio(false);
      }
    },
    []
  );

  const partitePerTorneo = useMemo(() => {
    const per = new Map<string, Partita[]>();
    for (const p of partite) {
      const k = p.tournament_no ?? '—';
      if (!per.has(k)) per.set(k, []);
      per.get(k)!.push(p);
    }
    return per;
  }, [partite]);

  // Nel pannello si mostra la stagione selezionata, non tutta la carriera:
  // altrimenti cliccare su una riga del 2026 aprirebbe anche i tornei del 2025,
  // e il totale nel pannello non corrisponderebbe al numero appena cliccato.
  const perStagione = useMemo(
    () => (stagione === 'carriera' ? tornei : tornei.filter((t) => t.season === stagione)),
    [tornei, stagione]
  );

  // I due filtri si sommano: confederazione E categoria. Sono domande diverse
  // — "chi organizzava" e "che livello era" — e la piu' interessante e'
  // proprio l'intersezione: quanti Futures FIVB, quanti U18 CEV.
  const torneiVisibili = useMemo(
    () =>
      perStagione.filter(
        (t) =>
          // `null` e' un valore vero — "non determinata", "non classificato" —
          // e va filtrabile come gli altri, non confuso con "nessun filtro".
          (!confed || (t.confederation ?? ALTRA) === confed) &&
          (!categoria || (t.category ?? ALTRO) === categoria)
      ),
    [perStagione, confed, categoria]
  );

  /** Conteggi calcolati sull'ALTRO filtro gia' applicato: cosi' i numeri sulle
   *  pillole dicono cosa si otterrebbe cliccandole, non un totale generico. */
  const confederazioni = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of perStagione) {
      if (categoria && (t.category ?? ALTRO) !== categoria) continue;
      const k = t.confederation ?? ALTRA;
      m.set(k, (m.get(k) ?? 0) + t.matches);
    }
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [perStagione, categoria]);

  const categorie = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of perStagione) {
      if (confed && (t.confederation ?? ALTRA) !== confed) continue;
      const k = t.category ?? ALTRO;
      m.set(k, (m.get(k) ?? 0) + t.matches);
    }
    // Per importanza, non per volume: e' la stessa scala delle colonne, e
    // averne due diverse nella stessa schermata confonderebbe.
    const peso = new Map<string, number>();
    for (const t of perStagione) if (t.rank != null) peso.set(t.category ?? ALTRO, t.rank);
    return [...m.entries()].sort(
      (a, b) => (peso.get(a[0]) ?? 9999) - (peso.get(b[0]) ?? 9999)
    );
  }, [perStagione, confed]);

  const stagioni = useMemo(() => {
    const viste = new Set<number>();
    for (const r of stagionali) if (r.season != null) viste.add(r.season);
    return [...viste].sort((a, b) => b - a);
  }, [stagionali]);

  /** Le categorie da mostrare come colonne: le piu' frequenti nella selezione
   *  corrente, non un elenco deciso a priori. Cambiando stagione cambiano, ed
   *  e' giusto — nel 2013 il Beach Pro Tour non esisteva. */
  const colonneCategoria = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of perCategoria) {
      if (stagione !== 'carriera' && r.season !== stagione) continue;
      m.set(r.category, (m.get(r.category) ?? 0) + r.matches);
    }
    const rank = new Map<string, number>();
    for (const r of perCategoria) if (r.rank != null) rank.set(r.category, r.rank);
    const peso = (c: string) => rank.get(c) ?? 9999;

    // Si SCEGLIE per volume — le colonne devono dire qualcosa su questo
    // arbitro — ma si ORDINA per importanza. Scegliere per importanza
    // riempirebbe la tabella di Olimpiadi e Mondiali, dove quasi nessuno ha un
    // numero, lasciando fuori i Futures dove ce l'hanno tutti.
    return [...m.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, COLONNE_CATEGORIA)
      .map(([c]) => c)
      .sort((a, b) => peso(a) - peso(b));
  }, [perCategoria, stagione]);

  /** arbitro -> categoria -> partite, per la selezione corrente. */
  const conteggi = useMemo(() => {
    const m = new Map<string, Map<string, number>>();
    for (const r of perCategoria) {
      if (stagione !== 'carriera' && r.season !== stagione) continue;
      if (!m.has(r.vis_referee_no)) m.set(r.vis_referee_no, new Map());
      const p = m.get(r.vis_referee_no)!;
      p.set(r.category, (p.get(r.category) ?? 0) + r.matches);
    }
    return m;
  }, [perCategoria, stagione]);

  const perCat = useCallback(
    (visNo: string, cat: string) => conteggi.get(visNo)?.get(cat) ?? 0,
    [conteggi]
  );

  const righe = useMemo(() => {
    const base =
      stagione === 'carriera' ? carriera : stagionali.filter((r) => r.season === stagione);

    const filtrate = cerca.trim()
      ? base.filter((r) =>
          (r.referee_name ?? '').toLowerCase().includes(cerca.trim().toLowerCase()) ||
          (r.federation_code ?? '').toLowerCase().includes(cerca.trim().toLowerCase())
        )
      : base;

    const segno = crescente ? 1 : -1;
    return [...filtrate].sort((a, b) => {
      if (ordine === 'referee_name') {
        return segno * (a.referee_name ?? '').localeCompare(b.referee_name ?? '');
      }
      // Una colonna di categoria non e' un campo della riga: il valore va
      // cercato nei conteggi. Il prefisso la distingue da `matches`, che e' un
      // campo vero e potrebbe chiamarsi come una categoria.
      if (ordine.startsWith('cat:')) {
        const c = ordine.slice(4);
        return segno * (perCat(a.vis_referee_no, c) - perCat(b.vis_referee_no, c));
      }
      return segno * (metric(a, ordine) - metric(b, ordine));
    });
  }, [carriera, stagionali, stagione, cerca, ordine, crescente, perCat]);

  const totali = useMemo(
    () => ({
      arbitri: righe.length,
      designazioni: righe.reduce((n, r) => n + r.matches, 0),
    }),
    [righe]
  );

  const cambiaOrdine = (c: Ordine) => {
    if (c === ordine) setCrescente((v) => !v);
    else {
      setOrdine(c);
      setCrescente(c === 'referee_name');
    }
  };

  if (accesso && accesso.stato !== 'autorizzato') {
    return (
      <ScrollView contentContainerStyle={stili.centro}>
        <Text style={stili.titoloErrore}>
          {accesso.stato === 'non_configurato'
            ? 'Sign in is not configured'
            : accesso.stato === 'anonimo'
              ? 'Sign in required'
              : 'Statistics are temporarily unavailable'}
        </Text>
        <Text style={stili.testoErrore}>
          {accesso.stato === 'non_configurato'
            ? accesso.dettaglio
            : accesso.stato === 'anonimo'
              ? 'Sign in with Google to view statistics. Anyone can create an account.'
              : `${accesso.email ?? 'This account'} is signed in. Please try again in a moment.`}
        </Text>
        {accesso.stato !== 'non_configurato' && (
          <Pressable style={stili.bottone} onPress={() => router.push('/accedi')}>
            <Text style={stili.testoBottone}>Go to sign in</Text>
          </Pressable>
        )}
      </ScrollView>
    );
  }

  if (history && accesso?.stato === 'autorizzato') {
    return (
      <ScrollView style={stili.pagina}>
        <View style={stili.intestazione}>
          <Pressable onPress={() => setHistory(false)}><Text>← Referee statistics</Text></Pressable>
          <Text style={stili.titolo}>Historical assignments</Text>
        </View>
        <RefereeHistory />
      </ScrollView>
    );
  }

  if (caricamento) {
    return (
      <View style={stili.centro}>
        <ActivityIndicator size="large" color={colors.primary} />
        <Text style={stili.attesa}>Loading aggregated statistics…</Text>
      </View>
    );
  }

  if (errore) {
    return (
      <ScrollView contentContainerStyle={stili.centro}>
        <Text style={stili.titoloErrore}>Unable to load statistics</Text>
        <Text style={stili.testoErrore}>{errore}</Text>
        <Pressable style={stili.bottone} onPress={carica}>
          <Text style={stili.testoBottone}>Try again</Text>
        </Pressable>
      </ScrollView>
    );
  }

  return (
    <ScrollView
      style={stili.pagina}
      refreshControl={<RefreshControl refreshing={false} onRefresh={carica} />}
    >
      {selected && <RefereeMatchSheet row={selected} close={() => setSelected(null)} />}
      <View style={stili.banner}>
        <Text style={stili.bannerTitle}>Referee statistics</Text>
        <Text style={stili.last}>Latest assignment · {carriera.reduce((last, r) => (r.last_match || '') > last ? r.last_match! : last, '') || '—'}</Text>
        <View style={stili.summary}>
          <View>
            <Text style={stili.big}>{totali.arbitri.toLocaleString('en-US')}</Text>
            <Text style={stili.last}>Referees</Text>
          </View>
          <View>
            <Text style={stili.big}>{totali.designazioni.toLocaleString('en-US')}</Text>
            <Text style={stili.last}>Assignments</Text>
          </View>
        </View>
        <RefereeComparison officials={carriera} season={stagione === "carriera" ? null : stagione} />
        <Pressable style={stili.historyLink} onPress={() => setHistory(true)}>
          <Text style={stili.historyText}>Historical assignments · 2008–2013</Text>
          <Text style={stili.historyText}>›</Text>
        </Pressable>
      </View>

      <View style={stili.filtri}>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flexGrow: 0 }}>
        <View style={stili.stagioni}>
          <Pressable
            style={[stili.pillola, stagione === 'carriera' && stili.pillolaAttiva]}
            onPress={() => { setAperto(null); setStagione('carriera'); }}
          >
            <Text style={[stili.testoPillola, stagione === 'carriera' && stili.testoPillolaAttiva]}>
              Career
            </Text>
          </Pressable>
          {stagioni.map((s) => (
            <Pressable
              key={s}
              style={[stili.pillola, stagione === s && stili.pillolaAttiva]}
              onPress={() => { setAperto(null); if (ordine === 'seasons') setOrdine('matches'); setStagione(s); }}
            >
              <Text style={[stili.testoPillola, stagione === s && stili.testoPillolaAttiva]}>
                {s}
              </Text>
            </Pressable>
          ))}
        </View>

        </ScrollView>
        <TextInput
          style={stili.ricerca}
          placeholder="Search by name or federation…"
          placeholderTextColor={colors.textTertiary}
          value={cerca}
          onChangeText={setCerca}
        />

        <View style={stili.switcher}>
          {['Overview', 'Full table'].map((label, i) => (
            <Pressable key={label} style={[stili.tab, full === (i === 1) && stili.selected]}
              onPress={() => setTable(i === 1)}>
              <Text style={full === (i === 1) ? stili.tabActive : stili.tabText}>{label}</Text>
            </Pressable>
          ))}
        </View>
      </View>

      {!full ? (
        <View style={stili.list}>
          <View style={stili.listHeader}>
            {overviewColumns.map(c => (
              <Pressable key={c.chiave} accessibilityLabel={c.etichetta} style={c.numerica ? stili.overNum : { flex: 1 }} onPress={() => cambiaOrdine(c.chiave)}>
                <Text style={[stili.overLabel, c.numerica && stili.numerica]}>{c.chiave === 'tournaments' ? 'Events' : c.chiave === 'matches' ? 'Total' : c.etichetta}{ordine === c.chiave ? (crescente ? ' ↑' : ' ↓') : ''}</Text>
              </Pressable>
            ))}
          </View>
          {righe.slice(0, limit).map((r) => (
            <Pressable key={r.vis_referee_no} style={stili.person}
              onPress={() => router.push(`/arbitro/${encodeURIComponent(r.vis_referee_no)}${r.season ? `?season=${r.season}` : ''}`)}>
              {width >= 360 && <View style={stili.country}>
                {!!r.federation_code && <FlagImage federationCode={r.federation_code} showPlaceholder={false} />}
                <Text style={stili.code}>{r.federation_code || '—'}</Text>
              </View>}
              <View style={{ flex: 1 }}>
                {width < 360 && <View style={stili.smallCountry}>
                  {!!r.federation_code && <FlagImage federationCode={r.federation_code} showPlaceholder={false} />}
                  <Text style={stili.code}>{r.federation_code || '—'}</Text>
                </View>}
                <Text style={stili.personName}>{r.referee_name || '#' + r.vis_referee_no}</Text>
                <Text style={stili.roles}>R1 {r.as_first} · R2 {r.as_second}</Text>
              </View>
              <Text style={stili.overNum}>{r.tournaments}</Text>
              <Text style={stili.overNum}>{displayMetric(r, 'firstRate')}</Text>
              <Text style={[stili.overNum, stili.total]}>{displayMetric(r, 'matches')}</Text>
            </Pressable>
          ))}
          {!righe.length && <Text style={stili.vuoto}>No matching referees</Text>}
          {limit < righe.length && <Pressable style={stili.tab} onPress={() => setLimit(n => n + 40)}>
            <Text style={stili.tabText}>Show more · {limit} of {righe.length}</Text>
          </Pressable>}
        </View>
      ) : (
      <ScrollView horizontal showsHorizontalScrollIndicator>
        <View>
          <View style={stili.rigaIntestazione}>
            {columns.map((c) => (
              <Pressable
                key={c.chiave}
                style={[stili.cella, { width: c.larghezza }]}
                onPress={() => cambiaOrdine(c.chiave)}
              >
                <Text
                  style={[
                    stili.testoIntestazione,
                    c.numerica && stili.numerica,
                    ordine === c.chiave && stili.ordinata,
                  ]}
                >
                  {c.etichetta}
                  {ordine === c.chiave ? (crescente ? ' ▲' : ' ▼') : ''}
                </Text>
              </Pressable>
            ))}
            {colonneCategoria.map((c) => (
              <Pressable
                key={c}
                style={[stili.cella, { width: 92 }]}
                onPress={() => cambiaOrdine(`cat:${c}`)}
              >
                <Text
                  style={[
                    stili.testoIntestazione,
                    stili.numerica,
                    ordine === `cat:${c}` && stili.ordinata,
                  ]}
                  numberOfLines={2}
                >
                  {etichettaCorta(c)}
                  {ordine === `cat:${c}` ? (crescente ? ' ▲' : ' ▼') : ''}
                </Text>
              </Pressable>
            ))}
            <View style={[stili.cella, { width: 70 }]}>
              <Text style={stili.testoIntestazione}>Fed.</Text>
            </View>
            <View style={[stili.cella, { width: 190 }]}>
              <Text style={stili.testoIntestazione}>Period</Text>
            </View>
          </View>

          {righe.map((r, i) => (
            <React.Fragment key={`${r.vis_referee_no}-${r.season ?? 'c'}`}>
            <Pressable
              style={[
                stili.riga,
                i % 2 === 1 && stili.rigaAlterna,
                aperto?.vis_referee_no === r.vis_referee_no && stili.rigaAperta,
              ]}
              onPress={() =>
                aperto?.vis_referee_no === r.vis_referee_no ? setAperto(null) : apriDettaglio(r)
              }
            >
              {/* Il NOME porta alla scheda; il resto della riga apre il
                  pannello in linea. Due gesti, due profondita': l'occhiata
                  veloce senza perdere il posto, e la scheda intera. */}
              <Pressable
                style={[stili.cella, { width: 200 }]}
                onPress={(e) => {
                  // Senza questo il click arriva anche alla riga, che aprirebbe
                  // il pannello un istante prima di lasciare la pagina.
                  (e as unknown as { stopPropagation?: () => void }).stopPropagation?.();
                  router.push(`/arbitro/${encodeURIComponent(r.vis_referee_no)}${r.season ? `?season=${r.season}` : ''}`);
                }}
              >
                <Text style={[stili.nome, stili.nomeCliccabile]} numberOfLines={1}>
                  {r.referee_name ?? `#${r.vis_referee_no}`}
                </Text>
              </Pressable>
              {columns.slice(1).map(c => (
                <View key={c.chiave} style={[stili.cella, { width: c.larghezza }]}>
                  <Text style={[stili.valore, stili.numerica, c.chiave === 'matches' && stili.forte]}>
                    {displayMetric(r, c.chiave)}
                  </Text>
                </View>
              ))}
              {colonneCategoria.map((c) => {
                const n = perCat(r.vis_referee_no, c);
                return (
                  <View key={c} style={[stili.cella, { width: 92 }]}>
                    {/* Uno zero scritto e' rumore su una tabella di 700 righe:
                        cio' che conta e' dove i numeri ci sono. */}
                    <Text style={[stili.valore, stili.numerica, n === 0 && stili.zero]}>
                      {n === 0 ? '·' : n}
                    </Text>
                  </View>
                );
              })}
              <View style={[stili.cella, { width: 70 }]}>
                <Text style={stili.valore}>{r.federation_code ?? '—'}</Text>
              </View>
              <View style={[stili.cella, { width: 190 }]}>
                <Text style={stili.debole}>
                  {r.first_match ?? '—'} → {r.last_match ?? '—'}
                  {r.seasons != null ? `  (${r.seasons} ${r.seasons === 1 ? 'season' : 'seasons'})` : ''}
                </Text>
              </View>
            </Pressable>

            {aperto?.vis_referee_no === r.vis_referee_no && (
              <View style={stili.dettaglio}>
                {caricaDettaglio && (
                  <View style={stili.pannelloCentro}>
                    <ActivityIndicator color={colors.primary} />
                  </View>
                )}

                {erroreDettaglio && (
                  <Text style={stili.testoErrore}>{erroreDettaglio}</Text>
                )}

                {!caricaDettaglio && !erroreDettaglio && confederazioni.length > 1 && (
                  <View style={stili.categorie}>
                    <Text style={stili.etichettaFiltro}>Confederation</Text>
                    <Pressable
                      style={[stili.pillolaPiccola, !confed && stili.pillolaAttiva]}
                      onPress={() => setConfed(null)}
                    >
                      <Text style={[stili.testoPillolaPiccola, !confed && stili.testoPillolaAttiva]}>
                        All
                      </Text>
                    </Pressable>
                    {confederazioni.map(([nome, n]) => (
                      <Pressable
                        key={nome}
                        style={[stili.pillolaPiccola, confed === nome && stili.pillolaAttiva]}
                        onPress={() => setConfed(confed === nome ? null : nome)}
                      >
                        <Text
                          style={[
                            stili.testoPillolaPiccola,
                            confed === nome && stili.testoPillolaAttiva,
                          ]}
                        >
                          {nome === ALTRA ? 'Unknown' : nome} · {n}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                )}

                {!caricaDettaglio && !erroreDettaglio && categorie.length > 1 && (
                  <View style={stili.categorie}>
                    <Text style={stili.etichettaFiltro}>Category</Text>
                    <Pressable
                      style={[stili.pillolaPiccola, !categoria && stili.pillolaAttiva]}
                      onPress={() => setCategoria(null)}
                    >
                      <Text style={[stili.testoPillolaPiccola, !categoria && stili.testoPillolaAttiva]}>
                        All
                      </Text>
                    </Pressable>
                    {categorie.map(([nome, n]) => (
                      <Pressable
                        key={nome}
                        style={[stili.pillolaPiccola, categoria === nome && stili.pillolaAttiva]}
                        onPress={() => setCategoria(categoria === nome ? null : nome)}
                      >
                        <Text
                          style={[
                            stili.testoPillolaPiccola,
                            categoria === nome && stili.testoPillolaAttiva,
                          ]}
                        >
                          {categoryLabel(nome)} · {n}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                )}

                {!caricaDettaglio && !erroreDettaglio && torneiVisibili.length === 0 && (
                  <Text style={stili.debole}>No tournaments for this selection.</Text>
                )}

                {!caricaDettaglio &&
                  !erroreDettaglio &&
                  torneiVisibili.map((t) => {
                    const espanso = torneoEspanso === t.tournament_no;
                    const sue = (partitePerTorneo.get(t.tournament_no) ?? []).filter(
                      (p) => stagione === 'carriera' || p.season === stagione
                    );
                    return (
                      <View key={t.tournament_no} style={stili.torneo}>
                        <Pressable
                          style={stili.torneoTesta}
                          onPress={() => setTorneoEspanso(espanso ? null : t.tournament_no)}
                        >
                          <View style={{ flex: 1 }}>
                            <Text style={stili.torneoNome}>
                              {espanso ? '▾ ' : '▸ '}
                              {t.tournament_name ?? `VIS tournament ${t.tournament_no}`}
                              {t.gender ? (
                                <Text style={stili.genere}>{`  ${etichettaGenere(t.gender)}`}</Text>
                              ) : null}
                              <Text style={stili.categoria}>
                                {`  ${t.confederation ?? ''}${t.confederation ? ' · ' : ''}${
                                  t.category ? categoryLabel(t.category) : `Other (type ${t.tournament_type ?? '?'})`
                                }`}
                              </Text>
                            </Text>
                            <Text style={stili.debole}>
                              {t.first_match ?? '—'} → {t.last_match ?? '—'}
                              {t.country ? ` · ${t.country}` : ''}
                              {t.season ? ` · ${t.season}` : ''}
                            </Text>
                          </View>
                          <Text style={stili.torneoConto}>
                            {t.matches}
                            <Text
                              style={stili.debole}
                            >{`  ${t.as_first}×R1 ${t.as_second}×R2`}</Text>
                          </Text>
                        </Pressable>

                        {espanso &&
                          sue.map((p) => (
                            <Pressable key={p.match_no} accessibilityRole="button" onPress={() => setSelected(p)} style={stili.partita}>
                              <Text style={stili.partitaData}>
                                {p.local_date ?? '—'}
                                {p.local_time ? ` ${p.local_time.slice(0, 5)}` : ''}
                              </Text>
                              <Text style={stili.partitaFase} numberOfLines={2}>
                                {phaseLabel(p.phase && p.phase !== 'Altro' ? p.phase : p.round_name)}
                              </Text>
                              <Text style={stili.partitaRuolo}>
                                {p.role === 'FIRST' ? 'R1' : p.role === 'SECOND' ? 'R2' : '—'}
                              </Text>
                              <Text style={stili.partitaSquadre} numberOfLines={1}>
                                {p.team_a_name ?? '—'} vs {p.team_b_name ?? '—'}
                              </Text>
                              <Text style={stili.partitaPunti}>
                                {p.match_points_a != null && p.match_points_b != null && (p.match_points_a > 0 || p.match_points_b > 0)
                                  ? `${p.match_points_a}–${p.match_points_b}`
                                  : '—'}
                              </Text>
                              <Text style={stili.arrow}>›</Text>
                            </Pressable>
                          ))}

                        {espanso && sue.length === 0 && (
                          <Text style={[stili.debole, stili.partitaVuota]}>
                            No matches recorded for this tournament in the current selection.
                          </Text>
                        )}
                      </View>
                    );
                  })}
              </View>
            )}
            </React.Fragment>
          ))}

          {righe.length === 0 && (
            <View style={stili.vuoto}>
              <Text style={stili.debole}>
                No statistics yet. Historical data may still be loading, or the statistics may not have been calculated yet.
              </Text>
            </View>
          )}
        </View>
      </ScrollView>

      )}
      <View style={stili.piede}>
        <Text style={stili.debole}>
          Assignments include matches without a reported score. Statistics are recalculated after each historical import.
        </Text>
      </View>

    </ScrollView>
  );
}

const stili = StyleSheet.create({
  pagina: { flex: 1, backgroundColor: colors.background },
  centro: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: spacing.lg,
    backgroundColor: colors.background,
  },
  attesa: { marginTop: spacing.md, color: colors.textSecondary },
  titoloErrore: { fontSize: 20, fontWeight: '700', color: colors.error, marginBottom: spacing.sm },
  testoErrore: {
    color: colors.textSecondary,
    textAlign: 'center',
    marginBottom: spacing.lg,
    maxWidth: 560,
  },
  bottone: {
    backgroundColor: colors.primary,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    borderRadius: spacing.borderRadius,
  },
  testoBottone: { color: colors.onPrimary, fontWeight: '600' },

  banner: { margin: 12, padding: 16, backgroundColor: stats.ink, borderRadius: 16 },
  bannerTitle: { color: colors.surface, fontSize: 23, lineHeight: 30, fontWeight: '800' },
  last: { color: stats.light, fontSize: 13, lineHeight: 18 },
  summary: { flexDirection: 'row', flexWrap: 'wrap', gap: 32, marginVertical: 14 },
  big: { color: colors.surface, fontSize: 26, lineHeight: 31, fontWeight: '800' },
  historyLink: { borderTopWidth: 1, borderColor: stats.muted, paddingTop: 10, flexDirection: 'row', justifyContent: 'space-between', gap: 6 },
  historyText: { color: stats.tint, fontSize: 13, fontWeight: '600', flexShrink: 1 },
  switcher: { flexDirection: 'row', backgroundColor: stats.track, padding: 4, marginTop: 10, borderRadius: 12 },
  tab: { flex: 1, paddingVertical: 8, alignItems: 'center', borderRadius: 9 },
  selected: { backgroundColor: stats.accent },
  tabActive: { color: colors.surface, fontWeight: '700', fontSize: 14 },
  tabText: { color: stats.accent, fontWeight: '700', fontSize: 14 },
  list: { marginHorizontal: 12, borderRadius: 14, borderWidth: 1, borderColor: stats.edge, backgroundColor: colors.surface },
  overNum: { width: 48, textAlign: 'right', color: stats.ink, fontSize: 13, lineHeight: 20, fontWeight: '600', fontVariant: ['tabular-nums'] },
  overLabel: { color: stats.accent, fontSize: 11, lineHeight: 20, fontWeight: '700' },
  listHeader: { padding: 10, gap: 5, flexDirection: 'row', justifyContent: 'space-between' },
  person: { flexDirection: 'row', alignItems: 'center', padding: 10, gap: 5, borderTopWidth: 1, borderColor: stats.edge },
  smallCountry: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 3 },
  country: { alignItems: 'center', width: 32, gap: 4 },
  code: { fontSize: 11, lineHeight: 14, fontWeight: '700', color: stats.muted },
  personName: { fontSize: 15, lineHeight: 20, fontWeight: '700', color: stats.ink },
  roles: { fontSize: 12, lineHeight: 18, color: stats.muted, marginTop: 3 },
  total: { fontSize: 15, fontWeight: '800', color: stats.accent, fontVariant: ['tabular-nums'] },
  arrow: { fontSize: 21, color: stats.muted },
  intestazione: { padding: spacing.lg, paddingBottom: spacing.md },
  titolo: { fontSize: 24, fontWeight: '700', color: colors.textPrimary },
  sottotitolo: { marginTop: spacing.xs, color: colors.textSecondary, lineHeight: 20 },

  filtri: { paddingHorizontal: 12, paddingBottom: spacing.md },
  stagioni: { flexDirection: 'row', gap: 6 },
  pillola: {
    paddingHorizontal: spacing.md,
    paddingVertical: 6,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  pillolaAttiva: { backgroundColor: stats.accent, borderColor: stats.accent },
  testoPillola: { color: colors.textSecondary, fontSize: 14 },
  testoPillolaAttiva: { color: colors.onPrimary, fontWeight: '600' },
  ricerca: {
    marginTop: spacing.md,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: spacing.borderRadius,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    backgroundColor: colors.surface,
    color: colors.textPrimary,
  },
  riepilogo: { marginTop: spacing.sm, color: colors.textTertiary, fontSize: 13 },

  rigaIntestazione: {
    flexDirection: 'row',
    borderBottomWidth: 2,
    borderBottomColor: colors.border,
    paddingHorizontal: spacing.lg,
  },
  riga: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingHorizontal: spacing.lg,
  },
  rigaAlterna: { backgroundColor: colors.surface },
  cella: { paddingVertical: spacing.sm, paddingRight: spacing.sm, justifyContent: 'center' },
  testoIntestazione: { fontSize: 13, fontWeight: '700', color: colors.textSecondary },
  ordinata: { color: colors.textPrimary },
  numerica: { textAlign: 'right' },
  nome: { color: colors.textPrimary, fontSize: 15 },
  nomeCliccabile: { color: stats.accent, textDecorationLine: 'underline' },
  valore: { color: colors.textSecondary, fontSize: 15 },
  forte: { color: colors.textPrimary, fontWeight: '700' },
  zero: { color: colors.border },
  debole: { color: colors.textTertiary, fontSize: 13, lineHeight: 18 },
  vuoto: { padding: spacing.lg, maxWidth: 560 },
  piede: { padding: spacing.lg },

  // Il dettaglio si apre SOTTO la riga, dentro la tabella: cosi' resta
  // visibile chi si sta guardando e quali sono i suoi numeri, che un pannello
  // sovrapposto nascondeva.
  rigaAperta: { backgroundColor: '#F4F4F5' },
  dettaglio: {
    // Larga quanto la tabella, colonne di categoria comprese.
    alignSelf: 'stretch',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    backgroundColor: '#FAFAFA',
    borderBottomWidth: 2,
    borderBottomColor: colors.border,
  },
  pannelloCentro: { padding: spacing.lg, alignItems: 'center' },
  genere: { color: colors.textTertiary, fontSize: 13, fontWeight: '400' },
  // La categoria non e' un ornamento: e' cio' che distingue un Futures da un
  // Elite16 quando il nome del torneo e' solo il nome della citta'.
  categoria: { color: colors.accent, fontSize: 12, fontWeight: '600' },
  categorie: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    marginBottom: spacing.sm,
  },
  etichettaFiltro: {
    color: colors.textTertiary,
    fontSize: 11,
    textTransform: 'uppercase',
    width: 96,
  },
  pillolaPiccola: {
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  testoPillolaPiccola: { color: colors.textSecondary, fontSize: 12 },

  torneo: { marginBottom: spacing.sm },
  torneoTesta: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: spacing.sm,
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  torneoNome: { color: colors.textPrimary, fontSize: 15, fontWeight: '600' },
  torneoConto: { color: colors.textPrimary, fontSize: 15, fontWeight: '700' },

  partita: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingLeft: spacing.md,
    gap: spacing.sm,
  },
  partitaData: { width: 110, color: colors.textSecondary, fontSize: 13 },
  partitaFase: { width: 90, color: colors.textTertiary, fontSize: 13 },
  partitaRuolo: { width: 28, color: colors.textSecondary, fontSize: 13, fontWeight: '700' },
  partitaSquadre: { flex: 1, color: colors.textPrimary, fontSize: 14 },
  partitaPunti: { width: 50, textAlign: 'right', color: colors.textPrimary, fontSize: 14 },
  partitaVuota: { paddingLeft: spacing.md, paddingVertical: spacing.sm },
});
