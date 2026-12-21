import type { Round } from './drawAnalysis';

export function bracketSize(width: number, height: number, columns: number, rows: number, zoom: boolean) {
  const gap = zoom ? 34 : 19;
  const card = zoom ? 246 : Math.max(139, Math.min(295, Math.floor((width + gap) / columns) - gap));
  const pitch = zoom ? 100 : Math.max(39, Math.min(98, Math.floor((height - 24) / rows)));
  const box = Math.min(pitch - 4, zoom ? 90 : 66);
  return { gap, card, pitch, box, step: card + gap, width: (card + gap) * columns - gap, height: 24 + pitch * rows };
}

export function knockout(stages: { label: string; rounds: Round[] }[]) {
  return stages.find(s => s.label === 'Draw') ?? stages.find(s => s.label === 'Qualification');
}

// Choose the grid with the largest readable cards that still fits every match.
export function roundGrid(width: number, height: number, count: number) {
  let best = { columns: 1, rows: count, scale: 0 };
  for (let columns = 1; columns <= count; columns++) {
    const rows = Math.ceil(count / columns);
    const scale = Math.min(width / columns / 244, height / rows / 76);
    if (scale > best.scale) best = { columns, rows, scale };
  }
  return best;
}
