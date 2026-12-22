import type { BeachMatchCore } from '../types/match-v2';
import type { DirectoryReferee } from '../services/RefereeDirectoryService';
import { AuxiliaryFunction, OfficialRole, type EventOfficialsRoster } from '../types/referee-v2';
import { OfficialsService } from '../services/OfficialsService';

export type Game = BeachMatchCore & {
  Personnel?: string;
  scheduled?: { dateTournament?: string };
  NoEvent?: string;
  NoReferee1?: string;
  NoReferee2?: string;
  NoRefereeChallenge?: string;
  Referee1Name?: string;
  Referee2Name?: string;
  RefereeChallengeName?: string;
  Referee1FederationCode?: string;
  Referee2FederationCode?: string;
  RefereeChallengeFederationCode?: string;
};
export type Person = {
  key: string;
  name: string;
  country: string;
  profile?: string;
  games: { game: Game; role: string }[];
};
export const normalize = (name: string) =>
  name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
const alias = (name: string) =>
  normalize(name)
    .split(/[\s,.]+/)
    .filter(Boolean)
    .sort()
    .join(' ');
const ordered = (rows: Map<string, Person>) =>
  Array.from(rows.values()).sort((a, b) => b.games.length - a.games.length || a.name.localeCompare(b.name));
const valid = (id?: string) => (id && id !== '0' ? String(id) : '');

export function buildOfficials(
  matches: readonly Game[],
  refs: readonly DirectoryReferee[],
  roster?: EventOfficialsRoster,
) {
  const referees = new Map<string, Person>();
  const judges = new Map<string, Person>();
  const scorers = new Map<string, Person>();
  const aliases = new Map<string, Person | null>();
  const eventIds = new Map<string, Person>();
  for (const ref of refs) {
    const name = [ref.lastName, ref.firstName].join(' ').trim();
    if (!name) continue;
    const id = valid(ref.RefereeId) === ref.eventRefereeNo ? '' : valid(ref.RefereeId);
    const key = id || 'event-' + (ref.eventRefereeNo || referees.size);
    if (referees.has(key)) continue;
    const row: Person = { key, name, country: ref.federationCode, profile: id, games: [] };
    referees.set(key, row);
    if (ref.eventRefereeNo) eventIds.set(ref.eventRefereeNo, row);
    for (const country of new Set(['', row.country])) {
      const token = alias(name) + country;
      aliases.set(token, aliases.has(token) ? null : row);
    }
  }
  const games = [...new Map(matches.map((m) => [m.visNo, m])).values()];
  const personnel = roster && OfficialsService.resolveSchedule(roster, games);
  games.forEach((game, i) => {
    for (const slot of ['1', '2', 'Challenge'] as const) {
      const id = valid(game[`NoReferee${slot}`]);
      const name = game[`Referee${slot}Name`]?.trim() || '';
      const country = game[`Referee${slot}FederationCode`] || '';
      if (!id && !name) continue;
      const key = id || 'name-' + alias(name) + country;
      let row = referees.get(key) || eventIds.get(id);
      const candidate = aliases.get(alias(name) + country);
      if (!row && candidate && (!id || !candidate.profile)) row = candidate;
      if (!row) {
        row = { key, name: name || '#' + id, country, profile: id, games: [] };
        referees.set(key, row);
      }
      row.games.push({ game, role: slot === 'Challenge' ? 'CR' : 'R' + slot });
    }
    for (const a of personnel?.[i]?.assignments || []) {
      if (!valid(a.officialNo)) continue;
      const role =
        a.role === OfficialRole.SCORER ? 'S' : a.role === OfficialRole.ASSISTANT_SCORER ? 'AS' : 'LJ';
      const group = role === 'LJ' ? judges : scorers;
      const row: Person = group.get(a.officialNo) || {
        key: a.officialNo,
        name: a.displayName || '#' + a.officialNo,
        country: a.nationalityCode,
        games: [],
      };
      if (row.games.at(-1)?.game !== game) row.games.push({ game, role });
      group.set(row.key, row);
    }
  });
  for (const a of roster?.auxiliaryOfficials || []) {
    const group =
      a.function === AuxiliaryFunction.LINE_JUDGE
        ? judges
        : a.function === AuxiliaryFunction.SCORER
          ? scorers
          : null;
    if (group && !group.has(a.no))
      group.set(a.no, {
        key: a.no,
        name: [a.firstName, a.lastName].join(' ').trim() || '#' + a.no,
        country: a.nationalityCode,
        games: [],
      });
  }
  return { referees: ordered(referees), judges: ordered(judges), scorers: ordered(scorers) };
}
