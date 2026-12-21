type Attributes = Record<string, string>;
type Team = { No: string; NoPlayer1: string; NoPlayer2: string; Name: string; Player?: Attributes[] };
type SetData = { No: string; PointsTeamA?: string; PointsTeamB?: string; PlayerStatistics?: Attributes | Attributes[] };
type LiveData = { Match: Attributes; Team?: Team[]; Set?: SetData | SetData[] };

const faults = ['SpikeFault', 'BlockFault', 'ServeFault', 'ReceptionFault', 'DigFault', 'SetFault'];
const count = (value?: string) => Number(value) || 0;
const list = <T>(value?: T | T[]): T[] => value ? [value].flat() as T[] : [];

// BeachLive omits zero counts. A missing PlayerStatistics record, however,
// gives us no totals for this player and set.
function numbers(row: Attributes) {
  const errors = faults.map(key => count(row[key]));
  const attacks = count(row.SpikePoint);
  const blocks = count(row.BlockPoint);
  const aces = count(row.ServePoint);
  const attempts = count(row.SpikeTotalAttempts) || attacks + count(row.SpikeContinue) + count(row.SpikeFault);
  return [
    count(row.TotalPoints ?? String(attacks + blocks + aces)), attacks, attempts, blocks, aces,
    count(row.TotalFaults ?? String(errors.reduce((sum, n) => sum + n, 0))), ...errors,
  ];
}

export function playerStatistics(data: LiveData) {
  const sets = list(data.Set).filter(set => Number(set.No) > 0 && (set.PlayerStatistics ||
    Number(set.PointsTeamA) > 0 || Number(set.PointsTeamB) > 0));
  const players = ['A', 'B'].flatMap(side => {
    const team = list(data.Team).find(t => t.No === data.Match['NoTeam' + side]);
    if (!team) return [];
    return [team.NoPlayer1, team.NoPlayer2].flatMap((id, i) => {
      if (!id) return [];
      const player = list(team.Player).find(p => p.No === id);
      const name = player?.TeamName || team.Name?.split('/')[i]?.trim() || 'Player ' + (i + 1);
      const rows = sets.map(set => {
        const row = list(set.PlayerStatistics).find(r => r.NoPlayer === id);
        return row && Object.keys(row).some(k => /^(Spike|Block|Serve|Total|Dig|Reception|Set)/.test(k))
          ? numbers(row) : null;
      });
      const totals = rows.length && rows.every(Boolean)
        ? rows[0]!.map((_, index) => rows.reduce((sum, r) => sum + r![index]!, 0)) : null;
      return [{ id, side, name, scores: [totals, ...rows] }];
    });
  });
  return players.some(p => p.scores.some(Boolean)) ? { players, sets: sets.map(s => s.No) } : null;
}

export type PlayerStats = NonNullable<ReturnType<typeof playerStatistics>>;
