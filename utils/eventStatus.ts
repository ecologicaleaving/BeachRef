import { mapVisMatchStatus, MatchStatus } from '../types/match-v2';

export type EventStatus = 'SCHEDULED' | 'LIVE NOW' | 'COMPLETED';

// VIS dates are calendar days, not UTC instants. Parsing YYYY-MM-DD with
// new Date moves the final day backwards in Brazil and other western zones.
export function localDay(now = new Date()) {
  return [now.getFullYear(), String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0')].join('-');
}

export function completionKey(eventNo: string, end?: string) {
  return ['event-completion', eventNo, end] as const;
}

export function checkFinals(end: string | undefined, today: string) {
  if (!end) return false;
  // Include adjacent days for viewers across the date line and late finishes.
  return Math.abs(Date.parse(end.slice(0, 10)) - Date.parse(today)) <= 86400000;
}

export function eventStatus(start?: string, end?: string, complete?: boolean, today = localDay()): EventStatus {
  if (!start || today < start.slice(0, 10)) return 'SCHEDULED';
  if (complete !== undefined) return complete ? 'COMPLETED' : 'LIVE NOW';
  if (!end) return Date.parse(today) - Date.parse(start.slice(0, 10)) > 7 * 86400000 ? 'COMPLETED' : 'LIVE NOW';
  return today > end.slice(0, 10) && !checkFinals(end, today) ? 'COMPLETED' : 'LIVE NOW';
}

// NoEvent covers both competitions, including matches outside the displayed filters.
export function eventMatchesComplete(xml: string, end: string): boolean {
  const rows = xml.match(/<BeachMatch\b[^>]*>/g) ?? [];
  const count = xml.match(/<BeachMatches\b[^>]*\bNbItems="(\d+)"/)?.[1];
  if (!rows.length || (count && Number(count) !== rows.length)) return false;
  // An earlier round may be the only one published so far.
  if (!rows.some(row => (row.match(/\bLocalDate="([^"]+)"/)?.[1] ?? '') >= end.slice(0, 10))) return false;
  return rows.every(row => {
    const status = mapVisMatchStatus(row.match(/\bStatus="([^"]+)"/)?.[1]);
    return status === MatchStatus.FINISHED || status === MatchStatus.CANCELLED;
  });
}
