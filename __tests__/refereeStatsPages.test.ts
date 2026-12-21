import { readStats } from '../services/refereeStatsPages';

jest.mock('../services/auth/AccessService', () => ({ tokenCorrente: async () => 'session' }));

const originalFetch = global.fetch;
afterEach(() => { global.fetch = originalFetch; });

function page(rows: number[], total: string) {
  return { ok: true, headers: { get: () => '0-1/' + total }, json: async () => rows };
}

test('uses actual page sizes and stable ordering even when the server caps the response', async () => {
  const fetchPage = jest.fn().mockResolvedValueOnce(page([1, 2], '4'))
    .mockResolvedValueOnce(page([3, 4], '*'));
  global.fetch = fetchPage;
  expect(await readStats('referee_match_log', 'select=*&vis_referee_no=eq.42')).toEqual([1,2,3,4]);
  expect(fetchPage).toHaveBeenCalledTimes(2);
  expect(fetchPage.mock.calls[1][0]).toContain('vis_referee_no=eq.42&order=local_date.desc,match_no,vis_referee_no&limit=1000&offset=2');
  expect(fetchPage.mock.calls[1][1].headers.Authorization).toBe('Bearer session');
});

test('retrieves earlier seasons when count headers are absent', async () => {
  global.fetch = jest.fn().mockResolvedValueOnce(page(Array(1000).fill(2026), '*'))
    .mockResolvedValueOnce(page([2012], '*'));
  const seasons = await readStats('referee_season_stats', 'select=*');
  expect(seasons[1000]).toBe(2012);
});

test('does not silently show incomplete totals', async () => {
  global.fetch = jest.fn().mockResolvedValueOnce(page([1], '2')).mockResolvedValueOnce(page([], '*'));
  await expect(readStats('referee_category_stats', 'select=*')).rejects.toThrow('refresh');
});

test('propagates a failed second page', async () => {
  global.fetch = jest.fn().mockResolvedValueOnce(page([1], '2')).mockResolvedValueOnce({ok:false,status:401});
  await expect(readStats('referee_career_stats', 'select=*')).rejects.toThrow('401');
});
