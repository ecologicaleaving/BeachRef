import { bracket, poolTable, withLiveScore } from '../utils/drawAnalysis';
import type { BeachLive } from '../types/beach-live';
import React from 'react';
import { cleanupAsync, fireEvent, renderAsync, screen } from '@testing-library/react-native';
import { TournamentDraw } from '../components/TournamentDraw';
import { VisResponseParser } from '../services/parsing/VisResponseParser';
import { slotLabel, tournamentDraw } from '../utils/tournamentDraw';

// Jest does not transform Lucide's web ESM subpaths. Exercise the real controls around each icon.
jest.mock('lucide-react-native/dist/esm/icons/list', () => () => null);
jest.mock('lucide-react-native/dist/esm/icons/medal', () => () => null);
jest.mock('lucide-react-native/dist/esm/icons/table-2', () => () => null);
jest.mock('lucide-react-native/dist/esm/icons/network', () => () => null);

afterEach(cleanupAsync);

const xml = `<BeachMatches>
  <BeachMatch No="11" NoInTournament="1" Status="15" RoundPhase="3" RoundName="Round 1" TeamAName="One" TeamBType="&lt;Bye /&gt;" MatchPointsA="0" MatchPointsB="0"/>
  <BeachMatch No="14" NoInTournament="4" Status="1" RoundPhase="4" RoundName="Final 1st Place" TeamAType="&lt;Winner NoMatch=&quot;2&quot; /&gt;" TeamBType="&lt;Winner NoMatch=&quot;3&quot; /&gt;"/>
  <BeachMatch No="12" NoInTournament="1" Status="15" RoundPhase="4" RoundName="Pool A" TeamAName="Two" TeamBName="Three" MatchPointsA="2" MatchPointsB="1"/>
  <BeachMatch No="13" NoInTournament="2" Status="4" RoundPhase="4" RoundName="Semifinals" TeamAName="Two"/>
</BeachMatches>`;

it('separates tournaments and phases, then sorts each round by local match number', () => {
  const men = VisResponseParser.parseBeachMatches(xml, '8193', 'UTC', '0');
  const women = VisResponseParser.parseBeachMatches(xml, '8194', 'UTC', '1');
  const events = tournamentDraw([...men, ...women]);
  expect(events.map(e => e.label)).toEqual(['Men', 'Women']);
  expect(events[0]?.stages.map(s => s.rounds.map(r => r.label))).toEqual([
    ['Round 1'], ['Pool A'], ['Semifinals', 'Final 1st Place'],
  ]);
  expect(slotLabel('<Loser NoMatch="53" />')).toBe('Loser of #53');
  expect(slotLabel('<unknown />')).toBe('');
});

it('opens on the live stage and shows future slots, results and byes', async () => {
  const matches = VisResponseParser.parseBeachMatches(xml, '8193');
  await renderAsync(React.createElement(TournamentDraw, { matches, loading: false }));
  expect(screen.getByText('2/4 played')).toBeTruthy();
  expect(screen.getByText('1 live')).toBeTruthy();
  expect(screen.getByText('Winner of #2')).toBeTruthy();
  fireEvent.press(screen.getByText('Pools'));
  expect(screen.getByText('Pool A · Standings')).toBeTruthy();
  expect(screen.getByText('Pool A · Matches')).toBeTruthy();
  fireEvent.press(screen.getByText('Match list'));
  expect(screen.getByText('Pool A')).toBeTruthy();
  expect(screen.getByText('2')).toBeTruthy();
  fireEvent.press(screen.getByText('Qualification'));
  expect(screen.getByText('Bye')).toBeTruthy();
  expect(screen.queryByText('0')).toBeNull();
});

it('filters live games and individual rounds, and resets the filter on stage change', async () => {
  const matches = VisResponseParser.parseBeachMatches(xml, '8193');
  await renderAsync(React.createElement(TournamentDraw, { matches, loading: false }));
  fireEvent.press(screen.getByText('Live 1'));
  expect(screen.queryByText('Winner of #2')).toBeNull();
  expect(screen.getByText('LIVE')).toBeTruthy();
  fireEvent.press(screen.getByText('Gold'));
  expect(screen.queryByText('LIVE')).toBeNull();
  expect(screen.getByText('Winner of #2')).toBeTruthy();
  fireEvent.press(screen.getByText('All'));
  expect(screen.getByText('LIVE')).toBeTruthy();
  fireEvent.press(screen.getByText('SF'));
  fireEvent.press(screen.getByText('Pools'));
  expect(screen.getAllByText('Two')).toHaveLength(2);
});

it('keeps the origin of a known team collapsed until the game is opened', async () => {
  const matches = VisResponseParser.parseBeachMatches(xml.replace('No="14"', 'No="14" TeamAName="Team X"'), '8193');
  await renderAsync(React.createElement(TournamentDraw, { matches, loading: false }));
  expect(screen.queryByText('Winner of #2')).toBeNull();
  fireEvent.press(screen.getByText('Team X'));
  expect(screen.getByText('Winner of #2')).toBeTruthy();
  fireEvent.press(screen.getByText('Team X'));
  expect(screen.queryByText('Winner of #2')).toBeNull();
});

it('ranks a modified pool by the two deciding matches even when third has a better set ratio', () => {
  const game = VisResponseParser.parseBeachMatches(xml, '8193').find(g => g.visNo === '12')!;
  const pool = ['AC', 'BD', 'AB', 'CD'].map((pair, index) => {
    const slot = (n: number) => index < 2 ? '' : '<' + (index === 2 ? 'Winner' : 'Loser') + ' NoMatch="' + n + '" />';
    return { ...game, team1: { ...game.team1, teamName: pair.charAt(0) },
      team2: { ...game.team2, teamName: pair.charAt(1) }, teamAType: slot(1), teamBType: slot(2),
      result: { team1Sets: 2, team2Sets: index < 2 ? 1 : 0, winner: 1 as const,
        setScores: index < 2 ? [21, 17, 18, 21, 15, 10] : [21, 11, 21, 14] } };
  });
  const { settled, table } = poolTable(pool);
  expect(settled).toBe(true);
  expect(table.map(row => row.name)).toEqual(['A', 'B', 'C', 'D']);
  expect(table[1]).toMatchObject({ won: 1, lost: 1, setsFor: 2, setsAgainst: 3, pointsFor: 79, pointsAgainst: 90 });
});

it('connects semifinals to both medal matches only via explicit references', () => {
  const games = VisResponseParser.parseBeachMatches(xml, '8193');
  const semi = games.find(g => g.visNo === '13')!;
  const gold = games.find(g => g.visNo === '14')!;
  const bronze = { ...gold, visNo: '16', roundName: 'Final 3rd Place',
    teamAType: '<Loser NoMatch="3" />', teamBType: '<Loser NoMatch="2" />' };
  const layout = bracket([
    { label: 'Semifinals', games: [{ ...semi, visNo: '15', noInTournament: '3' }, semi] },
    { label: bronze.roundName, games: [bronze] }, { label: 'Final 1st Place', games: [gold] },
  ]);
  expect(layout.columns).toHaveLength(2);
  expect(layout.links.map(l => [l.from.game.visNo, l.loser])).toEqual([
    ['13', false], ['15', false], ['15', true], ['13', true],
  ]);
});

it('shows live rallies in the bracket and counts the result only after completion', async () => {
  const matches = VisResponseParser.parseBeachMatches(xml.replace('TeamAName="Two"/>', 'TeamAName="Two" TeamBName="Four"/>'), '8193');
  const game = matches.find(g => g.visNo === '13')!;
  const live = { match: { no: 13, status: 'InProgress' }, sets: [
    { status: 'Finished', pointsTeamA: 21, pointsTeamB: 15 },
    { status: 'InProgress', pointsTeamA: 10, pointsTeamB: 8 },
  ] } as unknown as BeachLive;
  await renderAsync(React.createElement(TournamentDraw, { matches, loading: false, getLiveScore: () => live }));
  fireEvent.press(screen.getByText('Bracket'));
  expect(screen.getByText(/21–15.*10–8/)).toBeTruthy();
  expect(poolTable([withLiveScore(game, live)]).table[0]?.won).toBe(0);
  const done = { ...live, match: { ...live.match, status: 'Finished' as const },
    sets: live.sets.map(set => ({ ...set, status: 'Finished' as const, pointsTeamA: 21 })) };
  expect(poolTable([withLiveScore(game, done)]).table[0]?.won).toBe(1);
  fireEvent.press(screen.getByText('Pools'));
  fireEvent.press(screen.getByText('Standings'));
  expect(screen.getByText('Pool A · Standings')).toBeTruthy();
});
