import { entryGroups, parseEntries } from '../services/teamEntries';

const xml = '<BeachTeams>' +
  '<BeachTeam No="1" NoTournament="9582" Name="Henning/Wüst" Player1FederationCode="GER" Player2FederationCode="GER" Status="0" IsInMainDraw="1" IsInQualification="1" PositionInEntry="42" PositionInMainDraw="32" PositionInQualification="16" EntryPoints1="1020" EntryPoints2="420" QualificationPoints1="810" QualificationPoints2="420"/>' +
  '<BeachTeam No="2" NoTournament="9582" Name="A/B" Status="0" PositionInEntry="0" Rank="3" IsInQualification="1" PositionInQualification="4"/>' +
  '<BeachTeam No="3" NoTournament="9582" Name="C/D" Status="2"/>' +
  '<BeachTeam No="4" NoTournament="9582" Name="E/F" Status="0" PositionInEntry="7" IsInMainDraw="1"/>' +
  '<BeachTeam No="6" NoTournament="9582" Name="???/???" Status="0"/>' +
  '<BeachTeam No="5" NoTournament="9583" Name="G/H" Status="0"/>' +
  '</BeachTeams>';

it('separates entry ranking, points and positions for a team playing both draws', () => {
  const rows = parseEntries(xml, '9582');
  expect(rows.map(row => row.id)).toEqual(['4', '1', '2']);
  expect(rows[1]).toMatchObject({ countries: ['GER'], main: true, qualification: true, rank: 42,
    mainSeed: 32, qualificationSeed: 16, points: 1440, qualificationPoints: 1230 });
  expect(rows[2]).toMatchObject({ rank: null, points: null, qualificationSeed: 4 });
  expect(rows[0]).toMatchObject({ main: true, mainSeed: null });
});

it('distinguishes an empty list from a VIS error', () => {
  expect(parseEntries('<BeachTeams NbItems="0"/>', '9582')).toEqual([]);
  expect(() => parseEntries('<BadParameter/>', '9582')).toThrow();
});

it('sorts each draw by its own numeric seed, keeping unseeded teams last and the cached order intact', () => {
  const rows = parseEntries(xml, '9582');
  const both = rows[1]!;
  const entries = [...rows, { ...both, id: '7', mainSeed: 2, qualificationSeed: 20 }];
  const [main, qualification] = entryGroups(entries);
  expect(main?.map(t => t.id)).toEqual(['7', '1', '4']);
  expect(qualification?.map(t => t.id)).toEqual(['2', '1', '7']);
  expect(entries.map(t => t.id)).toEqual(['4', '1', '2', '7']);
});
