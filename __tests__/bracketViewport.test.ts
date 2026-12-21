import { bracketSize, knockout } from '../utils/bracketViewport';

it('fits all five rounds and eight rows in a landscape phone with room for controls', () => {
  const fit = bracketSize(832, 344, 5, 8, false);
  expect(fit.width).toBeLessThanOrEqual(832);
  expect(fit.height).toBeLessThanOrEqual(344);
  expect(fit.box).toBeGreaterThanOrEqual(35);
  expect(bracketSize(832, 344, 5, 8, true).width).toBeGreaterThan(832);
});

it('keeps large draws scrollable and prioritizes the main bracket over qualification', () => {
  expect(bracketSize(370, 700, 6, 32, false).width).toBeGreaterThan(370);
  const stages = ['Qualification', 'Pools', 'Draw'].map(label => ({ label, rounds: [] }));
  expect(knockout(stages)?.label).toBe('Draw');
  expect(knockout(stages.slice(0, 2))?.label).toBe('Qualification');
  expect(knockout(stages.slice(1, 2))).toBeUndefined();
});
