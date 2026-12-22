import { championshipSummary } from '../../utils/refereeRounds';
import { phaseLabel } from '../../utils/englishLabels';

const game = (phase: string, role: string | null, team_cup = false) =>
  ({ phase, role, team_cup, category: 'BPT Elite16' });

test('separates gold and bronze assignments by referee role and excludes placeholders', () => {
  const [gold, bronze, semi, quarter] = championshipSummary([
    game('Finale', 'FIRST'), game('Finale', 'SECOND', true), game('Finale', 'FIRST'),
    game('Finale 3o posto', 'SECOND'), game('Semifinale', 'FIRST'),
    game('Quarti', 'SECOND'), game('Scheduled only', 'FIRST'), game('Piazzamento', 'FIRST'),
  ]);
  expect(gold).toMatchObject({ totale: 3, r1: 2, r2: 1, cup: 1, per: [['BPT Elite16', 3]] });
  expect(bronze).toMatchObject({ totale: 1, r1: 0, r2: 1, cup: 0 });
  expect(semi).toMatchObject({ totale: 1, r1: 1, r2: 0 });
  expect(quarter).toMatchObject({ totale: 1, r1: 0, r2: 1 });
  expect(phaseLabel(gold!.fase)).toBe('Gold medal match');
  expect(phaseLabel(bronze!.fase)).toBe('Bronze medal match');
});

test('does not assign an unknown role to R2', () => {
  const [gold, bronze] = championshipSummary([game('Finale', null)]);
  expect(gold).toMatchObject({ totale: 1, r1: 0, r2: 0, unknown: 1 });
  expect(bronze).toMatchObject({ totale: 0, r1: 0, r2: 0 });
});
