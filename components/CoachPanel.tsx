import React, { useEffect, useState } from 'react';
import type { BeachMatchCore } from '../types/match-v2';
import type { EventReferee } from '../types/referee-v2';
import { OfficialsService } from '../services/OfficialsService';
import {
  coachDraft,
  CoachDraft,
  tokenCorrente,
  watchCoachSession,
  accessoConfigurato,
} from '../services/auth/AccessService';

type Props = { event: string; matches: BeachMatchCore[] };
type Pair = [string, string];
const button: React.CSSProperties = {
  border: 0,
  borderRadius: 8,
  padding: '11px 16px',
  background: '#075779',
  color: 'white',
  fontWeight: 700,
  cursor: 'pointer',
};
function local(m: BeachMatchCore) {
  const time = (
    m as BeachMatchCore & { scheduled?: { dateTimeTournament: string } }
  ).scheduled?.dateTimeTournament;
  return time && !time.startsWith('1970') ? time.slice(0, 16) : '';
}

export default function CoachPanel(props: Props) {
  const [generation, reset] = useState(0);
  const [initial, setInitial] = useState<CoachDraft | null>(null);
  useEffect(() => {
    if (!accessoConfigurato()) return;
    let live = true;
    const sub = watchCoachSession(() => {
      if (live) {
        setInitial(null);
        reset((n) => n + 1);
      }
    }).catch(() => null);
    return () => {
      live = false;
      void sub.then((s) => s?.unsubscribe());
    };
  }, []);
  useEffect(() => {
    let live = true;
    tokenCorrente()
      .then(async (token) => {
        if (!token || !live) return;
        const data = await coachDraft(props.event);
        if (live) setInitial(data);
      })
      .catch(() => {
        if (live) setInitial(null);
      });
    return () => {
      live = false;
    };
  }, [props.event, generation]);
  return initial ? (
    <Editor {...props} initial={initial} close={() => setInitial(null)} />
  ) : null;
}

function Editor({
  event,
  matches,
  initial,
  close,
}: Props & { initial: CoachDraft; close: () => void }) {
  const [open, toggle] = useState(false);
  const [refs, setRefs] = useState<readonly EventReferee[]>([]);
  const [draft, set] = useState(initial);
  const [day, pick] = useState('');
  const [busy, wait] = useState(false);
  const [message, say] = useState('');
  const [dirty, mark] = useState(false);
  const games = matches
    .filter((m) => /^\d+$/.test(m.visNo))
    .slice()
    .sort(
      (a, b) =>
        local(a).localeCompare(local(b)) ||
        String(a.court.courtNumber).localeCompare(String(b.court.courtNumber)),
    );
  const dates = Array.from(
    new Set(games.map((m) => local(m).slice(0, 10) || 'Da definire')),
  );
  const selected = dates.includes(day) ? day : dates[0];
  const list = games.filter(
    (m) => (local(m).slice(0, 10) || 'Da definire') === selected,
  );
  const pair = (m: BeachMatchCore): Pair =>
    draft.assignments[m.visNo] ?? ['', ''];
  const busyElsewhere = (m: BeachMatchCore, id: string) =>
    !!local(m) &&
    games.some(
      (other) =>
        other.visNo !== m.visNo &&
        local(other) === local(m) &&
        pair(other).includes(id),
    );
  const conflict = (m: BeachMatchCore) =>
    pair(m).some(
      (id) =>
        id && (!refs.some((r) => r.RefereeId === id) || busyElsewhere(m, id)),
    );
  const blocked = games.some(conflict);
  async function load() {
    wait(true);
    say('');
    try {
      const result = await OfficialsService.getTournamentReferees(event);
      const roster = result.referees.filter((r) =>
        /^[1-9]\d*$/.test(r.RefereeId),
      );
      if (!roster.length) throw Error();
      setRefs(roster);
      toggle(true);
    } catch {
      say('Elenco arbitri VIS non disponibile. Riprova.');
    } finally {
      wait(false);
    }
  }
  async function save() {
    wait(true);
    try {
      set(await coachDraft(event, draft));
      mark(false);
      say('Bozza salvata');
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === '42501') {
        close();
        return;
      }
      say(
        code === '40001'
          ? 'Esiste una versione più recente. Ricarica la pagina prima di modificare.'
          : 'Salvataggio non riuscito. Riprova.',
      );
    } finally {
      wait(false);
    }
  }
  function change(m: BeachMatchCore, i: number, id: string) {
    const next: Pair = [...pair(m)];
    next[i] = id;
    set({ ...draft, assignments: { ...draft.assignments, [m.visNo]: next } });
    mark(true);
    say('');
  }
  return (
    <section
      style={{
        background: '#f2f7fb',
        color: '#122f48',
        padding: 14,
        borderRadius: 12,
        marginBottom: 16,
        fontFamily: 'system-ui',
      }}
    >
      <button
        style={button}
        disabled={busy}
        onClick={() => (open ? toggle(false) : void load())}
      >
        {open ? 'Chiudi designazioni' : 'Designazioni'} · Riservato
      </button>
      <span role="status">
        {' '}
        {busy ? 'Attendi…' : message || (dirty ? 'Modifiche non salvate' : '')}
      </span>
      {open && (
        <>
          <p>Bozza privata · Orari del torneo · Nessun invio al VIS</p>
          <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
            {dates.map((d) => (
              <button
                key={d}
                onClick={() => pick(d)}
                style={{
                  ...button,
                  background: d === selected ? '#007667' : '#456077',
                }}
              >
                {d.split('-').reverse().join('/')}
              </button>
            ))}
          </div>
          <p>
            {list.filter((m) => pair(m).every(Boolean)).length} / {list.length}{' '}
            gare complete · {refs.length} arbitri
          </p>
          {!games.length && <p>Nessuna gara disponibile dal VIS.</p>}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns:
                'repeat(auto-fit,minmax(min(100%,300px),1fr))',
              gap: 10,
            }}
          >
            {list.map((m) => {
              const teams = [m.team1, m.team2];
              const fed = teams.map((t) => t?.countryCode);
              const existing = m.refereeAssignments
                ?.filter((r) => ['ref1', 'ref2'].includes(r.refereeId))
                .map(
                  (r) =>
                    (r.refereeId === 'ref1' ? 'R1 ' : 'R2 ') + r.refereeName,
                );
              return (
                <article
                  key={m.visNo}
                  style={{
                    background: 'white',
                    borderRadius: 10,
                    padding: 13,
                    border: '1px solid #d2dfe7',
                  }}
                >
                  <strong>
                    {local(m).slice(11) || '–'} · Campo {m.court.courtNumber} ·{' '}
                    {m.tournamentGenderText || m.tournamentGender} #
                    {m.noInTournament || m.matchCode}
                  </strong>
                  <p>
                    {teams
                      .map((t) =>
                        [t?.countryCode, t?.teamName || 'TBD']
                          .filter(Boolean)
                          .join(' '),
                      )
                      .join(' / ')}
                  </p>
                  {!!existing?.length && <p>VIS · {existing.join(' · ')}</p>}
                  {pair(m).map((id, i) => (
                    <label
                      key={i}
                      style={{
                        display: 'flex',
                        gap: 8,
                        alignItems: 'center',
                        margin: '8px 0',
                      }}
                    >
                      R{i + 1}
                      <select
                        style={{
                          flex: 1,
                          minWidth: 0,
                          padding: 8,
                          fontSize: 16,
                          borderRadius: 6,
                          border: '1px solid #aabccc',
                          background: '#fff',
                          color: '#123',
                        }}
                        disabled={busy}
                        value={id}
                        onChange={(e) => change(m, i, e.target.value)}
                      >
                        <option value="">Da designare</option>
                        {id && !refs.some((r) => r.RefereeId === id) && (
                          <option value={id}>Fuori elenco · {id}</option>
                        )}
                        {refs.map((r) => {
                          const used =
                            pair(m)[1 - i] === r.RefereeId ||
                            busyElsewhere(m, r.RefereeId);
                          return (
                            <option
                              key={r.RefereeId}
                              disabled={used}
                              value={r.RefereeId}
                            >
                              {r.lastName} {r.firstName} · {r.federationCode}
                              {used ? ' · occupato' : ''}
                            </option>
                          );
                        })}
                      </select>
                    </label>
                  ))}
                  {conflict(m) && (
                    <p role="alert">
                      Controlla sovrapposizione o arbitro fuori elenco.
                    </p>
                  )}
                  {(!local(m) || !fed.every(Boolean)) && (
                    <p>Orario o federazioni da verificare.</p>
                  )}
                  {refs.some(
                    (r) =>
                      pair(m).includes(r.RefereeId) &&
                      fed.includes(r.federationCode),
                  ) && (
                    <p style={{ color: '#934600' }}>
                      Attenzione · Arbitro e squadra della stessa federazione.
                    </p>
                  )}
                </article>
              );
            })}
          </div>
          <div
            style={{
              position: 'sticky',
              bottom: 75,
              padding: '10px 0',
              background: '#f2f7fb',
            }}
          >
            <button
              disabled={blocked || busy || !dirty}
              style={{
                ...button,
                opacity: blocked || busy || !dirty ? 0.55 : 1,
              }}
              onClick={save}
            >
              Salva bozza
            </button>{' '}
            {blocked
              ? 'Risolvi i conflitti prima di salvare.'
              : message || (dirty ? 'Modifiche non salvate' : '')}
          </div>
        </>
      )}
    </section>
  );
}
