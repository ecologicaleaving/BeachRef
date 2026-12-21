import { classifyDraw, matchesGeography } from '../utils/tournamentGeography';
import { upcomingDraws } from '../utils/upcomingDraws';

it('uses VIS confederation before host and falls back to the country for zonal events', () => {
  const direct = classifyDraw('Zonal', '34', 'CAVB', 'TZ');
  expect(matchesGeography(direct, 'QA', ['CAVB'], ['AR'])).toBe(true);
  expect(matchesGeography(direct, 'QA', ['AVC'], [])).toBe(false);
  const missing = classifyDraw('WAVA', '34', '', 'OM');
  expect(matchesGeography(missing, '', ['AVC', 'CEV'], [])).toBe(true);
  expect(matchesGeography(missing, '', ['CEV'], [])).toBe(false);
});

it('applies nation only to national draws and keeps all when unrestricted', () => {
  const national = classifyDraw('NZL NT', '15', 'AVC', 'NZ');
  expect(matchesGeography(national, '', ['CEV'], ['KE', 'NZ'])).toBe(true);
  expect(matchesGeography(national, '', ['AVC'], ['KE'])).toBe(false);
  expect(matchesGeography(national, '', [], [])).toBe(true);
  expect(matchesGeography(classifyDraw('World', '4'), 'NL', ['CEV'], ['KE'])).toBe(true);
  expect(matchesGeography(classifyDraw('CSV Open', '12'), 'UY', ['AVC'], ['KE'])).toBe(true);
});

it('preserves geography for linked events and calendar-only draws', () => {
  const byEvent = new Map();
  upcomingDraws(`<BeachTournaments>
    <BeachTournament No="1" NoEvent="42" Type="34" OrganizerCode="CEV" CountryCode="AT" StartDate="2020-01-01"/>
    <BeachTournament No="2" Name="National" Type="15" CountryCode="AR" StartDate="2027-01-01"/>
  </BeachTournaments>`, '2026-12-21', () => 'LOCAL', byEvent);
  expect(byEvent.get('42')).toEqual({ level: 'zonal', country: 'AT', organizer: 'CEV' });
  expect(byEvent.get('draw-2')).toEqual({ level: 'national', country: 'AR', organizer: '' });
});
