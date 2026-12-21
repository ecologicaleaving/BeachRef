import { useMemo, useSyncExternalStore } from 'react';
import { parseLevels, type Level } from '../utils/tournamentLevels';

import { confederations, nations } from '../utils/tournamentGeography';

const key = 'beachrefs.tournamentLevels.v1';
const geoKey = 'beachrefs.tournamentGeography.v1';
const listeners = new Set<() => void>();
const temporary = new Map<string, string>();

function read(storageKey: string) {
  try {
    return temporary.get(storageKey) ?? window.localStorage.getItem(storageKey);
  } catch {
    return temporary.get(storageKey) ?? null;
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
  write(key, selected.join(','));
}

function write(storageKey: string, value: string) {
  try {
    window.localStorage.setItem(storageKey, value);
    temporary.delete(storageKey);
  } catch {
    temporary.set(storageKey, value);
  }
  listeners.forEach(listener => listener());
}

export function useTournamentLevels() {
  const value = useSyncExternalStore(subscribe, () => read(key), () => null);
  return useMemo(() => parseLevels(value), [value]);
}

// An empty selection includes every value, including draws with incomplete metadata.
export function saveGeography(zonal: string[], national: string[]) {
  write(geoKey, zonal.join(',') + '|' + national.join(','));
}

export function useGeography() {
  const value = useSyncExternalStore(subscribe, () => read(geoKey), () => null);
  return useMemo(() => {
    const [regions = '', countries = ''] = (value ?? '').split('|');
    return {
      zonal: regions.split(',').filter(code => confederations.includes(code)),
      national: countries.split(',').filter(code => nations.includes(code)),
    };
  }, [value]);
}
