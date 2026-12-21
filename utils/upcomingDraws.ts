import { GenderType, TournamentStatus, type TournamentCore, type TournamentType } from '../types/tournament-v2';
import { classifyDraw, type Classification } from './tournamentGeography';
import { decodeXmlEntities } from './visEmbeddedXml';

export type DrawId = { no: string; gender: string };
export type EntryTournament = TournamentCore & { entryDraws?: DrawId[] };

export const drawFields = [
  'No', 'NoEvent', 'Code', 'Name', 'Gender', 'CountryCode', 'StartDate', 'EndDateMainDraw', 'Type', 'OrganizerCode'
];

function sharedName(name: string) {
  return name.replace(/\s+\b(?:Men|Women)\b\s*-?\s*/gi, match => match.includes('-') ? ' - ' : ' ').trim();
}

function validDay(date: string) {
  return /^\d{4}-\d\d-\d\d$/.test(date) && Number.isFinite(Date.parse(date))
    && new Date(date).toISOString().startsWith(date);
}

// VIS often publishes draws before the corresponding Event. Never send a draw
// number to an event endpoint. Linked events always take precedence.
export function upcomingDraws(
  xml: string, today: string, classify: (type: string, name: string) => string,
  levels: Map<string, Classification>,
  entries?: Map<string, DrawId[]>
): TournamentCore[] {
  if (!/<BeachTournaments\b/.test(xml)) throw new Error('Invalid VIS draw list');
  const cards: EntryTournament[] = [];
  const byCode = new Map<string, number>();
  const byName = new Map<string, number>();
  const linked = new Set<string>();
  const seen = new Set<string>();
  const updated = new Date().toISOString();
  // Date filters are ignored by VIS. Skip historical rows before decoding.
  for (const [row] of xml.matchAll(/<BeachTournament\b[^>]*>/g)) {
    const event = /\bNoEvent="([1-9]\d*)"/.exec(row)?.[1];
    if (event && entries) {
      const no = /\bNo="([1-9]\d*)"/.exec(row)?.[1];
      const gender = /\bGender="([^"]+)"/.exec(row)?.[1] ?? '';
      if (no) entries.set(event, [...(entries.get(event) ?? []), { no, gender }]);
    }
    if (event && !levels.has(event)) {
      const field = (key: string) => new RegExp('\\b' + key + '="([^"]*)"').exec(row)?.[1] ?? '';
      levels.set(event, classifyDraw(field('Name'), field('Type'), field('OrganizerCode'), field('CountryCode')));
    }
    const startDate = /\bStartDate="([^"]+)"/.exec(row)?.[1] ?? '';
    const endDate = /\bEndDateMainDraw="([^"]+)"/.exec(row)?.[1] || startDate;
    if (endDate < today || endDate < startDate || !validDay(startDate) || !validDay(endDate)) continue;
    const attrs = Object.fromEntries(Array.from(row.matchAll(/(\w+)="([^"]*)"/g),
      m => [m[1]!, decodeXmlEntities(m[2]).trim()]));
    const { No, NoEvent, Name, Code, Gender, CountryCode = '' } = attrs;
    if (!No || !Name || seen.has(No)) continue;
    seen.add(No);
    const gender = Gender === '0' ? GenderType.M : Gender === '1' ? GenderType.W : GenderType.MIXED;
    const base = Code?.startsWith(gender) ? Code.slice(1) : Code;
    const codeKey = base ? startDate + ':' + base : '';
    const neutral = sharedName(Name);
    const nameKey = [startDate, CountryCode, neutral.toLowerCase()].join(':');
    if (NoEvent && NoEvent !== '0') {
      if (codeKey) linked.add(codeKey);
      linked.add(nameKey);
      continue;
    }
    // Some tours have a typo in one draw code. Only combine opposite genders.
    const index = (codeKey ? byCode.get(codeKey) : undefined) ?? byName.get(nameKey);
    const other = index === undefined ? undefined : cards[index];
    if (index !== undefined && other && other.gender !== gender && other.gender !== GenderType.MIXED && gender !== GenderType.MIXED) {
      const name = sharedName(other.name);
      cards[index] = { ...other, entryDraws: [...(other.entryDraws ?? []), { no: No, gender: Gender ?? '' }], name, title: name, gender: GenderType.MIXED,
        dates: { startDate, endDate: other.dates.endDate > endDate ? other.dates.endDate : endDate } };
      continue;
    }
    if (codeKey) byCode.set(codeKey, cards.length);
    byName.set(nameKey, cards.length);
    levels.set('draw-' + No, classifyDraw(Name, attrs.Type, attrs.OrganizerCode, CountryCode));
    cards.push({
      entryDraws: [{ no: No, gender: Gender ?? '' }], id: 'draw-' + No, visNo: '', version: 1, lastUpdated: updated,
      name: Name, title: Name, code: Code || No, countryCode: CountryCode, gender,
      tournamentType: classify('', Name) as TournamentType,
      dates: { startDate, endDate }, status: startDate > today ? TournamentStatus.UPCOMING : TournamentStatus.ACTIVE
    });
  }
  const hidden = new Set<number>();
  for (const key of linked) {
    const index = byCode.get(key) ?? byName.get(key);
    if (index !== undefined) hidden.add(index);
  }
  return cards.filter((_, i) => !hidden.has(i));
}
