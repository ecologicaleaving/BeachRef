import { XMLParser } from 'fast-xml-parser';
import { DEFAULT_RETRY_CONFIG, isSuccessResponse } from '../types/api-v2';
import { getVisApiBaseUrl } from '../utils/visApiConfig';

type Row = Record<string, string>;
const positive = (value?: string) => Number(value) > 0 ? Number(value) : null;
const yes = (value?: string) => value === '1' || value === 'true';

function sum(a?: string, b?: string) {
  if (!a || !b) return null;
  return positive(String(Number(a) + Number(b)));
}

function entry(r: Row) {
  return {
    id: r.No!, name: r.Name!.trim(),
    countries: [...new Set([r.Player1FederationCode, r.Player2FederationCode].filter((c): c is string => !!c))],
    main: yes(r.IsInMainDraw), qualification: yes(r.IsInQualification),
    rank: positive(r.PositionInEntry), points: sum(r.EntryPoints1, r.EntryPoints2),
    mainSeed: positive(r.PositionInMainDraw), qualificationSeed: positive(r.PositionInQualification),
    qualificationPoints: sum(r.QualificationPoints1, r.QualificationPoints2),
  };
}
export type Entry = ReturnType<typeof entry>;

function namedTeam(row: Row) {
  const name = row.Name?.trim();
  return name && !/^(?:[?\s/]+|TBD(?:\s*\/\s*TBD)?)$/i.test(name);
}

export function parseEntries(xml: string, no: string) {
  const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '' });
  const root = parser.parse(xml)?.BeachTeams;
  if (!root) throw new Error('VIS entry list unavailable');
  const rows: Row[] = [root.BeachTeam].flat().filter(Boolean);
  return rows.filter(r => r.No && r.NoTournament === no && r.Status === '0' && namedTeam(r))
    .map(entry).sort((a, b) => (a.rank ?? Infinity) - (b.rank ?? Infinity) || a.name.localeCompare(b.name));
}

// Sort filtered copies so a qualifier can have two different seeds.
export function entryGroups(entries: Entry[]) {
  const seeded = (phase: 'main' | 'qualification', field: 'mainSeed' | 'qualificationSeed') =>
    entries.filter(team => team[phase]).sort((a, b) =>
      (a[field] ?? Number.MAX_SAFE_INTEGER) - (b[field] ?? Number.MAX_SAFE_INTEGER));
  return [
    seeded('main', 'mainSeed'),
    seeded('qualification', 'qualificationSeed'),
    entries.filter(t => !t.main && !t.qualification),
  ];
}

export async function loadEntries(no: string) {
  const { VisApiClient } = await import('./api/VisApiClient');
  const client = new VisApiClient({
    baseUrl: getVisApiBaseUrl(), timeoutMs: 10000, maxRetries: 0, retryDelayMs: 0,
    exponentialBackoff: false, enableLogging: false,
  }, { ...DEFAULT_RETRY_CONFIG, maxAttempts: 1 });
  const response = await client.getBeachTeamList(no);
  if (!isSuccessResponse(response)) throw new Error('VIS entry list unavailable');
  return parseEntries(response.xmlData, no);
}
