import React from 'react';
import { create, act } from 'react-test-renderer';
import CoachPanel from '../../components/CoachPanel';
import { coachDraft, tokenCorrente } from '../../services/auth/AccessService';

jest.mock('../../services/auth/AccessService', () => ({
  tokenCorrente: jest.fn(),
  accessoConfigurato: () => true,
  watchCoachSession: async () => ({ unsubscribe() {} }),
  coachDraft: jest.fn(),
}));
jest.mock('../../services/OfficialsService', () => ({
  OfficialsService: {
    getTournamentReferees: async () => ({
      referees: [{ RefereeId: '101', lastName: 'Test', federationCode: 'ITA' }],
    }),
  },
}));

const matches = ['21', '22'].map((visNo) => ({
  visNo, court: { courtNumber: visNo }, scheduled: { dateTimeTournament: '2026-12-10T10:00' },
  team1: { countryCode: 'ITA' }, team2: { countryCode: 'BRA' },
}));
let view;
async function renderPanel() {
  await act(async () => { view = create(<CoachPanel event="7" matches={matches} />); });
}
beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  jest.clearAllMocks();
  tokenCorrente.mockResolvedValue('session');
});
afterEach(async () => {
  await act(async () => view.unmount());
  delete global.IS_REACT_ACT_ENVIRONMENT;
});
test('anonymous visitor gets no panel and no draft request', async () => {
  tokenCorrente.mockResolvedValue(null);
  await renderPanel();
  expect(view.toJSON()).toBeNull();
  expect(coachDraft).not.toHaveBeenCalled();
});
test('server denial hides the editor even with a session', async () => {
  coachDraft.mockRejectedValueOnce({ code: '42501' });
  await renderPanel();
  expect(view.toJSON()).toBeNull();
});
test('same slot and opposite role are blocked, draft uses VIS IDs', async () => {
  coachDraft.mockResolvedValue({ revision: 0, assignments: {} });
  await renderPanel();
  await act(async () => view.root.findByType('button').props.onClick());
  const selects = view.root.findAllByType('select');
  expect(selects).toHaveLength(4);
  await act(async () => selects[0].props.onChange({target:{value:'101'}}));
  for (const select of selects.slice(1)) {
    expect(select.findAllByType('option')[1].props.disabled).toBe(true);
  }
  await act(async () => view.root.findAllByType('button').at(-1).props.onClick());
  expect(coachDraft).toHaveBeenLastCalledWith('7', {revision:0, assignments:{21:['101','']}});
});
