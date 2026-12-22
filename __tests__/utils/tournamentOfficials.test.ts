import { buildOfficials, type Game } from '../../utils/tournamentOfficials';
import { AuxiliaryFunction, type EventOfficialsRoster } from '../../types/referee-v2';

const ref = { firstName: 'Ana', lastName: 'Sá', federationCode: 'BRA', gender: 'W', RefereeId: '123456' };
const game = (visNo: string, fields: Partial<Game>) => ({ visNo, ...fields }) as Game;

test('counts distinct matches by VIS identity, with a name fallback for cached schedules', () => {
  const first = game('1', { NoReferee1: ref.RefereeId });
  const second = game('2', { Referee2Name: 'Ana Sa', Referee2FederationCode: 'BRA' });
  const challenge = game('3', { NoRefereeChallenge: ref.RefereeId });
  const result = buildOfficials([first, second, first, challenge], [ref]);
  expect(result.referees).toHaveLength(1);
  expect(result.referees[0].games.map(g => g.role)).toEqual(['R1', 'R2', 'CR']);
});

test('keeps namesakes separate and includes people listed only on the schedule', () => {
  const result = buildOfficials([game('1', { NoReferee1: '654321', Referee2Name: 'Smith' })],
    [ref, { ...ref, RefereeId: '654321' }]);
  expect(result.referees).toHaveLength(3);
  expect(result.referees.find(r => r.profile === ref.RefereeId)?.games).toHaveLength(0);
});

test('resolves the loaded schedule locally, including assistant and mixed duties', () => {
  const roster = { eventNo: '1', auxiliaryOfficials: [
    { no: '7', firstName: 'Lou', lastName: 'Lee', function: AuxiliaryFunction.SCORER },
    { no: '8', firstName: 'Sam', lastName: 'Lee', function: AuxiliaryFunction.LINE_JUDGE },
  ] } as EventOfficialsRoster;
  const result = buildOfficials([
    game('1', { Personnel: '&lt;Personnel Scorer=&quot;7&quot; LineJudge1=&quot;8&quot; /&gt;' }),
    game('2', { Personnel: '<Personnel AssistantScorer="7" LineJudge2="9" />' }),
    game('3', { Personnel: '<Personnel LineJudge1="7" />' }),
  ], [], roster);
  expect(result.scorers[0].games.map(g => g.role)).toEqual(['S','AS']);
  expect(result.judges.map(r => r.name)).toEqual(expect.arrayContaining(['Lou Lee','Sam Lee','#9']));
});
