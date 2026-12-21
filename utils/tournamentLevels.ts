export const levels = ['world', 'continental', 'zonal', 'national', 'other'] as const;
export type Level = typeof levels[number];
export const defaults: readonly Level[] = ['world', 'continental'];

const national = new Set(['15', '16', '17', '18', '19', '20', '21', '28', '29', '30']);
const continental = new Set(['6', '7', '8', '10', '11', '12', '22', '23', '24', '47', '48', '55']);
const world = new Set(['0', '2', '3', '4', '5', '13', '14', '25', '26', '27', '31', '32',
  '33', '38', '39', '40', '41', '42', '43', '51', '52', '53', '54']);

// Type is the BeachTournament type, not the unrelated Event.Type.
// Even national tours may have a continental OrganizerCode.
export function tournamentLevel(name: string, type = '', organizer = ''): Level {
  if (type === '35' || /\b(?:test|training)\b/i.test(name)) return 'other';
  if (national.has(type) || /\b(?:NT|national|domestic)\b/i.test(name)) return 'national';
  if (type === '34' || /\b(?:zonal|zone|WAVA|MEVZA|EEVZA|WEVZA|SAVA|CAVA|AVA|ECVA|SCA)\b/i.test(name)) return 'zonal';
  if (world.has(type) || /\b(?:BPT|FIVB|world|Olympic|Beach Elite|Beach Pro Tour)\b/i.test(name)) return 'world';
  if (continental.has(type) || /\b(?:CEV|AVC|CAVB|CSV|CSVP|NORCECA|EuroBeachVolley|continental|European|Asian|African|Panamerican)\b/i.test(organizer + ' ' + name)) return 'continental';
  return type === '1' && !organizer ? 'world' : 'other';
}

export function parseLevels(saved: string | null): readonly Level[] {
  const values = saved?.split(',') ?? [];
  const selected = levels.filter(level => values.includes(level));
  return selected.length ? selected : defaults;
}
