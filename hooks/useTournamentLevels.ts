import { useMemo, useSyncExternalStore } from 'react';
import { parseLevels, type Level } from '../utils/tournamentLevels';

const key = 'beachrefs.tournamentLevels.v1';
const listeners = new Set<() => void>();
let temporary: string | null = null;

function read() {
  try {
    return temporary ?? window.localStorage.getItem(key);
  } catch {
    return temporary;
  }
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (typeof window !== 'undefined') window.addEventListener?.('storage', listener);
  return () => {
    listeners.delete(listener);
    if (typeof window !== 'undefined') window.removeEventListener?.('storage', listener);
  };
}

export function saveLevels(selected: readonly Level[]) {
  if (!selected.length) return;
  const value = selected.join(',');
  try {
    window.localStorage.setItem(key, value);
    temporary = null;
  } catch {
    temporary = value;
  }
  listeners.forEach(listener => listener());
}

export function useTournamentLevels() {
  const value = useSyncExternalStore(subscribe, read, () => null);
  return useMemo(() => parseLevels(value), [value]);
}
