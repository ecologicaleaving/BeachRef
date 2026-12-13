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
  visNo,
  court: { courtNumber: visNo },
  scheduled: { dateTimeTournament: '2026-12-10T10:00' },
  team1: { countryCode: 'ITA' },
  team2: { countryCode: 'BRA' },
}));
let view;
async function renderPanel() {
  await act(async () => {
    view = create(<CoachPanel event="7" matches={matches} />);
  });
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
  await act(async () =>
    selects[0].props.onChange({ target: { value: '101' } }),
  );
  for (const select of selects.slice(1)) {
    expect(select.findAllByType('option')[1].props.disabled).toBe(true);
  }
  await act(async () =>
    view.root.findAllByType('button').at(-1).props.onClick(),
  );
  expect(coachDraft).toHaveBeenLastCalledWith('7', {
    revision: 0,
    assignments: { 21: ['101', ''] },
  });
});

jest.mock('../../utils/coachWorkbook', () => ({ downloadDay: jest.fn() }));

test('exports only the selected day, including unsaved edits, without saving', async () => {
  const { downloadDay } = require('../../utils/coachWorkbook');
  coachDraft.mockResolvedValue({ revision: 0, assignments: {} });
  const tomorrow = {
    ...matches[0],
    visNo: '42',
    scheduled: { dateTimeTournament: '2026-12-11T11:00' },
  };
  await act(async () => {
    view = create(<CoachPanel event="7" matches={[...matches, tomorrow]} />);
  });
  await act(async () => view.root.findByType('button').props.onClick());
  const button = (label) =>
    view.root
      .findAllByType('button')
      .find((b) => b.children.join('') === label);
  expect(view.root.findByType('dialog')).toBeTruthy();
  await act(async () => button('11 Dec 2026').props.onClick());
  await act(async () =>
    view.root
      .findAllByType('select')[1]
      .props.onChange({ target: { value: '101' } }),
  );
  await act(async () => button('Export to Excel').props.onClick());
  expect(downloadDay).toHaveBeenCalledWith(
    expect.objectContaining({
      date: '2026-12-11',
      games: [
        expect.objectContaining({
          number: '42',
          pair: ['', '101'],
          time: '11:00',
        }),
      ],
    }),
  );
  expect(coachDraft).toHaveBeenCalledTimes(1);
  await act(async () => button('10 Dec 2026').props.onClick());
  expect(view.root.findAllByType('select')).toHaveLength(4);
});

test('keeps the restricted entry and the full board in English', async () => {
  coachDraft.mockResolvedValue({ revision: 0, assignments: {} });
  await renderPanel();
  const entry = view.root.findByType('button');
  expect(entry.children.join('')).toBe('Referee assignments · Restricted');
  await act(async () => entry.props.onClick());
  for (const tag of ['section', 'dialog']) {
    const element = view.root.findByType(tag);
    expect(element.props.lang).toBe('en');
    expect(element.props.translate).toBe('no');
    expect(element.props.className.split(' ')).toContain('notranslate');
  }
  expect(view.root.findByProps({ className: 'locale' }).children).toEqual([
    'EN',
  ]);
  const buttons = view.root
    .findAllByType('button')
    .map((b) => b.children.join(''));
  expect(buttons).toEqual(
    expect.arrayContaining([
      'Export to Excel',
      'Save draft',
      'Close',
      'R1/R2 workload',
    ]),
  );
});
