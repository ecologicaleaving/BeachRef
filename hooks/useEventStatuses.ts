import { useQueries, useQueryClient } from '@tanstack/react-query';
import { useCallback, useEffect, useState } from 'react';
import type { TournamentCore } from '../types/tournament-v2';
import { checkFinals, completionKey, eventMatchesComplete, eventStatus, localDay } from '../utils/eventStatus';
import { getVisApiBaseUrl } from '../utils/visApiConfig';

async function checkEvent(eventNo: string, end: string) {
  const { VisApiClient } = await import('../services/api/VisApiClient');
  const client = new VisApiClient({
    baseUrl: getVisApiBaseUrl(), timeoutMs: 10000, maxRetries: 1,
    retryDelayMs: 1000, exponentialBackoff: false, enableLogging: false,
  });
  const response = await client.getBeachMatchList({
    eventNo, fields: ['No', 'LocalDate', 'Status'], includeReferees: false, includeResults: false,
  });
  if (!response.success || !response.xmlData) throw new Error('VIS match status unavailable');
  return eventMatchesComplete(response.xmlData, end);
}

export function useEventStatuses(events: TournamentCore[]) {
  const client = useQueryClient();
  const [today, setToday] = useState(() => localDay());
  useEffect(() => {
    const timer = setInterval(() => setToday(localDay()), 60000);
    return () => clearInterval(timer);
  }, []);

  // Share the same event query across the live carousel, list and detail.
  const finals = events.filter(e => {
    const end = e.dates?.endDate;
    if (!e.visNo || !end || !e.dates?.startDate || e.dates.startDate.slice(0, 10) > today) return false;
    // Continue following a known postponement even outside the usual finals window.
    return checkFinals(end, today) || (end < today && client.getQueryData(completionKey(e.visNo, end)) === false);
  });
  const results = useQueries({
    queries: finals.map(e => ({
      queryKey: completionKey(e.visNo, e.dates.endDate),
      queryFn: () => checkEvent(e.visNo, e.dates.endDate!),
      retry: false,
      staleTime: 30000,
      refetchInterval: 60000,
    })),
    combine: queries => Object.fromEntries(queries.map((q, i) => [finals[i]!.visNo, q.data])),
  });
  return useCallback((e: TournamentCore) =>
    eventStatus(e.dates?.startDate, e.dates?.endDate, results[e.visNo], today), [results, today]);
}
