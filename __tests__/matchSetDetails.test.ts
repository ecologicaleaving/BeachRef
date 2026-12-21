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
  expect(parseSetDetails('<BeachLive><Match No="12"/></BeachLive>', 12)).toEqual({ sets: [], elapsed: 0 });
});
