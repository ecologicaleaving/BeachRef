import { MatchStatus, type BeachMatchCore as Game, type MatchTeam } from '../types/match-v2';
import type { BeachLive } from '../types/beach-live';
import { closed, shortRound, slotLabel } from './tournamentDraw';

export const gameNo = (game: Game) => game.noInTournament || game.matchCode;
export const teamName = (team: MatchTeam) => team.teamName?.trim() === 'TBD' ? '' : team.teamName?.trim() || '';

export function withLiveScore(game: Game, live?: BeachLive | null): Game {
  if (closed(game) || !live || String(live.match?.no) !== game.visNo) return game;
  const status = Number(live.match.rawStatus ?? live.match.status);
  const finished = status >= 9 || live.match.status === 'Finished';
  if (!finished && !(status >= 3 && status <= 8) && live.match.status !== 'InProgress') return game;
  const sets = live.sets.filter(set => set.status !== 'NotStarted');
  const completed = sets.filter(set => set.status === 'Finished');
  const a = completed.filter(set => set.pointsTeamA > set.pointsTeamB).length;
  const b = completed.filter(set => set.pointsTeamB > set.pointsTeamA).length;
  if (!sets.length || (finished && Math.max(a, b) < 2)) return game;
  return {
    ...game, status: finished ? MatchStatus.FINISHED : MatchStatus.RUNNING,
    result: {
      team1Sets: a, team2Sets: b,
      setScores: sets.flatMap(set => [set.pointsTeamA, set.pointsTeamB]),
      ...(finished ? { winner: a > b ? 1 as const : 2 as const } : {}),
    },
  };
}

function source(value?: string) {
  const match = /^(Winner|Loser) of #(\d+)$/.exec(slotLabel(value));
  return match ? { number: match[2]!, loser: match[1] === 'Loser' } : null;
}

function standing(team: MatchTeam) {
  return { name: teamName(team), country: team.countryCode || '', won: 0, lost: 0,
    setsFor: 0, setsAgainst: 0, pointsFor: 0, pointsAgainst: 0, complete: true, place: 0 };
}
type Row = ReturnType<typeof standing>;

function record(row: Row, game: Game, side: 1 | 2) {
  const result = game.result!;
  const { team1Sets: a, team2Sets: b, setScores } = result;
  if (side === result.winner) row.won++;
  else row.lost++;
  row.setsFor += side === 1 ? a : b;
  row.setsAgainst += side === 1 ? b : a;
  if (setScores.length < 2 * (a + b)) row.complete = false;
  for (let i = 0; i + 1 < setScores.length; i += 2) {
    row.pointsFor += setScores[i + side - 1]!;
    row.pointsAgainst += setScores[i + 2 - side]!;
  }
}

export function poolTable(games: Game[]) {
  const rows = new Map<string, Row>();
  function entry(team: MatchTeam) {
    const name = teamName(team);
    if (!name || /^bye$/i.test(name)) return;
    const key = (team.countryCode || '') + ':' + name;
    if (!rows.has(key)) rows.set(key, standing(team));
    return rows.get(key)!;
  }
  // In a modified pool the runner-up lost the winners' match. Set ratios
  // cannot distinguish that team from the winner of the elimination match.
  const modified = games.length === 4 && [true, false].every(loser => games.some(g =>
    source(g.teamAType)?.loser === loser && source(g.teamBType)?.loser === loser));
  for (const game of games) {
    const a = entry(game.team1);
    const b = entry(game.team2);
    if (!a || !b || game.status !== MatchStatus.FINISHED || !game.result?.winner) continue;
    record(a, game, 1);
    record(b, game, 2);
    const slot = source(game.teamAType);
    if (modified && slot && source(game.teamBType)?.loser === slot.loser) {
      const first = slot.loser ? 3 : 1;
      a.place = game.result.winner === 1 ? first : first + 1;
      b.place = game.result.winner === 2 ? first : first + 1;
    }
  }
  const table = Array.from(rows.values());
  const settled = modified && table.length === 4 && table.every(row => row.place);
  const pointsKnown = table.every(row => row.complete);
  const ratio = (a: number, b: number) => b ? a / b : a ? Infinity : 0;
  function compare(a: Row, b: Row) {
    if (settled) return a.place - b.place;
    return b.won - a.won || a.lost - b.lost ||
      ratio(b.setsFor, b.setsAgainst) - ratio(a.setsFor, a.setsAgainst) ||
      (pointsKnown ? ratio(b.pointsFor, b.pointsAgainst) - ratio(a.pointsFor, a.pointsAgainst) : 0) || 0;
  }
  table.sort(compare);
  table.forEach((row, i) => {
    const previous = table[i - 1];
    row.place = previous && !compare(previous, row) ? previous.place : i + 1;
  });
  return { table, settled };
}

export type Round = { label: string; games: Game[] };
type Node = { game: Game; column: number; row: number };
type Link = { from: Node; to: Node; side: number; loser: boolean };

// Reorder each column by its destination, then center each parent over
// its own feeders. Only VIS-specified edges are drawn, never guessed pairings.
export function bracket(rounds: Round[]) {
  const columns: Round[] = [];
  for (const round of rounds) {
    const medal = ['Gold', 'Bronze'].includes(shortRound(round.label));
    const last = columns[columns.length - 1];
    if (medal && last?.label === 'Medal matches') last.games.push(...round.games);
    else columns.push({ label: medal ? 'Medal matches' : round.label, games: [...round.games] });
  }
  const nodes = columns.map((col, column) => col.games.map((game, row) => ({ game, column, row })));
  const links: Link[] = [];
  for (let i = nodes.length - 1; i >= 0; i--) {
    const current = nodes[i]!;
    if (columns[i]!.label === 'Medal matches') {
      current.sort((a, b) => Number(isBronze(a.game)) - Number(isBronze(b.game)));
    }
    const previous = nodes[i - 1];
    if (!previous) continue;
    const ordered = new Set<Node>();
    for (const to of current) {
      [to.game.teamAType, to.game.teamBType].forEach((value, side) => {
        const ref = source(value);
        const from = ref && previous.find(n => gameNo(n.game) === ref.number);
        if (from && ref) {
          ordered.add(from);
          links.push({ from, to, side, loser: ref.loser });
        }
      });
    }
    previous.forEach(n => ordered.add(n));
    nodes[i - 1] = [...ordered];
  }
  const height = Math.max(1, ...nodes.map(col => col.length));
  nodes.forEach(col => {
    col.forEach((node, i) => {
      const inputs = links.filter(l => l.to === node && !l.loser);
      const center = inputs.length ? inputs.reduce((sum, l) => sum + l.from.row, 0) / inputs.length
        : (i + 0.5) * height / col.length - 0.5;
      const lower = i ? col[i - 1]!.row + 1 : 0;
      node.row = Math.max(lower, Math.min(center, height - col.length + i));
    });
  });
  return { columns, nodes: nodes.flat(), links, height };
}

export function isBronze(game: Game) {
  return shortRound(game.roundName || game.round) === 'Bronze';
}
