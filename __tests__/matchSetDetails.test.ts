import { parseSetDetails } from '../services/matchSetDetails';

const response = '<BeachLive><Match No="559667" BeginDateTimeUtc="2026-12-10T20:00:09Z" EndDateTimeUtc="2026-12-10T20:40:56Z"/>' +
  '<Set No="1" Duration="890" NbSetPointsTeamA="1" NbTimeoutTeamB="1"/></BeachLive>';

it('keeps elapsed match time separate from set duration and accepts a single set', () => {
  const data = parseSetDetails(response, 559667);
  expect(data.elapsed).toBe(2447);
  expect(data.sets).toEqual([{ No: '1', Duration: '890', NbSetPointsTeamA: '1', NbTimeoutTeamB: '1' }]);
});

it('ignores mismatched and absent VIS data', () => {
  expect(parseSetDetails(response, 12).sets).toEqual([]);
  expect(parseSetDetails('<BeachLive><Match No="12"/></BeachLive>', 12)).toEqual({ sets: [], elapsed: 0, stats: null });
});

const stats = '<BeachLive><Match No="1" NoTeamA="11" NoTeamB="12"/>' +
  '<Team No="12" Name="Three/Four" NoPlayer1="3" NoPlayer2="4"/>' +
  '<Team No="11" Name="One/Two" NoPlayer1="1" NoPlayer2="2"><Player No="1" TeamName="Ace"/></Team>' +
  '<Set No="1"><PlayerStatistics NoPlayer="3" ServePoint="2"/>' +
  '<PlayerStatistics NoPlayer="1" SpikePoint="5" SpikeTotalAttempts="6" BlockPoint="2" ServePoint="4" ServeFault="3" BlockFault="1" ReceptionFault="1" TotalFaults="5"/></Set>' +
  '<Set No="2"><PlayerStatistics NoPlayer="1" SpikePoint="7" SpikeTotalAttempts="16" ServePoint="1" TotalFaults="17"/></Set></BeachLive>';

it('joins by VIS identifiers, sums set counts and keeps absent player records distinct from zeros', () => {
  const data = parseSetDetails(stats, 1).stats!;
  expect(data.players.map(p => p.name)).toEqual(['Ace', 'Two', 'Three', 'Four']);
  expect(data.players[0]?.scores[0]?.slice(0, 6)).toEqual([19, 12, 22, 2, 5, 22]);
  expect(data.players[0]?.scores[1]?.slice(6)).toEqual([0, 1, 3, 1, 0, 0]);
  expect(data.players[2]?.scores[0]).toBeNull();
  expect(data.players[2]?.scores[1]?.[4]).toBe(2);
  expect(parseSetDetails(response, 559667).stats).toBeNull();
});
