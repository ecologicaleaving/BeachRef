export const championshipPhases = ['Finale', 'Finale 3o posto', 'Semifinale', 'Quarti'];
export type RoundRoles = { r1: number; r2: number; unknown: number; cup: number };
type Assignment = {
  phase: string | null;
  role: string | null;
  team_cup: boolean;
  category: string | null;
};

export function championshipSummary(matches: Assignment[]) {
  return championshipPhases.map(fase => {
    const counts = new Map<string, number>();
    const roles: RoundRoles = { r1: 0, r2: 0, unknown: 0, cup: 0 };
    for (const match of matches) {
      if (match.phase !== fase) continue;
      if (match.role === 'FIRST') roles.r1++;
      else if (match.role === 'SECOND') roles.r2++;
      else roles.unknown++;
      if (match.team_cup) roles.cup++;
      const category = match.category ?? 'Altro';
      counts.set(category, (counts.get(category) ?? 0) + 1);
    }
    return {
      fase, ...roles, totale: roles.r1 + roles.r2 + roles.unknown,
      per: [...counts.entries()].sort((a, b) => b[1] - a[1]),
    };
  });
}
