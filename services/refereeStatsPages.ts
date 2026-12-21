import { tokenCorrente } from './auth/AccessService';

const url = process.env.EXPO_PUBLIC_SUPABASE_URL;
const key = process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY;

// Break ties with the primary key so page boundaries never split equal scores at random.
const order = {
  referee_history: 'local_date.desc,match_no,role',
  referee_history_marks: 'match_no,role',
  referee_career_stats: 'matches.desc,vis_referee_no',
  referee_season_stats: 'season.desc,matches.desc,vis_referee_no',
  referee_category_stats: 'rank.asc,vis_referee_no,season,category',
  referee_tournament_stats: 'rank.asc,last_match.desc,tournament_no,vis_referee_no',
  referee_match_log: 'local_date.desc,match_no,vis_referee_no',
};

export async function readStats<T>(table: keyof typeof order, query: string): Promise<T[]> {
  const token = await tokenCorrente();
  const rows: T[] = [];
  let total: number | undefined;
  const base = `${url}/rest/v1/${table}?${query}&order=${order[table]}`;
  do {
    const offset = rows.length;
    let response: Response;
    try {
      response = await fetch(`${base}&limit=1000&offset=${offset}`, {
        headers: {
          apikey: key!,
          Authorization: `Bearer ${token ?? key}`,
          ...(offset === 0 ? { Prefer: 'count=exact' } : {}),
        },
      });
    } catch {
      throw new Error(`Could not reach ${table}. Check your connection and retry.`);
    }
    if (!response.ok) throw new Error(`HTTP ${response.status} from ${table}`);
    if (!offset) {
      const count = response.headers.get('content-range')?.match(/\/(\d+)$/);
      if (count) total = Number(count[1]);
    }
    const page: T[] = await response.json();
    if (!page.length) break;
    rows.push(...page);
    if (total === undefined && page.length < 1000) break;
  } while (total === undefined || rows.length < total);
  if (total !== undefined && rows.length !== total) {
    throw new Error('Statistics changed during loading. Please refresh.');
  }
  return rows;
}
