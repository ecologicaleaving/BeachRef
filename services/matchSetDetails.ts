import { playerStatistics } from '../utils/playerStatistics';
import { XMLParser } from 'fast-xml-parser';
import { DEFAULT_RETRY_CONFIG, isSuccessResponse } from '../types/api-v2';
import { getVisApiBaseUrl } from '../utils/visApiConfig';

// VIS BeachLive export options: 8 for player identities, 32 for per-set statistics.
export const playerOptions = ['40'];

export type SetFields = Record<string, string>;

export function parseSetDetails(xml: string, no: number) {
  const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '', processEntities: true });
  const data = parser.parse(xml)?.BeachLive;
  if (Number(data?.Match?.No) !== no) return { sets: [], elapsed: 0, stats: null };
  const elapsed = (Date.parse(data.Match.EndDateTimeUtc) - Date.parse(data.Match.BeginDateTimeUtc)) / 1000;
  const sets: SetFields[] = [data.Set].flat().filter(set => Number(set?.No) > 0);
  const stats = playerStatistics(data);
  // Cache only the set fields used by the score card.
  const compact = sets.map(({ PlayerStatistics, TeamStatistics, ...fields }) => fields);
  return { sets: compact, stats, elapsed: elapsed > 0 ? Math.round(elapsed) : 0 };
}

export async function loadSetDetails(matchNo: number) {
  const { VisApiClient } = await import("./api/VisApiClient");
  const client = new VisApiClient({
    baseUrl: getVisApiBaseUrl(), timeoutMs: 8000, maxRetries: 0,
    retryDelayMs: 0, exponentialBackoff: false, enableLogging: false,
  }, { ...DEFAULT_RETRY_CONFIG, maxAttempts: 1 });
  const response = await client.getBeachLive({ matchNo, options: playerOptions });
  if (!isSuccessResponse(response)) throw new Error('VIS set details unavailable');
  return parseSetDetails(response.xmlData, matchNo);
}
