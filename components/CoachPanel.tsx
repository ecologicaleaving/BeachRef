import { assignmentDate } from '../utils/assignmentDate';
import { coachStyles } from './coachStyles';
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

type Props = { tournament?: string; event: string; matches: BeachMatchCore[] };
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
  tournament,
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
        String(a.court?.courtNumber).localeCompare(
          String(b.court?.courtNumber),
          'en',
          { numeric: true },
        ),
    );
  const dates = Array.from(
    new Set(games.map((m) => local(m).slice(0, 10) || 'TBD')),
  );
  const selected = dates.includes(day)
    ? day
    : (dates.find((d) => d !== 'TBD') ?? dates[0]);
  const list = games.filter(
    (m) => (local(m).slice(0, 10) || 'TBD') === selected,
  );
  const pair = (m: BeachMatchCore): Pair =>
    draft.assignments[m.visNo] ?? ['', ''];
  // Index all courts by local start time once per edit.
  const occupied = new Map<string, Set<string>>();
  for (const game of games) {
    if (!local(game)) continue;
    for (const id of pair(game)) {
      if (!id) continue;
      const key = local(game) + '/' + id;
      const slots = occupied.get(key) ?? new Set<string>();
      slots.add(game.visNo);
      occupied.set(key, slots);
    }
  }
  function busyElsewhere(game: BeachMatchCore, id: string) {
    const slots = occupied.get(local(game) + '/' + id);
    return !!slots && (slots.size > 1 || !slots.has(game.visNo));
  }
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
      say('Could not load the referee list from VIS. Please try again.');
    } finally {
      wait(false);
    }
  }
  async function save() {
    wait(true);
    try {
      lastSaved.current = await coachDraft(event, draft);
      set(lastSaved.current);
      mark(false);
      say('Draft saved');
    } catch (e) {
      const code = (e as { code?: string }).code;
      if (code === '42501') {
        close();
        return;
      }
      say(
        code === '40001'
          ? 'A newer draft is available. Reload the page before editing.'
          : 'Could not save the draft. Please try again.',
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
  const dialog = React.useRef<HTMLDialogElement>(null);
  const [roster, showRoster] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState('');
  useEffect(() => {
    const modal = dialog.current;
    if (!open || !modal) return;
    modal.showModal();
    return () => modal.close();
  }, [open]);
  useEffect(() => {
    if (!dirty || typeof window === 'undefined') return;
    const warn = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
  function dismiss() {
    if (
      !busy &&
      (!dirty ||
        window.confirm('Close without saving? You will lose your changes.'))
    ) {
      if (dirty) {
        set(lastSaved.current);
        mark(false);
      }
      say('');
      setExportError('');
      toggle(false);
    }
  }
  const lastSaved = React.useRef(initial);
  const court = (m: BeachMatchCore) => String(m.court?.courtNumber || '–');
  const time = (m: BeachMatchCore) => local(m).slice(11) || '–';
  const gender = (m: BeachMatchCore) => {
    const g = String(m.tournamentGenderText || m.tournamentGender || '');
    if (['1', 'F', 'W', 'WOMEN'].includes(g.toUpperCase())) return 'W';
    return ['0', 'M', 'MEN'].includes(g.toUpperCase()) ? 'M' : g;
  };
  const courts = Array.from(new Set(list.map(court))).sort((a, b) =>
    a.localeCompare(b, 'en', { numeric: true }),
  );
  const times = Array.from(new Set(list.map(time)));
  const name = (r: EventReferee) =>
    [r.lastName, r.firstName].filter(Boolean).join(' ') || r.RefereeId;
  const people = refs
    .map((r) => ({
      id: r.RefereeId,
      federation: r.federationCode,
      name:
        name(r) +
        (refs.filter((other) => name(other) === name(r)).length > 1
          ? ' · ' + r.RefereeId
          : ''),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
  const complete = list.filter((m) => pair(m).every(Boolean)).length;
  const issue = (m: BeachMatchCore) => {
    const codes = [m.team1?.countryCode, m.team2?.countryCode];
    const warnings = [];
    if (conflict(m))
      warnings.push('Double booking or referee missing from the roster');
    if (!local(m) || !codes.every(Boolean))
      warnings.push('Check the start time or federation');
    if (
      people.some(
        (r) =>
          r.federation &&
          pair(m).includes(r.id) &&
          codes.includes(r.federation),
      )
    )
      warnings.push('Referee and team share a federation');
    return warnings.join(' · ');
  };
  const teams = (m: BeachMatchCore) =>
    [m.team1, m.team2].map(
      (t) => [t?.countryCode, t?.teamName].filter(Boolean).join(' ') || 'TBD',
    );
  const number = (m: BeachMatchCore) =>
    String(m.noInTournament || m.matchCode || m.visNo);
  async function excel() {
    if (!selected || !list.length) return;
    setExporting(true);
    setExportError('');
    try {
      const { downloadDay } = await import('../utils/coachWorkbook');
      await downloadDay({
        event,
        date: selected,
        tournament: tournament || 'Tournament ' + event,
        referees: people,
        games: list.map((m) => ({
          time: time(m),
          court: court(m),
          gender: gender(m),
          number: number(m),
          teams: teams(m),
          pair: pair(m),
          warning: issue(m),
        })),
      });
    } catch {
      setExportError('Could not export the workbook. Please try again.');
    } finally {
      setExporting(false);
    }
  }
  function card(m: BeachMatchCore) {
    const vis = m.refereeAssignments
      ?.filter((r) => ['ref1', 'ref2'].includes(r.refereeId))
      .map((r) => (r.refereeId === 'ref1' ? 'R1 ' : 'R2 ') + r.refereeName)
      .join(' · ');
    const names = teams(m).join('  /  ');
    const warning = issue(m);
    return (
      <article key={m.visNo}>
        <div className="game">
          <span className="mobile">Court {court(m)} · </span>
          {gender(m) && (
            <b className={gender(m) === 'W' ? 'w' : ''}>{gender(m)}</b>
          )}
          <strong>
            {m.team1?.countryCode || '—'} – {m.team2?.countryCode || '—'}
          </strong>
          <span className="end">#{number(m)}</span>
        </div>
        <small className="teams" title={names}>
          {[m.team1?.teamName, m.team2?.teamName].filter(Boolean).join(' • ')}
        </small>
        {pair(m).map((id, i) => (
          <label key={i}>
            R{i + 1}
            <select
              className={id ? '' : 'blank'}
              aria-label={
                time(m) +
                ' court ' +
                court(m) +
                ' match ' +
                number(m) +
                ' R' +
                (i + 1)
              }
              disabled={busy}
              value={id}
              onChange={(e) => change(m, i, e.target.value)}
            >
              <option value="">Unassigned</option>
              {id && !people.some((r) => r.id === id) && (
                <option value={id}>Not on roster · {id}</option>
              )}
              {people.map((r) => {
                const used = pair(m)[1 - i] === r.id || busyElsewhere(m, r.id);
                return (
                  <option key={r.id} value={r.id} disabled={used}>
                    {r.name} · {r.federation}
                    {used ? ' · unavailable' : ''}
                  </option>
                );
              })}
            </select>
          </label>
        ))}
        {warning && (
          <small className={conflict(m) ? 'bad' : 'warning'}>{warning}</small>
        )}
        {vis && (
          <details>
            <summary style={{ cursor: 'pointer', fontSize: 13, marginTop: 5 }}>
              VIS referee assignments
            </summary>
            <small>{vis}</small>
          </details>
        )}
      </article>
    );
  }
  return (
    <section
      lang="en"
      translate="no"
      className="notranslate"
      style={{ marginBottom: 12 }}
    >
      <button style={button} disabled={busy} onClick={load}>
        Referee assignments · Restricted
      </button>
      {!open && <span role="status"> {busy ? 'Loading…' : message}</span>}
      {open && (
        <dialog
          className="br-coach notranslate"
          lang="en"
          translate="no"
          ref={dialog}
          aria-label="Referee assignments"
          onCancel={(e) => {
            e.preventDefault();
            dismiss();
          }}
        >
          <style>{coachStyles}</style>
          <div className="bar top">
            <div>
              <h2>
                Referee assignments <span className="locale">EN</span>
              </h2>
              <small>
                {tournament || 'Tournament ' + event} · Private draft · VIS
                read-only
              </small>
            </div>
            <button className="end" onClick={dismiss} disabled={busy}>
              Close
            </button>
          </div>
          <div className="bar">
            <div className="days">
              {dates.map((d) => (
                <button
                  key={d}
                  aria-pressed={selected === d}
                  onClick={() => {
                    pick(d);
                    setExportError('');
                  }}
                >
                  {assignmentDate(d)}
                  {games.some(
                    (m) =>
                      (local(m).slice(0, 10) || 'TBD') === d && conflict(m),
                  )
                    ? ' ⚠'
                    : ''}
                </button>
              ))}
            </div>
            <strong>
              {complete}/{list.length} matches fully assigned
            </strong>
            <button
              className="end"
              aria-pressed={roster}
              onClick={() => showRoster(!roster)}
            >
              {roster ? 'Hide workload' : 'R1/R2 workload'}
            </button>
          </div>
          <div className={roster ? 'body with-roster' : 'body'}>
            <div className="scroll" key={selected}>
              {!list.length ? (
                <p>No matches available.</p>
              ) : (
                <div
                  className="matrix"
                  style={{
                    gridTemplateColumns:
                      '65px repeat(' + courts.length + ',minmax(222px,1fr))',
                  }}
                >
                  <div className="heading">Time</div>
                  {courts.map((c) => (
                    <div className="heading" key={c}>
                      Court {c}
                    </div>
                  ))}
                  {times.map((t) => (
                    <React.Fragment key={t}>
                      <div className="hour">{t}</div>
                      {courts.map((c) => (
                        <div key={c} className="slot">
                          {list
                            .filter((m) => time(m) === t && court(m) === c)
                            .map(card)}
                        </div>
                      ))}
                    </React.Fragment>
                  ))}
                </div>
              )}
            </div>
            {roster && (
              <aside>
                <table>
                  <thead>
                    <tr>
                      <th>Referee</th>
                      <th>R1</th>
                      <th>R2</th>
                      <th>Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {people.map((r) => {
                      const [a = 0, b = 0] = [0, 1].map(
                        (i) => list.filter((m) => pair(m)[i] === r.id).length,
                      );
                      return (
                        <tr key={r.id}>
                          <td>
                            {r.name}
                            <small>{r.federation}</small>
                          </td>
                          <td>{a}</td>
                          <td>{b}</td>
                          <td>
                            <strong>{a + b}</strong>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </aside>
            )}
          </div>
          <div className="bar foot">
            <small role="status">
              {exportError ||
                (blocked
                  ? 'Review days marked with ⚠'
                  : busy
                    ? 'Saving…'
                    : message ||
                      (dirty ? 'Unsaved changes' : 'Tournament local time'))}
            </small>
            <button
              className="end"
              disabled={!list.length || exporting}
              onClick={excel}
              title="Download the selected day, including unsaved changes"
            >
              {exporting ? 'Preparing…' : 'Export to Excel'}
            </button>
            <button
              className="save"
              disabled={!dirty || blocked || busy}
              onClick={save}
            >
              Save draft
            </button>
          </div>
        </dialog>
      )}
    </section>
  );
}
