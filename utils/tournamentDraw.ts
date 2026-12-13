import { BeachMatchCore, MatchStatus } from '../types/match-v2';

export function slotLabel(value = ''): string {
  const xml = value.replace(/&lt;/g, '<').replace(/&quot;/g, '"');
  const source = xml.match(/^<(Winner|Loser)\s+NoMatch="(\d+)"/);
  if (source) return `${source[1]} of #${source[2]}`;
  if (/^<Bye\b/.test(xml)) return 'Bye';
  if (/^<Draw\b/.test(xml)) return 'Draw pending';
  const seed = xml.match(/^<Seed\s+Position="(\d+)"/);
  return seed ? `Seed ${seed[1]}` : '';
}

export function closed(match: BeachMatchCore) {
  return match.status === MatchStatus.FINISHED || match.status === MatchStatus.CANCELLED;
}

function groupBy(matches: BeachMatchCore[], key: (match: BeachMatchCore) => string) {
  const groups = new Map<string, BeachMatchCore[]>();
  for (const match of matches) {
    const id = key(match);
    if (!groups.has(id)) groups.set(id, []);
    groups.get(id)!.push(match);
  }
  return Array.from(groups, ([label, games]) => ({ label, games }));
}

function round(match: BeachMatchCore) {
  return match.roundName || match.round || 'Unspecified round';
}

function stage(match: BeachMatchCore) {
  if (match.roundPhase === '3' || /qualif/i.test(round(match))) return 'Qualification';
  if (/^pool/i.test(round(match))) return 'Pools';
  return 'Draw';
}

export function tournamentDraw(matches: BeachMatchCore[]) {
  // Local game numbers restart at the main draw and are shared by both genders.
  return groupBy(matches, m => m.tournamentId).map(({ label: id, games }) => {
    games.sort((a, b) => Number(a.noInTournament) - Number(b.noInTournament));
    const gender = games[0]!.tournamentGender;
    const label = gender === '0' ? 'Men' : gender === '1' ? 'Women' : games[0]!.tournamentGenderText || 'Tournament';
    const stages = groupBy(games, stage).map(({ label, games }) => ({
      label, games, rounds: groupBy(games, round),
    }));
    const order = ['Qualification', 'Pools', 'Draw'];
    stages.sort((a, b) => order.indexOf(a.label) - order.indexOf(b.label));
    return { id, label, games, stages };
  });
}

export function shortRound(label: string) {
  return label.replace(/^Round (?:of )?(\d+)$/i, 'R$1')
    .replace(/^Quarter[ -]?finals?$/i, 'QF')
    .replace(/^Semi[ -]?finals?$/i, 'SF')
    .replace(/^Final 1st Place$/i, 'Gold')
    .replace(/^Final 3rd Place$/i, 'Bronze')
    .replace(/^Pool (\w+)$/i, '$1');
}
