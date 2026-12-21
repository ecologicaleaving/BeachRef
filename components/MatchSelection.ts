import { createContext } from 'react';
import type { BeachMatchCore } from '../types/match-v2';

export const MatchSelection = createContext<((game: BeachMatchCore) => void) | null>(null);
