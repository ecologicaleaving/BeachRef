/**
 * Google access for referee statistics (issues #97, #120).
 * OAuth provisions the account; every authenticated identity can read statistics.
 * The database RPC remains authoritative so an incomplete deployment fails closed.
 * The SDK loads on demand, only when an auth/statistics page needs a session.
 */

import type { SupabaseClient, Session } from '@supabase/supabase-js';
import { dimentica, ricorda } from './statoRicordato';

const SUPABASE_URL = process.env.EXPO_PUBLIC_SUPABASE_URL;
const SUPABASE_ANON_KEY = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

export type StatoAccesso =
  | { stato: 'non_configurato'; dettaglio: string }
  | { stato: 'anonimo' }
  | { stato: 'autenticato_non_autorizzato'; email: string | null }
  | { stato: 'autorizzato'; email: string | null; nome: string | null };

let clientPromise: Promise<SupabaseClient> | null = null;

const OPZIONI = {
  auth: {
    // SPENTO, e non e' una svista.
    //
    // `detectSessionInUrl` scambia il codice da solo quando il client viene
    // costruito. Con `completaRitorno()` che fa la stessa cosa in modo
    // esplicito, i due meccanismi corrono sullo stesso codice: il primo
    // consuma il verificatore PKCE, il secondo lo trova vuoto e fallisce con
    //
    //   invalid request: both auth code and code verifier should be non-empty
    //
    // Un codice OAuth si spende UNA volta. Due meccanismi che provano a
    // spenderlo sono uno di troppo, e quello da tenere e' l'esplicito: agisce
    // quando decidiamo noi, e il suo errore arriva a chi puo' mostrarlo.
    detectSessionInUrl: false,
    persistSession: true,
    autoRefreshToken: true,
    flowType: 'pkce' as const,
    // Memoria PROPRIA. `services/supabase.ts` costruisce un altro client sullo
    // stesso progetto, quindi con la stessa chiave predefinita
    // (`sb-<progetto>-auth-token`) — e su web la sua AsyncStorage e' comunque
    // localStorage. Due client che scrivono le stesse chiavi si sovrascrivono
    // sessione e verificatore PKCE a vicenda, in un ordine che dipende da
    // quale modulo viene importato prima.
    storageKey: 'sb-beachref-accesso',
  },
};

/**
 * Una promise respinta resta respinta.
 *
 * Memorizzando il client senza dimenticare i fallimenti, un `import()` andato
 * male una volta — la rete che cade mentre si scarica il chunk — renderebbe
 * l'accesso impossibile per tutta la durata della pagina, e ricaricare sarebbe
 * l'unico rimedio. Si rilancia comunque: chi ha chiamato deve vedere l'errore,
 * ma il tentativo successivo riprova davvero.
 */
function dimenticaERilancia(err: unknown): never {
  clientPromise = null;
  throw err;
}

export function accessoConfigurato(): boolean {
  return Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);
}

/**
 * Il client, costruito al primo uso e non all'import.
 *
 * `createClient` lancia se l'URL manca, e un modulo che lancia mentre viene
 * importato non ha via di degradazione: e' il difetto che ha tenuto inerte
 * `DualReadService` per mesi (issue #54). Qui l'assenza delle variabili e' uno
 * stato che si puo' mostrare, non un'eccezione.
 */
async function client(): Promise<SupabaseClient> {
  if (!accessoConfigurato()) {
    throw new Error(
      'Supabase is not configured: EXPO_PUBLIC_SUPABASE_URL or EXPO_PUBLIC_SUPABASE_ANON_KEY is missing'
    );
  }
  if (!clientPromise) {
    clientPromise = import('@supabase/supabase-js')
      .then((m) => m.createClient(SUPABASE_URL!, SUPABASE_ANON_KEY!, OPZIONI))
      .catch(dimenticaERilancia);
  }
  return clientPromise;
}

/**
 * Cosa e' tornato indietro dal giro su Google.
 *
 * Supabase, quando qualcosa non va, riporta l'utente alla pagina con
 * `?error=...&error_description=...` — oppure nel frammento, `#error=...`, a
 * seconda del punto in cui fallisce. Leggerli e' l'unica differenza fra "non
 * succede niente" e "il dominio non e' fra i Redirect URLs".
 *
 * E' il difetto che ha reso muto il primo tentativo reale: il messaggio
 * c'era, e nessuno lo guardava.
 */
export type Ritorno =
  | { tipo: 'niente' }
  | { tipo: 'codice'; codice: string }
  | { tipo: 'errore'; codice: string | null; descrizione: string | null };

export function leggiRitorno(): Ritorno {
  if (typeof window === 'undefined') return { tipo: 'niente' };

  const query = new URLSearchParams(window.location.search);
  // Il frammento non arriva mai al server, ed e' li' che finiscono gli errori
  // del flusso implicito.
  const frammento = new URLSearchParams(window.location.hash.replace(/^#/, ''));
  const prendi = (k: string) => query.get(k) ?? frammento.get(k);

  const errore = prendi('error') ?? prendi('error_code');
  if (errore) {
    return {
      tipo: 'errore',
      codice: errore,
      descrizione: prendi('error_description'),
    };
  }

  const codice = query.get('code');
  return codice ? { tipo: 'codice', codice } : { tipo: 'niente' };
}

/**
 * Completa il giro, scambiando il codice con una sessione.
 *
 * Si fa a mano invece di affidarsi a `detectSessionInUrl`, che agisce quando
 * il client viene costruito: qui il client nasce pigro, dentro una chiamata
 * asincrona, e fra il ritorno dal browser e la sua costruzione c'e' una corsa
 * che nessuno controlla. Uno scambio esplicito non ha corse — e se fallisce
 * dice perche'.
 */
export async function completaRitorno(): Promise<string | null> {
  const r = leggiRitorno();
  if (r.tipo === 'errore') {
    return r.descrizione ? `${r.codice}: ${r.descrizione}` : r.codice;
  }
  if (r.tipo !== 'codice') return null;

  const sb = await client();
  const { error } = await sb.auth.exchangeCodeForSession(r.codice);

  // L'indirizzo si ripulisce comunque: un codice gia' speso, lasciato
  // nell'URL, verrebbe riscambiato al prossimo caricamento e fallirebbe.
  if (typeof window !== 'undefined' && window.history?.replaceState) {
    const pulito = window.location.pathname + pulisciQuery(window.location.search);
    window.history.replaceState({}, '', pulito);
  }
  return error ? error.message : null;
}

/** Toglie `code` e `state`, tiene gli altri parametri per i vecchi link. */
function pulisciQuery(search: string): string {
  const q = new URLSearchParams(search);
  q.delete('code');
  q.delete('state');
  const s = q.toString();
  return s ? `?${s}` : '';
}

/** Dove Google deve riportare l'utente dopo il consenso. */
function ritorno(percorso: string): string | undefined {
  if (typeof window === 'undefined') return undefined;
  return `${window.location.origin}${percorso}`;
}

export async function entraConGoogle(percorsoDiRitorno: string): Promise<void> {
  const sb = await client();
  // `redirectTo` si omette invece di passarlo `undefined`: con
  // `exactOptionalPropertyTypes` non sono la stessa cosa, e fuori dal browser
  // (render lato server) un ritorno non esiste.
  const dove = ritorno(percorsoDiRitorno);
  const { error } = await sb.auth.signInWithOAuth({
    provider: 'google',
    options: dove ? { redirectTo: dove } : {},
  });
  if (error) throw new Error(error.message);
}

export async function esci(): Promise<void> {
  // Si dimentica PRIMA di uscire: se `signOut` fallisce, meglio un menu che
  // mostra "Accedi" a chi e' ancora dentro (rimedio: un click) che un menu che
  // mostra "Stats" a chi e' uscito.
  await dimentica();

  if (!accessoConfigurato()) return;
  const sb = await client();
  await sb.auth.signOut();
}

async function sessione(): Promise<Session | null> {
  const sb = await client();
  const { data } = await sb.auth.getSession();
  return data.session ?? null;
}

/**
 * Lo stato corrente, in una domanda sola.
 *
 * L'autorizzazione la decide il DATABASE, non questo codice: `is_authorized()`
 * verifica l'identita' autenticata con i permessi del chiamante. Una risposta calcolata qui
 * sarebbe un'opinione del browser, e il browser e' di chi lo usa.
 */
export async function statoAccesso(): Promise<StatoAccesso> {
  const esito = await calcolaStatoAccesso();

  // Se ne tiene una copia minuscola per il menu, che sta su ogni pagina e non
  // puo' permettersi di caricare il client Supabase solo per sapere quali voci
  // mostrare (issue #103). Vedi `statoRicordato.ts` per il perche' e per i
  // limiti di quella copia.
  await ricorda(esito);

  return esito;
}

async function calcolaStatoAccesso(): Promise<StatoAccesso> {
  if (!accessoConfigurato()) {
    return {
      stato: 'non_configurato',
      dettaglio:
        'EXPO_PUBLIC_SUPABASE_URL and/or EXPO_PUBLIC_SUPABASE_ANON_KEY is missing. ' +
        'Set them in Netlify under Site settings > Environment variables.',
    };
  }

  const s = await sessione();
  if (!s) return { stato: 'anonimo' };

  const sb = await client();
  const { data, error } = await sb.rpc('is_authorized');
  const email = s.user.email ?? null;

  if (error || data !== true) {
    return { stato: 'autenticato_non_autorizzato', email };
  }
  return {
    stato: 'autorizzato',
    email,
    nome: (s.user.user_metadata?.full_name as string | undefined) ?? email,
  };
}

export type EsitoIscrizione = { ok: boolean; motivo: string };

/**
 * Compatibilita' con il vecchio flusso a inviti: non serve per registrarsi.
 *
 * Tutta la validazione sta nella funzione SQL: scadenza, revoca, usi residui,
 * e il lock che impedisce a due iscrizioni simultanee di consumare lo stesso
 * codice a uso singolo. Qui non si controlla nulla — un controllo nel browser
 * si aggira aprendo la console.
 */
export async function iscriviti(codice: string): Promise<EsitoIscrizione> {
  const sb = await client();
  const { data, error } = await sb.rpc('redeem_invite', { p_code: codice });
  if (error) return { ok: false, motivo: error.message };

  const riga = Array.isArray(data) ? data[0] : data;
  return { ok: Boolean(riga?.ok), motivo: riga?.reason ?? 'Unknown result' };
}

/** Il token da mettere in `Authorization` per leggere le tabelle protette. */
export async function tokenCorrente(): Promise<string | null> {
  if (!accessoConfigurato()) return null;
  const s = await sessione();
  return s?.access_token ?? null;
}

export type CoachDraft = { revision: number; assignments: Record<string, [string, string]> };

export async function coachDraft(event: string, next?: CoachDraft): Promise<CoachDraft> {
  const sb = await client();
  const { data, error } = await sb.rpc('coach_draft', {
    p_event: event,
    ...(next && { p_revision: next.revision, p_assignments: next.assignments }),
  });
  if (error || !data) throw error || new Error('Missing draft');
  return data;
}

export async function watchCoachSession(reset: () => void) {
  const sb = await client();
  let previous = (await sb.auth.getSession()).data.session?.user.id;
  return sb.auth.onAuthStateChange((event, session) => {
    const current = session?.user.id;
    if (current !== previous || event === 'USER_UPDATED' || event === 'SIGNED_OUT') reset();
    previous = current;
  }).data.subscription;
}

export async function markHistory(match_no: string, role: number, selected: boolean) {
  const db = await client();
  const table = db.from('referee_history_marks');
  const { error } = await (selected
    ? table.insert({ match_no, role })
    : table.delete().match({ match_no, role }));
  if (error) throw error;
}

export async function privateComparison(left?: string, right?: string): Promise<unknown> {
  const sb = await client();
  const { data, error } = await sb.rpc('compare_referees', {
    p_left: left ?? null, p_right: right ?? null,
  });
  if (error) throw error;
  return data;
}
