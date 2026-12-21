import React, { useContext, useEffect, useMemo, useRef, useState } from 'react';
import { FlagImage } from './FlagImage';
import { MatchSelection } from './MatchSelection';
import { bracket, gameNo, teamName, withLiveScore } from '../utils/drawAnalysis';
import { bracketSize, knockout, roundGrid } from '../utils/bracketViewport';
import { PoolView } from './TournamentDraw';
import { closed, shortRound, slotLabel, tournamentDraw } from '../utils/tournamentDraw';
import { MatchStatus, type BeachMatchCore as Game } from '../types/match-v2';
import type { BeachLive } from '../types/beach-live';

const ink = '#16283c';
const green = '#006d65';
const button: React.CSSProperties = { cursor: 'pointer', font: 'inherit', fontWeight: 700, border: 0, padding: '7px 10px',
  borderRadius: 8, color: ink, background: '#ebf0f4', whiteSpace: 'nowrap', minHeight: 32 };

const active = { ...button, background: green, color: 'white' };

type Size = ReturnType<typeof bracketSize>;
type Layout = ReturnType<typeof bracket>;
type Props = {
  matches: Game[];
  loading: boolean;
  initial: string;
  stage: string;
  getLiveScore: (no: number) => BeachLive | null;
  close: (id: string, stage: string) => void;
};

// The browser requires a user gesture. Keep the entire document in fullscreen
// so the existing match dialog can still open over the bracket.
export function enterBracket() {
  if (typeof document !== 'undefined' && document.fullscreenEnabled && !document.fullscreenElement) {
    void document.documentElement.requestFullscreen().catch(() => undefined);
  }
}

function Fixture({ game, size, zoom }: { game: Game; size: Size; zoom: boolean }) {
  const select = useContext(MatchSelection);
  const slots = [slotLabel(game.teamAType), slotLabel(game.teamBType)];
  const live = game.status === MatchStatus.RUNNING;
  const result = !slots.includes('Bye') && (live || game.status === MatchStatus.FINISHED) ? game.result : undefined;
  const medal = shortRound(game.roundName || game.round);
  const edge = live ? '#da2548' : medal === 'Gold' ? '#d29916' : medal === 'Bronze' ? '#b76a38' : '#cbd8e2';
  const scores = result?.setScores ?? [];
  const names = [game.team1, game.team2].map((t, i) => teamName(t) || slots[i] || 'TBD');
  return <button type="button" aria-label={'Match ' + gameNo(game)} title={names.join(' vs ')}
    onClick={() => select?.(game)} style={{ ...button, background: 'white', width: size.card, height: size.box,
      borderRadius: 6, padding: 0, overflow: 'hidden', boxShadow: '0 0 0 1px ' + edge, fontSize: zoom ? size.card < 260 ? 12 : 14 : size.card < 190 ? 11 : 13 }}>
    {[game.team1, game.team2].map((team, i) => {
      const won = result?.winner === i + 1;
      return <span key={i} style={{ height: '50%', display: 'flex', alignItems: 'center', padding: '0 5px', gap: 4,
        background: won ? '#d9f4eb' : 'white', fontWeight: won ? 750 : 500, color: won ? green : ink }}>
        {!!team.countryCode && teamName(team) && <FlagImage countryCode={team.countryCode} showPlaceholder={false} />}
        <span style={{ flex: 1, textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis' }}>{names[i]}</span>
        {zoom && [0, 2, 4].map(n => scores[n] || scores[n + 1]
          ? <span style={{ width: 17, fontSize: 11 }} key={n}>{scores[n + i]}</span> : null)}
        {result && <strong style={{ color: live ? '#bd2040' : green }}>{i ? result.team2Sets : result.team1Sets}</strong>}
      </span>;
    })}
  </button>;
}

function Wires({ layout, size }: { layout: Layout; size: Size }) {
  const { card, gap, step, pitch, box } = size;
  return <svg aria-hidden="true" width={size.width} height={size.height} style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
    {layout.links.map(({ from, to, side, loser }) => {
      const winner = from.game.result?.winner;
      const lower = winner ? (winner === 2) !== loser : loser;
      const x = from.column * step + card;
      const y = 24 + from.row * pitch + (lower ? .75 : .25) * box;
      const end = 24 + to.row * pitch + (side ? .75 : .25) * box;
      return <path key={to.game.visNo + '-' + side} fill="none" strokeWidth={1.5}
        stroke={loser ? '#ae632f' : '#378980'} d={`M${x} ${y} H${x + gap * (loser ? .72 : .32)} V${end} H${x + gap}`} />;
    })}
  </svg>;
}

function useArea() {
  const ref = useRef<HTMLDivElement>(null);
  const [area, resize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const node = ref.current!;
    const update = () => resize({ width: node.clientWidth, height: node.clientHeight });
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return { ref, area };
}

function RoundGrid({ games, zoom }: { games: Game[]; zoom: boolean }) {
  const { ref, area } = useArea();
  const grid = roundGrid(area.width, area.height, games.length);
  const scale = zoom ? 1 : Math.max(.01, Math.min(1, grid.scale));
  const columns = zoom ? Math.max(1, Math.floor(area.width / 310)) : grid.columns;
  const card = Math.min(490, Math.floor(area.width / scale / columns) - 12);
  const box = zoom ? 92 : Math.min(106, Math.floor(area.height / scale / grid.rows) - 28);
  const size = { ...bracketSize(0, 0, 1, 1, false), card, box };
  return <div ref={ref} style={{ flex: 1, minHeight: 0, overflow: zoom ? 'auto' : 'hidden' }}>
    {area.width > 0 && <div style={{ display: 'grid', gridTemplateColumns: `repeat(${columns}, ${card + 12}px)`,
      justifyContent: 'center', alignContent: 'center', minHeight: '100%', width: 100 / scale + '%',
      height: zoom ? 'auto' : 100 / scale + '%', transformOrigin: 'top left', transform: `scale(${scale})` }}>
      {games.map(game => {
        const live = game.status === MatchStatus.RUNNING;
        const time = (game as Game & { localTime?: string }).localTime?.slice(0, 5);
        return <div key={game.visNo} style={{ padding: '0 6px 6px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, height: 22, fontSize: 12, color: '#526479' }}>
            <strong>#{gameNo(game)}</strong>
            {!!game.court.courtNumber && <span>Court {game.court.courtNumber}</span>}
            <strong style={{ marginLeft: 'auto', color: live ? '#bd2040' : green }}>
              {live ? 'LIVE' : closed(game) ? game.status : time || game.status}
            </strong>
          </div>
          <Fixture game={game} size={size} zoom />
        </div>;
      })}
    </div>}
  </div>;
}

function Board({ layout, zoom }: { layout: Layout; zoom: boolean }) {
  const { ref, area } = useArea();
  const size = bracketSize(area.width - 12, area.height - 4, layout.columns.length, layout.height, zoom);
  const scale = zoom ? 1 : Math.max(.01, Math.min(1, (area.width - 12) / size.width, (area.height - 4) / size.height));
  return <div ref={ref} style={{ flex: 1, overflow: zoom ? 'auto' : 'hidden', overscrollBehavior: 'contain', minHeight: 0 }}>
    <div style={{ position: 'relative', width: size.width * scale, height: size.height * scale, margin: '2px auto' }}>
      <div style={{ position: 'relative', transformOrigin: 'top left', transform: `scale(${scale})` }}>
        <Wires layout={layout} size={size} />
        {layout.columns.map((c, i) => <strong key={c.label} style={{ position: 'absolute', top: 3, left: i * size.step,
          width: size.card, fontSize: 12, textOverflow: 'ellipsis', overflow: 'hidden', whiteSpace: 'nowrap' }}>{c.label}</strong>)}
        {layout.nodes.map(({ game, row, column }) => {
          const label = shortRound(game.roundName || game.round);
          const live = game.status === MatchStatus.RUNNING;
          return <div key={game.visNo} style={{ position: 'absolute', left: column * size.step, top: 24 + row * size.pitch }}>
            {(live || label === 'Gold' || label === 'Bronze' || zoom) &&
              <span style={{ position: 'absolute', right: 3, top: column === layout.columns.length - 1 && row > 0 && size.pitch > 50 ? -10 : -5, fontSize: 9, fontWeight: 800, borderRadius: 4,
                padding: '0 4px', pointerEvents: 'none', color: live ? 'white' : ink,
                background: live ? '#bd2040' : label === 'Gold' ? '#ffdf88' : label === 'Bronze' ? '#f4c49f' : '#dae5ee' }}>
                {live ? 'LIVE' : label === 'Gold' || label === 'Bronze' ? label : '#' + gameNo(game)}
              </span>}
            <Fixture game={game} size={size} zoom={zoom} />
          </div>;
        })}
      </div>
    </div>
  </div>;
}

export function FullBracket({ matches, loading, initial, stage, getLiveScore, close }: Props) {
  const events = useMemo(() => tournamentDraw(matches.map(m => withLiveScore(m, getLiveScore(Number(m.visNo))))),
    [matches, getLiveScore]);
  const [selected, choose] = useState(initial);
  const [zoom, enlarge] = useState(false);
  const event = events.find(e => e.id === selected) ?? events.find(e => knockout(e.stages)?.rounds.some(r =>
    r.games.some(g => g.status === MatchStatus.RUNNING))) ?? events.find(e => knockout(e.stages)) ?? events[0];
  const draw = event?.stages.find(s => s.label === stage && s.label !== 'Pools') ?? knockout(event?.stages ?? []);
  const layout = useMemo(() => draw ? bracket(draw.rounds) : null, [draw]);
  const [mode, setMode] = useState<'round' | 'bracket' | 'pool'>('round');
  const [round, setRound] = useState('');
  const pools = event?.stages.find(s => s.label === 'Pools');
  const inPools = !!pools && (mode === 'pool' || !draw);
  const current = draw?.rounds.find(r => r.label === round)
    ?? draw?.rounds.find(r => r.games.some(g => g.status === MatchStatus.RUNNING))
    ?? draw?.rounds.find(r => r.games.some(g => !closed(g))) ?? draw?.rounds[0];
  const exit = () => close(event?.id ?? '', inPools ? 'Pools' : draw?.label ?? '');
  function switchMode(next: typeof mode) {
    setMode(next);
    enlarge(false);
  }
  useEffect(() => {
    const changed = () => { if (!document.fullscreenElement) exit(); };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.fullscreenElement && !document.querySelector('[aria-modal="true"]')) exit();
    };
    document.addEventListener('fullscreenchange', changed);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('fullscreenchange', changed);
      document.removeEventListener('keydown', escape);
    };
  });
  useEffect(() => () => {
    if (document.fullscreenElement === document.documentElement) void document.exitFullscreen().catch(() => undefined);
  }, []);
  return <div style={{ position: 'fixed', inset: 0, zIndex: 20, display: 'flex', flexDirection: 'column',
    padding: 'env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)',
    color: ink, font: '13px Arial, sans-serif', background: '#f1f5f8' }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '5px 8px', flexWrap: 'wrap', background: 'white' }}>
      <button style={button} onClick={() => exit()} aria-label="Exit full screen">Exit</button>
      {events.map(e => <button key={e.id} aria-pressed={event === e} style={event === e
        ? { ...button, background: green, color: 'white' } : button} onClick={() => { choose(e.id); setRound(''); enlarge(false); }}>
        {events.filter(other => other.label === e.label).length > 1 ? e.label + ' ' + e.id : e.label}
      </button>)}
      <div style={{ flex: 1 }} />
      {draw && <button style={mode === 'round' ? active : button} onClick={() => switchMode('round')}>Round</button>}
      {layout && <button style={mode === 'bracket' ? active : button} onClick={() => switchMode('bracket')}>Bracket</button>}
      {pools && <button style={inPools ? active : button} onClick={() => switchMode('pool')}>Pools</button>}
      {!inPools && <button style={button} aria-pressed={zoom} onClick={() => enlarge(!zoom)}>{zoom ? 'Fit' : 'Zoom +'}</button>}
    </div>
    {inPools && pools ? <div key={event?.id} style={{ flex: 1, overflow: 'auto', padding: 8 }}>
      <PoolView stage={pools} />
    </div> : layout && mode === 'bracket' ? <Board key={event?.id} layout={layout} zoom={zoom} /> :
      current && draw ? <>
        <div style={{ display: 'flex', alignItems: 'center', gap: 5, padding: '4px 8px', overflowX: 'auto', flexShrink: 0 }}>
          {draw.rounds.map(r => <button key={r.label} style={{ ...(r === current ? active : button), minHeight: 28, padding: '4px 9px' }}
            aria-pressed={r === current} onClick={() => { setRound(r.label); enlarge(false); }}>{shortRound(r.label)}</button>)}
          <strong style={{ marginLeft: 'auto', whiteSpace: 'nowrap' }}>{current.games.length} matches</strong>
        </div>
        <RoundGrid key={String(event?.id) + current.label} games={current.games} zoom={zoom} />
      </> :
      <div style={{ margin: 'auto' }}>{loading ? 'Loading…' : 'No bracket published yet.'}</div>}
  </div>;
}
