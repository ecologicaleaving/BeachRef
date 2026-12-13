import { eventMatchesComplete, eventStatus, localDay } from '../utils/eventStatus';
import { getMatchCacheTTL } from '../utils/cacheUtils';

const start = '2026-12-09';
const end = '2026-12-13';
const matches = (states: string[], date = end) =>
  `<BeachMatches NbItems="${states.length}">${states.map((status, index) =>
    `<BeachMatch No="${index}" NoTournament="${index < 64 ? 9582 : 9583}" LocalDate="${date}" Status="${status}"/>`
  ).join('')}</BeachMatches>`;

it('keeps Itapema live until the last match across both competitions closes', () => {
  const statuses = [...Array(61).fill('15'), '3', '1', '1', ...Array(62).fill('15'), '1', '1'];
  for (const index of [61, 62, 63, 126, 127]) {
    const complete = eventMatchesComplete(matches(statuses), end);
    expect(complete).toBe(false);
    expect(eventStatus(start, end, complete, end)).toBe('LIVE NOW');
    statuses[index] = '15';
  }
  expect(eventStatus(start, end, eventMatchesComplete(matches(statuses), end), end)).toBe('COMPLETED');
});

it.each(['', '2', '8', 'postponed', 'interrupted', 'unknown'])('does not finish with an open or missing status %s', status => {
  expect(eventMatchesComplete(matches(['15', status]), end)).toBe(false);
});

it('does not close on missing, partial or earlier-round data', () => {
  expect(eventMatchesComplete(matches([]), end)).toBe(false);
  expect(eventMatchesComplete(matches(['15']).replace('NbItems="1"', 'NbItems="2"'), end)).toBe(false);
  expect(eventMatchesComplete(matches(['15'], '2026-12-12'), end)).toBe(false);
});

it('uses calendar days including the final evening and keeps delayed games live', () => {
  const evening = localDay(new Date(2026, 11, 13, 23, 55));
  expect(eventStatus(start, end, undefined, evening)).toBe('LIVE NOW');
  expect(eventStatus(start, end, false, '2026-12-14')).toBe('LIVE NOW');
  expect(eventStatus(start, end, false, '2026-12-16')).toBe('LIVE NOW');
  expect(eventStatus(start, end, undefined, '2026-12-08')).toBe('SCHEDULED');
  expect(eventStatus(start, end, undefined, '2027-01-01')).toBe('COMPLETED');
  expect(getMatchCacheTTL('LIVE NOW')).toBe(getMatchCacheTTL('LIVE'));
});
