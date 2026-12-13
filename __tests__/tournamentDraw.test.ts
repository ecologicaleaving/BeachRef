import React from 'react';
import { cleanupAsync, fireEvent, renderAsync, screen } from '@testing-library/react-native';
import { TournamentDraw } from '../components/TournamentDraw';
import { VisResponseParser } from '../services/parsing/VisResponseParser';
import { slotLabel, tournamentDraw } from '../utils/tournamentDraw';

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
  expect(screen.getByText('2/4 VIS matches closed · 1 live')).toBeTruthy();
  expect(screen.getByText('Winner of #2')).toBeTruthy();
  fireEvent.press(screen.getByText('Pools'));
  expect(screen.getByText('Pool A · 1/1')).toBeTruthy();
  expect(screen.getByText('2')).toBeTruthy();
  fireEvent.press(screen.getByText('Qualification'));
  expect(screen.getByText('Bye')).toBeTruthy();
  expect(screen.queryByText('0')).toBeNull();
});
