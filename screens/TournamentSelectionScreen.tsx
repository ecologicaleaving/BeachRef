import { TeamEntries } from '../components/TeamEntries';
import type { DrawId, EntryTournament } from '../utils/upcomingDraws';
import { useTournamentLevels, useGeography } from '../hooks/useTournamentLevels';
import { levels } from '../utils/tournamentLevels';
import { classifyDraw, matchesGeography, type Classification } from '../utils/tournamentGeography';
import { drawFields, upcomingDraws } from '../utils/upcomingDraws';
import { localDay } from '../utils/eventStatus';
import { useEventStatuses } from '../hooks/useEventStatuses';
import { useRouter } from 'expo-router';
import React, { useCallback, useEffect, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  SectionList,
  StyleSheet,
  Text,
  TouchableOpacity,
  View
} from 'react-native';
import { TournamentCard } from '../components/entities/Tournament';
import { Icon } from '../components/Icons/MaterialCommunityIcons';
import NavigationHeader from '../components/navigation/NavigationHeader';
import { EmptyTournamentState } from '../components/tournament/EmptyTournamentState';
import { TournamentLoadingSkeleton } from '../components/tournament/TournamentLoadingSkeleton';
import { useTournamentLoading } from '../hooks/useTournamentLoading';
import { errorTransformService } from '../services/ErrorTransformService';
import { colors, designTokens } from '../theme/tokens';
import { TournamentCore } from '../types/tournament-v2';
import { getVisApiBaseUrl } from '../utils/visApiConfig';
// Removed TournamentDateExtractor - now using direct API StartDate/EndDate

// Removed local TournamentCard component - using unified component from entities/Tournament

// Section types for SectionList
interface TournamentSection {
  id: string;
  title: string;
  type: 'season' | 'month';
  year?: number;
  month?: number;
  seasonKey?: string;
  monthKey?: string;
  data: TournamentCore[];
  expanded: boolean;
  tournamentCount: number;
}

const TournamentSelectionScreen: React.FC = () => {
  const [entryCard, setEntryCard] = useState<EntryTournament | null>(null);
  const [calendar, setTournaments] = useState<TournamentCore[]>([]);
  const [eventLevels, setEventLevels] = useState<Map<string, Classification>>(new Map());
  const selectedLevels = useTournamentLevels();
  const { zonal, national } = useGeography();
  const tournaments = React.useMemo(() => {
    if (Platform.OS !== 'web') return calendar;
    return calendar.filter(t => {
      const info = eventLevels.get(t.visNo || t.id) ?? classifyDraw(t.name);
      return selectedLevels.includes(info.level) &&
        matchesGeography(info, t.countryCode || '', zonal, national);
    });
  }, [calendar, eventLevels, selectedLevels, zonal, national]);
  // issue #34 (SSG): `hydrated` is false during static prerendering and on the
  // first client render, then true after mount. Used to prerender a full
  // skeleton as the LCP element (painted instantly from the per-route HTML)
  // with markup identical on server and first client render → no hydration
  // mismatch. Post-hydration the original loading/empty/error logic is unchanged.
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => { setHydrated(true); }, []);

  // US1 - Loading States: Use unified loading state hook
  const {
    isLoading,
    isEmpty: isListEmpty,
    hasError,
    context: loadingContext,
    setLoading,
    setLoaded,
    setEmpty,
    setError: setLoadingError
  } = useTournamentLoading();

  const [refreshing, setRefreshing] = useState(false);
  const [drawsUnavailable, setDrawsUnavailable] = useState(false);
  const [refreshFailed, setRefreshFailed] = useState(false);
  // Simplified state - season/month hierarchy
  const [expandedSeasons, setExpandedSeasons] = useState<{ [key: string]: boolean }>({});
  const [expandedMonths, setExpandedMonths] = useState<{ [key: string]: boolean }>({});
  const [hierarchyInitialized, setHierarchyInitialized] = useState<boolean>(false);

  // US5 - Filter Panel: Filter state and panel visibility
  const [filterPanelOpen, setFilterPanelOpen] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'All' | 'SCHEDULED' | 'LIVE NOW' | 'COMPLETED'>('All');
  const [selectedType, setSelectedType] = useState<string>('ALL');
  const [showDropdown, setShowDropdown] = useState(false);

  // Store active filters separately for save/reset functionality
  const [activeStatusFilter, setActiveStatusFilter] = useState<'All' | 'SCHEDULED' | 'LIVE NOW' | 'COMPLETED'>('All');
  const [activeTypeFilter, setActiveTypeFilter] = useState<string>('ALL');

  const router = useRouter();

  // Helper function to format month name
  function formatMonthName(month: number): string {
    return new Date(2025, month, 1).toLocaleDateString('en-US', { month: 'long' });
  }

  // Helper function to get season key
  function getSeasonKey(year: number): string {
    return `season-${year}`;
  }

  // Helper function to get month key
  function getMonthKey(year: number, month: number): string {
    return `${year}-${String(month + 1).padStart(2, '0')}`;
  }

  const loadTournaments = useCallback(async (previousCount = 0, initial = false) => {
    setRefreshFailed(false);
    try {
      // US1 - Loading States: Set loading state
      setLoading();

      try {
        // Try VIS API first
        const { VisApiClient } = await import('../services/api/VisApiClient');
        const { DEFAULT_RETRY_CONFIG } = await import('../types/api-v2');

        const config = {
          baseUrl: getVisApiBaseUrl(), // Platform-aware: proxy for web, direct for native
          timeoutMs: 30000, // Increased timeout for large tournament list response
          maxRetries: 1,
          retryDelayMs: 500,
          exponentialBackoff: false,
          enableLogging: true
        };

        const visApi = new VisApiClient(config, DEFAULT_RETRY_CONFIG);

        const [response, draws] = await Promise.all([
          visApi.getEventList({}),
          Platform.OS === 'web'
            ? visApi.getBeachTournamentList({ fields: drawFields }).catch(() => null)
            : undefined,
        ]);

        if (response.success && response.xmlData) {
          const events = parseXMLDirectly(response.xmlData);
          if (previousCount && !events.length) throw new Error('Empty VIS calendar');
          let finalTournaments = events;
          if (Platform.OS === 'web') {
            try {
              if (!draws?.success || !draws.xmlData) throw new Error('Missing VIS draws');
              const byEvent = new Map<string, Classification>();
              const entries = new Map<string, DrawId[]>();
              const extra = upcomingDraws(draws.xmlData, localDay(), mapTournamentType, byEvent, entries);
              setEventLevels(byEvent);
              finalTournaments = events.map(event => {
                const ids = entries.get(event.visNo);
                return ids ? { ...event, entryDraws: ids } : event;
              }).concat(extra);
              setDrawsUnavailable(false);
            } catch (error) {
              if (previousCount) throw error;
              setDrawsUnavailable(true);
            }
          }
          // Show tournaments immediately with EventNo fallback
          setTournaments(finalTournaments);

          // US1 - Loading States: Check if empty or loaded
          if (finalTournaments.length === 0) {
            setEmpty();
          } else {
            setLoaded(finalTournaments.length);
          }

          // Enhance tournaments with real tournament numbers in background
          // On web use the same event IDs as the first load. A background
          // lookup per event can overwrite a later refresh with an older list.
          if (!initial && Platform.OS !== 'web') enhanceTournamentsInBackground(finalTournaments, visApi);
        } else {
          // VIS API returned no data
          throw new Error('VIS API returned no data');
        }
      } catch (apiError) {
        // US3 & US4: Let error propagate to show user-friendly error message
        throw apiError;
      }

    } catch (err) {
      if (previousCount) {
        setLoaded(previousCount);
        setRefreshFailed(true);
        return;
      }
      // US3 - API Error Handling: Transform error to user-friendly message
      const apiError = errorTransformService.transformError(err);
      setLoadingError(apiError);
    }
  }, [setLoading, setLoaded, setEmpty, setLoadingError]); // Add dependencies

  // Enhance tournaments with real tournament numbers in background (non-blocking)
  const enhanceTournamentsInBackground = (tournaments: TournamentCore[], visApi: any): void => {
    // Process tournaments in background without blocking UI
    setTimeout(async () => {
      try {
        let enhancedCount = 0;

        // Process tournaments in small batches
        for (let i = 0; i < tournaments.length; i++) {
          const tournament = tournaments[i];

          try {
            const tournamentResponse = await visApi.getBeachTournament({
              tournamentNo: tournament.visNo,
              includeLocation: false,
              includeVenue: false
            });

            if (tournamentResponse.success && tournamentResponse.xmlData) {
              // Extract the real tournament number from response
              const tournamentNoMatch = tournamentResponse.xmlData.match(/<BeachTournament[^>]*No="([^"]*)"[^>]*>/);
              if (tournamentNoMatch) {
                const realTournamentNo = tournamentNoMatch[1];

                // Update the tournament object in place
                (tournament as any).tournamentNo = realTournamentNo;
                enhancedCount++;

                // Update state incrementally so UI stays responsive
                if (enhancedCount % 3 === 0) { // Update every 3 enhancements
                  setTournaments([...tournaments]); // Trigger re-render
                }
              } else {
                (tournament as any).tournamentNo = tournament.visNo;
              }
            } else {
              (tournament as any).tournamentNo = tournament.visNo; // Fallback
            }

            // Small delay to avoid overwhelming the API and keep UI responsive
            await new Promise(resolve => setTimeout(resolve, 300));

          } catch (error) {
            (tournament as any).tournamentNo = tournament.visNo; // Fallback
          }
        }

        // Final state update when all done
        const updatedTournaments = [...tournaments];
        setTournaments(updatedTournaments);

        // No need to update categories - showing all tournaments

      } catch (error) {
        // Silent error handling for background process
      }
    }, 100); // Small delay to let UI render first
  };

  // Map VIS tournament type to our categories
  const mapTournamentType = (visType?: string, tournamentName?: string): string => {
    // Check tournament name for category indicators if visType is not helpful
    const name = (tournamentName || '').toUpperCase();
    const type = (visType || '').toUpperCase();

    // New VIS names omit the old BPT prefix.
    if (/^BEACH ELITE\b/.test(name)) return 'BPT ELITE';
    if (/^BEACH WORLD SERIES\b/.test(name)) return 'BPT';

    // Check name first for BPT categories
    if (name.includes('BPT') || name.includes('BEACH PRO TOUR') || name.includes('ELITE16')) {
      if (name.includes('ELITE') || name.includes('ELITE16')) return 'BPT ELITE';
      if (name.includes('CHALLENGER') || name.includes('CHALLENGE')) return 'BPT CHALLENGER';
      if (name.includes('FUTURES')) return 'BPT FUTURES';
      return 'BPT';
    }

    // Check name for FIVB
    if (name.includes('FIVB') || name.includes('WORLD CHAMPIONSHIP') || name.includes('WORLD TOUR')) {
      return 'FIVB';
    }

    // Check name for CEV
    if (name.includes('CEV') || name.includes('EUROPEAN') || name.includes('CONTINENTAL')) {
      return 'CEV';
    }

    // Check name for NORCECA
    if (name.includes('NORCECA') || name.includes('NORTH AMERICAN') || name.includes('CENTRAL AMERICAN')) {
      return 'NORCECA';
    }

    // Check visType as fallback
    if (type.includes('FIVB')) return 'FIVB';
    if (type.includes('BPT') || type.includes('BEACH PRO TOUR')) {
      if (type.includes('ELITE') || type.includes('ELITE16')) return 'BPT ELITE';
      if (type.includes('CHALLENGER') || type.includes('CHALLENGE')) return 'BPT CHALLENGER';
      if (type.includes('FUTURES')) return 'BPT FUTURES';
      return 'BPT';
    }
    if (type.includes('CEV')) return 'CEV';
    if (type.includes('NORCECA')) return 'NORCECA';

    return 'LOCAL';
  };

  // Simple XML parser for tournaments
  const parseXMLDirectly = (xmlData: string): TournamentCore[] => {
    const tournaments: TournamentCore[] = [];

    // Parsing XML data

    try {
      // Fix regex: VIS XML uses self-closing Event tags like <Event ... />
      const eventRegex = /<Event[^>]*\/>/gs;
      const eventMatches = xmlData.match(eventRegex) || [];
      // Found Event matches

      if (eventMatches.length === 0) {
        // Try alternative regex patterns
        const alternativeRegex = /<Event[^>]*>/gs;
        const alternativeMatches = xmlData.match(alternativeRegex) || [];
        // Alternative Event matches
      }

      eventMatches.forEach((eventMatch, index) => {
        const getValue = (tagName: string): string => {
          // Fix: Extract from attributes in self-closing tags
          const regex = new RegExp(`${tagName}="([^"]*)"`, 'i');
          const result = eventMatch.match(regex);
          return result ? result[1] : '';
        };

        const visNo = getValue('No');
        const code = getValue('Code');
        const name = getValue('Name');
        const NoEvent = visNo; // In GetEventList, the 'No' field IS the event number for referee filtering
        const startDate = getValue('StartDate');
        const endDate = getValue('EndDate');
        const city = getValue('City');
        const country = getValue('Country');
        const location = getValue('Location');
        const venue = getValue('Venue');
        const continent = getValue('Continent');
        const gender = getValue('Gender');
        const type = getValue('Type'); // Extract tournament type from VIS API
        const countryCode = getValue('CountryCode');

        // Parse location data from VIS API

        if (visNo && name) {
          const tournament: TournamentCore = {
            id: `tournament_${visNo}_${index}`,
            visNo,
            version: 1,
            lastUpdated: new Date().toISOString(),
            code: code || visNo,
            name,
            title: name, // Use name as title for consistency
            gender: gender === 'W' ? 'W' as any : gender === 'M' ? 'M' as any : 'MIXED' as any,
            tournamentType: mapTournamentType(type, name) as any,
            status: 'ACTIVE' as any,
            dates: {
              startDate: startDate || new Date().toISOString(),
              endDate: endDate || startDate || new Date().toISOString()
            },
            city: city || undefined,
            country: country || undefined,
            countryCode: countryCode || undefined,
            location: location || undefined,
            NoEvent: NoEvent || undefined, // Include NoEvent for referee API calls
            // Add extra fields for enhanced location display
            ...(venue && { venue }),
            ...(continent && { continent })
          } as any;

          tournaments.push(tournament);
        }
      });

    } catch (error) {
      // Silent error handling for XML parsing
    }

    return tournaments;
  };



  useEffect(() => {
    void loadTournaments(0, true);
  }, [loadTournaments]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      await loadTournaments(calendar.length);
    } finally {
      setRefreshing(false);
    }
  }, [loadTournaments, calendar.length]);

  const handleTournamentPress = (tournament: TournamentCore) => {
    if (!tournament.visNo) return;
    const merged = (tournament as any)._mergedTournaments;

    // Ensure _mergedTournaments and tournamentNo are preserved in JSON serialization
    const tournamentWithMerged = {
      ...tournament,
      _mergedTournaments: merged,
      tournamentNo: (tournament as any).tournamentNo // Pass the real tournament number
    };

    router.push({
      pathname: '/tournament-detail',
      params: { tournamentData: JSON.stringify(tournamentWithMerged) }
    });
  };

  // Generate dynamic categories based on actual tournament data
  const generateDynamicCategories = (tournaments: TournamentCore[]): string[] => {
    const categories = new Set<string>(['ALL']); // Always include ALL

    tournaments.forEach(tournament => {
      // Use VIS API tournamentType if available
      if (tournament.tournamentType) {
        categories.add(tournament.tournamentType.toUpperCase());
      } else {
        // Fallback: Infer type from name
        const name = (tournament.name || tournament.title || '').toUpperCase();

        if (name.includes('FIVB') || name.includes('WORLD CHAMPIONSHIP') || name.includes('WORLD TOUR')) {
          categories.add('FIVB');
        } else if (name.includes('BPT') || name.includes('BEACH PRO TOUR')) {
          // Check for specific BPT subcategories first
          if (name.includes('ELITE') || name.includes('ELITE16')) {
            categories.add('BPT ELITE');
          } else if (name.includes('CHALLENGER') || name.includes('CHALLENGE')) {
            categories.add('BPT CHALLENGER');
          } else if (name.includes('FUTURES')) {
            categories.add('BPT FUTURES');
          } else {
            categories.add('BPT');
          }
        } else if (name.includes('CEV') || name.includes('EUROPEAN') || name.includes('CONFEDERATION')) {
          categories.add('CEV');
        } else if (name.includes('NORCECA') || name.includes('NORTH AMERICAN') || name.includes('CENTRAL AMERICAN') || name.includes('CARIBBEAN')) {
          categories.add('NORCECA');
        } else {
          categories.add('LOCAL');
        }
      }
    });

    // Sort categories by importance - prioritize the requested categories
    const categoryOrder = ['ALL', 'FIVB', 'BPT ELITE', 'BPT CHALLENGER', 'BPT FUTURES', 'BPT', 'CEV', 'NORCECA', 'LOCAL'];
    const sortedCategories = Array.from(categories).sort((a, b) => {
      const aIndex = categoryOrder.indexOf(a);
      const bIndex = categoryOrder.indexOf(b);

      if (aIndex !== -1 && bIndex !== -1) {
        return aIndex - bIndex;
      } else if (aIndex !== -1) {
        return -1;
      } else if (bIndex !== -1) {
        return 1;
      } else {
        return a.localeCompare(b);
      }
    });

    return sortedCategories;
  };

  // Match tournament to category with flexible patterns
  const matchesTournamentCategory = (tournament: TournamentCore, category: string): boolean => {
    if (category === 'ALL') return true;

    // Primary matching: Use VIS API tournamentType field (most reliable)
    if (tournament.tournamentType) {
      const tournamentType = tournament.tournamentType.toUpperCase();

      // Direct type matching
      if (tournamentType === category) return true;

      // Handle category variations
      switch (category) {
        case 'FIVB':
          return tournamentType === 'FIVB';
        case 'BPT ELITE':
          return tournamentType === 'BPT ELITE' || (tournamentType === 'BPT' && (tournament.name || '').toUpperCase().includes('ELITE'));
        case 'BPT CHALLENGER':
          return tournamentType === 'BPT CHALLENGER' || (tournamentType === 'BPT' && ((tournament.name || '').toUpperCase().includes('CHALLENGER') || (tournament.name || '').toUpperCase().includes('CHALLENGE')));
        case 'BPT FUTURES':
          return tournamentType === 'BPT FUTURES' || (tournamentType === 'BPT' && (tournament.name || '').toUpperCase().includes('FUTURES'));
        case 'BPT':
          return tournamentType === 'BPT' || tournamentType === 'BPT ELITE' || tournamentType === 'BPT CHALLENGER' || tournamentType === 'BPT FUTURES';
        case 'CEV':
          return tournamentType === 'CEV';
        case 'NORCECA':
          return tournamentType === 'NORCECA';
        case 'LOCAL':
          return tournamentType === 'LOCAL';
        default:
          if (tournamentType === category) return true;
      }
    }

    // Fallback: Pattern-based matching in tournament name/title (for data without tournamentType)
    const name = (tournament.name || tournament.title || '').toUpperCase();
    const allText = name.trim();

    switch (category) {
      case 'FIVB':
        return allText.includes('FIVB') || allText.includes('WORLD CHAMPIONSHIP') || allText.includes('WORLD TOUR');
      case 'BPT ELITE':
        return (allText.includes('BPT') || allText.includes('BEACH PRO TOUR')) && (allText.includes('ELITE') || allText.includes('ELITE16'));
      case 'BPT CHALLENGER':
        return (allText.includes('BPT') || allText.includes('BEACH PRO TOUR')) && (allText.includes('CHALLENGER') || allText.includes('CHALLENGE'));
      case 'BPT FUTURES':
        return (allText.includes('BPT') || allText.includes('BEACH PRO TOUR')) && allText.includes('FUTURES');
      case 'BPT':
        return allText.includes('BPT') || allText.includes('BEACH PRO TOUR') || allText.includes('BEACH PROFESSIONAL');
      case 'CEV':
        return allText.includes('CEV') || allText.includes('EUROPEAN') || allText.includes('CONFEDERATION');
      case 'NORCECA':
        return allText.includes('NORCECA') || allText.includes('NORTH AMERICAN') || allText.includes('CENTRAL AMERICAN') || allText.includes('CARIBBEAN');
      case 'LOCAL':
        return allText.includes('NATIONAL') || allText.includes('DOMESTIC') || allText.includes('CHAMPIONSHIP') ||
          allText.includes('REGIONAL') || allText.includes('LOCAL');
      default:
        // For any other category, check if it appears in the tournament text
        return allText.includes(category);
    }
  };

  const getTournamentStatus = useEventStatuses(tournaments);

  // Get LIVE tournaments (currently active)
  const liveTournaments = tournaments.filter(tournament => {
    return !!tournament.visNo && getTournamentStatus(tournament) === 'LIVE NOW';
  });

  // Extract tournament categories from tournament data
  // NOTE: Defined here before usage to avoid "Cannot access before initialization" error
  const extractTournamentCategories = (tournaments: TournamentCore[]): string[] => {
    const categorySet = new Set<string>();
    categorySet.add('ALL'); // Always include ALL option

    tournaments.forEach(tournament => {
      // Extract from tournament type field
      const sources = [
        tournament.tournamentType
      ].filter(Boolean);

      sources.forEach(source => {
        if (typeof source === 'string') {
          const normalized = source.trim().toUpperCase();
          if (normalized && normalized !== 'NULL' && normalized !== 'UNDEFINED') {
            categorySet.add(normalized);
          }
        }
      });

      // Extract from tournament name patterns
      const name = (tournament.name || tournament.title || '').toUpperCase();

      // BPT subcategories (check specific ones first, then general BPT)
      if ((name.includes('BPT') || name.includes('BEACH PRO TOUR')) && name.includes('FUTURES')) {
        categorySet.add('BPT FUTURES');
      } else if ((name.includes('BPT') || name.includes('BEACH PRO TOUR')) && (name.includes('ELITE') || name.includes('ELITE16'))) {
        categorySet.add('BPT ELITE');
      } else if ((name.includes('BPT') || name.includes('BEACH PRO TOUR')) && (name.includes('CHALLENGER') || name.includes('CHALLENGE'))) {
        categorySet.add('BPT CHALLENGER');
      } else if (name.includes('BPT') || name.includes('BEACH PRO TOUR')) {
        categorySet.add('BPT');
      }

      if (name.includes('CEV') || name.includes('EUROPEAN')) {
        categorySet.add('CEV');
      }
      if (name.includes('NORCECA') || name.includes('NORTH AMERICAN') || name.includes('CENTRAL AMERICAN') || name.includes('CARIBBEAN')) {
        categorySet.add('NORCECA');
      }
      if (name.includes('FIVB') || name.includes('WORLD')) {
        categorySet.add('FIVB');
      }
      if (name.includes('NATIONAL') || name.includes('DOMESTIC')) {
        categorySet.add('NATIONAL');
      }
      if (name.includes('YOUTH') || name.includes('U21') || name.includes('U19')) {
        categorySet.add('YOUTH');
      }
      if (name.includes('QUALIFICATION') || name.includes('QUALIFIER')) {
        categorySet.add('QUALIFICATION');
      }
      // Default to LOCAL if no specific category was added
      if (categorySet.size === 1) { // Only 'ALL' was added
        categorySet.add('LOCAL');
      }
    });

    const categories = Array.from(categorySet).sort((a, b) => {
      // Prioritize the requested categories: BPT CHALLENGER, BPT FUTURES, BPT ELITE, CEV, NORCECA, LOCAL
      const priority = [
        'ALL',
        'FIVB',
        'BPT ELITE', 'BPT CHALLENGER', 'BPT FUTURES', 'BPT',
        'CEV', 'NORCECA', 'LOCAL',
        'NATIONAL', 'YOUTH', 'QUALIFICATION'
      ];
      const aIndex = priority.indexOf(a);
      const bIndex = priority.indexOf(b);

      if (aIndex !== -1 && bIndex !== -1) return aIndex - bIndex;
      if (aIndex !== -1) return -1;
      if (bIndex !== -1) return 1;
      return a.localeCompare(b);
    });

    return categories;
  };

  // US5 - Filter Panel: Extract available categories from tournaments
  const availableCategories = React.useMemo(() => {
    return extractTournamentCategories(tournaments);
  }, [tournaments]);

  // US5 - Filter Panel: Filter handlers
  const handleSaveFilters = useCallback(() => {
    setActiveStatusFilter(statusFilter);
    setActiveTypeFilter(selectedType);
    setFilterPanelOpen(false);
  }, [statusFilter, selectedType]);

  const handleResetFilters = useCallback(() => {
    setStatusFilter('All');
    setSelectedType('ALL');
    setActiveStatusFilter('All');
    setActiveTypeFilter('ALL');
  }, []);

  // Format month header for collapsible sections
  const formatMonthHeader = (monthKey: string): string => {
    const [year, month] = monthKey.split('-');
    const date = new Date(parseInt(year ?? '0'), parseInt(month ?? '0') - 1);
    return date.toLocaleDateString('en-US', { month: 'long' });
  };

  // Generate sections for SectionList (seasons and months)
  const tournamentSections = React.useMemo(() => {
    const sections: TournamentSection[] = [];

    // US5 - Filter Panel: Apply active filters to tournaments
    const baseFilteredTournaments = tournaments.filter(tournament => {
      if (!tournament.name || !tournament.dates?.startDate) {
        return false;
      }

      const startDate = new Date(tournament.dates.startDate);
      const year = startDate.getUTCFullYear();

      // Keep the historical lower bound without hiding newly published seasons.
      if (!Number.isFinite(year) || year < 2001) {
        return false;
      }

      // Apply status filter
      if (activeStatusFilter !== 'All') {
        const tournamentStatus = getTournamentStatus(tournament);
        if (tournamentStatus !== activeStatusFilter) {
          return false;
        }
      }

      // Apply category filter
      if (activeTypeFilter !== 'ALL') {
        if (!matchesTournamentCategory(tournament, activeTypeFilter)) {
          return false;
        }
      }

      return true;
    });

    // Group by season (year) and then by month
    const seasonGroups: { [seasonKey: string]: { [monthKey: string]: TournamentCore[] } } = {};

    baseFilteredTournaments.forEach(tournament => {
      if (tournament.dates?.startDate) {
        const tournamentDate = new Date(tournament.dates.startDate);
        const year = tournamentDate.getUTCFullYear();
        const month = tournamentDate.getUTCMonth();
        const seasonKey = getSeasonKey(year);
        const monthKey = getMonthKey(year, month);

        if (!seasonGroups[seasonKey]) {
          seasonGroups[seasonKey] = {};
        }

        if (!seasonGroups[seasonKey][monthKey]) {
          seasonGroups[seasonKey][monthKey] = [];
        }

        seasonGroups[seasonKey][monthKey].push(tournament);
      }
    });

    // Sort tournaments within each month by end date descending (most recent first)
    Object.keys(seasonGroups).forEach(seasonKey => {
      Object.keys(seasonGroups[seasonKey]).forEach(monthKey => {
        seasonGroups[seasonKey][monthKey].sort((a, b) => {
          const endDateA = new Date(a.dates?.endDate || a.dates?.startDate || '');
          const endDateB = new Date(b.dates?.endDate || b.dates?.startDate || '');
          return endDateB.getTime() - endDateA.getTime(); // Descending order
        });
      });
    });

    // Convert grouped data to sections array
    const years = Object.keys(seasonGroups)
      .map(key => Number(key.replace('season-', '')))
      .sort((a, b) => b - a);

    years.forEach(year => {
      const seasonKey = getSeasonKey(year);
      const seasonData = seasonGroups[seasonKey];
      const isSeasonExpanded = expandedSeasons[seasonKey] || false;

      if (!seasonData) return;

      const totalSeasonTournaments = Object.values(seasonData).reduce(
        (sum, monthTournaments) => sum + monthTournaments.length, 0
      );

      // Add season header section
      sections.push({
        id: seasonKey,
        title: `Season ${year}`,
        type: 'season',
        year,
        seasonKey,
        data: [], // Season headers have no data
        expanded: isSeasonExpanded,
        tournamentCount: totalSeasonTournaments,
      });

      // Add month sections if season is expanded
      if (isSeasonExpanded) {
        const monthEntries = Object.entries(seasonData)
          .sort(([a], [b]) => b.localeCompare(a)); // Recent months first

        monthEntries.forEach(([monthKey, monthTournaments]) => {
          const isMonthExpanded = expandedMonths[monthKey] || false;
          const [year, month] = monthKey.split('-');
          const monthNumber = parseInt(month ?? '0') - 1; // Convert to 0-based month

          sections.push({
            id: monthKey,
            title: formatMonthHeader(monthKey),
            type: 'month',
            year: parseInt(year ?? '0'),
            month: monthNumber,
            monthKey,
            data: isMonthExpanded ? monthTournaments : [], // Only include data if expanded
            expanded: isMonthExpanded,
            tournamentCount: monthTournaments.length,
          });
        });
      }
    });

    return sections;
  }, [tournaments, expandedSeasons, expandedMonths, activeStatusFilter, activeTypeFilter, getTournamentStatus]);

  // Initialize expanded seasons and months - current year season open, current month open
  useEffect(() => {
    if (tournaments.length > 0 && !hierarchyInitialized) {
      const currentYear = new Date().getFullYear();
      const currentMonth = new Date().getMonth();
      const currentSeasonKey = getSeasonKey(currentYear); // Always expand current year
      const currentMonthKey = getMonthKey(currentYear, currentMonth);

      // Initialize seasons - only current year expanded
      const initialSeasons: { [key: string]: boolean } = { [currentSeasonKey]: true };

      // Initialize months - always expand current month in current year
      const initialMonths: { [key: string]: boolean } = {};
      initialMonths[currentMonthKey] = true;

      setExpandedSeasons(initialSeasons);
      setExpandedMonths(initialMonths);
      setHierarchyInitialized(true);
    }
  }, [tournaments.length, hierarchyInitialized]);

  // Toggle season expansion (accordion - close others)
  const toggleSeasonExpansion = (seasonKey: string) => {
    setExpandedSeasons(prev => {
      const isCurrentlyExpanded = prev[seasonKey];
      if (isCurrentlyExpanded) {
        // If closing current season, just close it
        return {
          ...prev,
          [seasonKey]: false
        };
      } else {
        // If opening, close all others and open this one
        const newState: { [key: string]: boolean } = {};
        Object.keys(prev).forEach(key => {
          newState[key] = false;
        });
        newState[seasonKey] = true;
        return newState;
      }
    });
    // Also close all months when switching seasons
    setExpandedMonths({});
  };

  // Toggle month expansion within a season (accordion - close others)
  const toggleMonthExpansion = (monthKey: string) => {
    setExpandedMonths(prev => {
      const isCurrentlyExpanded = prev[monthKey];
      if (isCurrentlyExpanded) {
        // If closing current month, just close it
        return {
          ...prev,
          [monthKey]: false
        };
      } else {
        // If opening, close all others and open this one
        const newState: { [key: string]: boolean } = {};
        Object.keys(prev).forEach(key => {
          newState[key] = false;
        });
        newState[monthKey] = true;
        return newState;
      }
    });
  };


  // SectionList render functions
  const renderTournament = ({ item }: { item: TournamentCore }) => {
    return (
      <View style={styles.tournamentCardWrapper}>
        <View pointerEvents={item.visNo ? 'auto' : 'none'}>
          <TournamentCard
            tournament={item}
            status={getTournamentStatus(item)}
            onPress={() => handleTournamentPress(item)}
            showDefaultToggle={false}
            showStatusBadge={true}
            compact={false}
          />
        </View>
        {!item.visNo && (
          <Pressable accessibilityRole="button" onPress={() => setEntryCard(item)}>
            <Text style={styles.drawNote}>Calendar only · View teams</Text>
          </Pressable>
        )}
      </View>
    );
  };

  const renderSectionHeader = ({ section }: { section: TournamentSection }) => {
    if (section.type === 'season') {
      return (
        <Pressable
          style={[
            styles.seasonHeader,
            section.expanded && styles.expandedSeasonHeader
          ]}
          onPress={() => toggleSeasonExpansion(section.seasonKey!)}
        >
          <View style={styles.seasonHeaderContent}>
            <Text style={styles.seasonHeaderText}>
              {section.title}
            </Text>
            <Text style={styles.tournamentCountText}>
              {section.tournamentCount} {section.tournamentCount === 1 ? 'tournament' : 'tournaments'}
            </Text>
          </View>

          <Text style={styles.expandIndicator}>
            {section.expanded ? '▼' : '▶'}
          </Text>
        </Pressable>
      );
    }

    if (section.type === 'month') {
      return (
        <Pressable
          style={[
            styles.monthHeader,
            section.expanded && styles.expandedMonthHeader
          ]}
          onPress={() => toggleMonthExpansion(section.monthKey!)}
        >
          <View style={styles.monthHeaderContent}>
            <Text style={styles.monthHeaderText}>
              {section.title}
            </Text>
            <Text style={styles.tournamentCountText}>
              {section.tournamentCount} {section.tournamentCount === 1 ? 'tournament' : 'tournaments'}
            </Text>
          </View>

          <Text style={styles.expandIndicator}>
            {section.expanded ? '▼' : '▶'}
          </Text>
        </Pressable>
      );
    }

    return null;
  };

  // Get categories with counts and filter out empty ones
  const getCategoriesWithCounts = () => {
    return availableCategories.map(category => {
      const count = tournaments.filter(tournament => {
        if (!tournament.dates?.startDate) return false;
        if (tournament.status && tournament.status.toLowerCase().includes('cancelled')) return false;

        return matchesTournamentCategory(tournament, category);
      }).length;

      return { category, count };
    }).filter(item => item.count > 0 || item.category === 'ALL'); // Keep ALL even if 0, filter others
  };

  const renderCategoryDropdown = () => {
    const categoriesWithCounts = getCategoriesWithCounts();
    const selectedCategory = categoriesWithCounts.find(item => item.category === selectedType);

    return (
      <View style={styles.filterRowContainer}>
        <TouchableOpacity
          style={styles.dropdownButton}
          onPress={() => setShowDropdown(!showDropdown)}
          accessibilityRole="button"
          accessibilityLabel={`Tournament category selector. Current selection: ${selectedCategory ? selectedCategory.category : 'Select Category'}`}
          accessibilityState={{ expanded: showDropdown }}
          accessibilityHint={showDropdown ? "Close category dropdown" : "Open category dropdown"}
        >
          <Text style={styles.dropdownButtonText}>
            {selectedCategory ? selectedCategory.category : 'Select Category'}
          </Text>
          <Text style={styles.dropdownArrow}>
            {showDropdown ? '▲' : '▼'}
          </Text>
        </TouchableOpacity>

        {showDropdown && (
          <View
            style={styles.dropdownList}
            accessible={true}
            accessibilityLabel="Category selection dropdown"
          >
            <ScrollView
              style={styles.dropdownScroll}
              showsVerticalScrollIndicator={false}
              nestedScrollEnabled={true}
            >
              {categoriesWithCounts.map((item) => (
                <TouchableOpacity
                  key={item.category}
                  style={[
                    styles.dropdownItem,
                    selectedType === item.category && styles.activeDropdownItem
                  ]}
                  onPress={() => {
                    setSelectedType(item.category);
                    setShowDropdown(false);
                  }}
                  accessibilityRole="button"
                  accessibilityLabel={`Select ${item.category} category with ${item.count} tournaments`}
                  accessibilityState={{ selected: selectedType === item.category }}
                >
                  <Text style={[
                    styles.dropdownItemText,
                    selectedType === item.category && styles.activeDropdownItemText
                  ]}>
                    {item.category} ({item.count})
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </View>
        )}
      </View>
    );
  };

  // Render LIVE tournaments section with header and styled container
  const renderLiveTournaments = () => {
    if (liveTournaments.length === 0) return null;

    return (
      <View style={styles.liveTournamentsWrapper}>
        {/* Live Tournaments Section Header */}
        <View style={[styles.sectionHeader, styles.liveSectionHeader]}>
          <View style={styles.liveIndicator} />
          <Text style={styles.liveSectionTitle}>Live Tournaments</Text>
        </View>

        <View style={styles.liveTournamentsSection}>
          {liveTournaments.length === 1 ? (
            <TournamentCard
              tournament={liveTournaments[0]}
              status={getTournamentStatus(liveTournaments[0])}
              onPress={() => handleTournamentPress(liveTournaments[0])}
              showDefaultToggle={false}
              showStatusBadge={true}
              compact={false}
            />
          ) : (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.liveCarouselContainer}
              style={styles.liveCarousel}
              nestedScrollEnabled={true}
            >
              {liveTournaments.map((tournament, _index) => (
                <View key={tournament.id} style={styles.liveCarouselItem}>
                  <TournamentCard
                    tournament={tournament}
                    status={getTournamentStatus(tournament)}
                    onPress={() => handleTournamentPress(tournament)}
                    showDefaultToggle={false}
                    showStatusBadge={true}
                    compact={true}
                  />
                </View>
              ))}
            </ScrollView>
          )}
        </View>
      </View>
    );
  };


  const renderStatusFilter = () => {
    const statuses: ('All' | 'SCHEDULED' | 'LIVE NOW' | 'COMPLETED')[] = ['All', 'SCHEDULED', 'LIVE NOW', 'COMPLETED'];

    const getStatusLabel = (status: string) => {
      switch (status) {
        case 'All': return 'All';
        case 'SCHEDULED': return 'SCHEDULED';
        case 'LIVE NOW': return 'LIVE';
        case 'COMPLETED': return 'COMPLETED';
        default: return status;
      }
    };

    return (
      <View style={styles.filterRowContainer}>
        <Text style={styles.filterRowLabel}>Status:</Text>
        <View style={styles.statusFilterButtons}>
          {statuses.map((status) => (
            <TouchableOpacity
              key={status}
              style={[
                styles.statusFilterButton,
                statusFilter === status && styles.activeStatusFilterButton
              ]}
              onPress={() => setStatusFilter(status)}
            >
              <Text style={[
                styles.statusFilterText,
                statusFilter === status && styles.activeStatusFilterText
              ]}>
                {getStatusLabel(status)}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>
    );
  };

  // US5 - Filter Panel: Render collapsible filter panel
  const renderFilterPanel = () => {
    if (!filterPanelOpen) return null;

    return (
      <View style={styles.filterPanel}>
        <View style={styles.filterPanelHeader}>
          <Text style={styles.filterPanelTitle}>Filter Tournaments</Text>
        </View>

        {/* Category Filter */}
        {renderCategoryDropdown()}

        {/* Status Filter */}
        {renderStatusFilter()}

        {/* Action Buttons */}
        <View style={styles.filterPanelActions}>
          <TouchableOpacity
            style={styles.resetButton}
            onPress={handleResetFilters}
          >
            <Icon name="refresh" size={18} color="#FF6B35" />
            <Text style={styles.resetButtonText}>Reset</Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={styles.saveCloseButton}
            onPress={handleSaveFilters}
          >
            <Icon name="check" size={18} color="#FFFFFF" />
            <Text style={styles.saveCloseButtonText}>Save & Close</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  const refreshButton = Platform.OS === 'web' && (
    <TouchableOpacity
      accessibilityRole="button"
      accessibilityLabel="Refresh tournaments"
      disabled={refreshing}
      onPress={onRefresh}
      style={styles.refreshButton}
    >
      <Text style={styles.refreshText}>{refreshing ? 'Refreshing…' : 'Refresh'}</Text>
    </TouchableOpacity>
  );

  // US1 & US3 + issue #34: Show loading skeleton during initial load AND during
  // static prerender / first client paint. Prerendering a full skeleton makes it
  // the LCP element (instant paint from per-route HTML) instead of waiting for
  // the JS boot + data fetch. `!hydrated` covers the SSR/first-render case with
  // identical server/client markup; post-hydration the `isLoading` gate behaves
  // exactly as before, so confirmed-empty still shows the empty state.
  if ((isLoading || !hydrated) && calendar.length === 0) {
    return (
      <View style={styles.container}>
        <NavigationHeader
          title="Tournament Selection"
          showBackButton={false}
          showStatusBar={false}
        />
        <TournamentLoadingSkeleton count={5} />
      </View>
    );
  }

  // US3: Show user-friendly error message
  if (hasError && loadingContext.error) {
    return (
      <View style={styles.container}>
        <NavigationHeader
          title="Tournament Selection"
          showBackButton={false}
          showStatusBar={false}
        />
        <View style={styles.centerContainer}>
          <Text style={styles.errorText}>{loadingContext.error.message}</Text>
          {loadingContext.error.canRetry && (
            <TouchableOpacity style={styles.retryButton} onPress={() => loadTournaments()}>
              <Text style={styles.retryButtonText}>Try Again</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <NavigationHeader
        title="Tournament Selection"
        showBackButton={false}
        showStatusBar={false}
      />

      {entryCard && <Modal visible onRequestClose={() => setEntryCard(null)}>
        <View style={styles.container}>
          <Pressable accessibilityRole="button" onPress={() => setEntryCard(null)} style={{ padding: 16 }}>
            <Text style={{ fontWeight: '700' }}>‹ Close · {entryCard.name}</Text>
          </Pressable>
          <ScrollView><TeamEntries draws={entryCard.entryDraws ?? []} /></ScrollView>
        </View>
      </Modal>}

      {/* US5 - Filter Panel: Render filter panel */}
      {renderFilterPanel()}

      {drawsUnavailable && !refreshFailed && (
        <Text accessibilityRole="alert" style={styles.errorText}>
          Some upcoming tournaments could not be loaded. Try Refresh.
        </Text>
      )}
      {refreshFailed && (
        <Text accessibilityRole="alert" style={styles.errorText}>
          Could not refresh tournaments. Showing the previous calendar.
        </Text>
      )}
      {/* US1: Show empty state when no tournaments found */}
      {calendar.length > 0 && !tournaments.length ? (
        <EmptyTournamentState
          message="No tournaments at these levels"
          description="Change the level, confederation or nation in Settings."
          action={<TouchableOpacity onPress={() => router.push('/settings')}>
            <Text style={styles.refreshText}>Open Settings</Text>
          </TouchableOpacity>}
        />
      ) : isListEmpty && tournamentSections.length === 0 ? (
        <EmptyTournamentState
          action={refreshButton}
          message="No tournaments found"
          description="There are no tournaments matching your current filters or date range."
        />
      ) : (
        <SectionList
          sections={[
            // Add sticky "All Tournaments" header as first section
            {
              id: 'all-tournaments-header',
              title: 'All Tournaments',
              type: 'header' as any,
              data: [],
              expanded: true,
              tournamentCount: 0
            },
            ...tournamentSections
          ]}
          keyExtractor={(item, index) => item.visNo || item.id || `tournament-${index}`}
          renderItem={renderTournament}
          renderSectionHeader={(info) => {
            if (info.section.id === 'all-tournaments-header') {
              return (
                <View style={[styles.sectionHeader, styles.allTournamentsSectionHeaderSticky]}>
                  <Icon name="format-list-bulleted" size={20} color="#1B365D" />
                  <Text style={styles.allTournamentsSectionTitle}>
                    {Platform.OS === 'web' && (selectedLevels.length < levels.length || zonal.length || national.length) ? 'Tournaments' : 'All Tournaments'}
                  </Text>
                  {refreshButton}
                </View>
              );
            }
            return renderSectionHeader(info);
          }}
          ListHeaderComponent={renderLiveTournaments}
          showsVerticalScrollIndicator={false}
          stickySectionHeadersEnabled={Platform.OS === 'ios'}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={['#FF6B35']}
              tintColor="#FF6B35"
            />
          }
          style={styles.sectionList}
          contentContainerStyle={styles.sectionListContent}
        />
      )}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFFFFF',
  },
  sectionList: {
    flex: 1,
    // Web-specific: ensure proper touch handling
    ...(Platform.OS === 'web' && {
      touchAction: 'auto',
    }),
  },
  sectionListContent: {
    paddingBottom: 32,
  },
  stickyFilters: {
    backgroundColor: '#FFFFFF',
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
    zIndex: 1000,
  },
  tournamentsSection: {
    flex: 1,
    position: 'relative',
  },
  contentWrapper: {
    flex: 1,
    paddingTop: 8,
  },
  listWrapper: {
    flex: 1,
    position: 'relative',
  },
  tournamentLoadingOverlay: {
    position: 'absolute',
    top: 20,
    right: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.9)',
    borderRadius: 20,
    padding: 8,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 4,
  },
  centerContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 32,
  },
  header: {
    paddingTop: 60,
    paddingBottom: 32,
    paddingHorizontal: 24,
    alignItems: 'center',
  },
  title: {
    fontSize: 32,
    fontWeight: 'bold',
    color: '#1B365D',
    textAlign: 'center',
    marginBottom: 8,
  },
  subtitle: {
    fontSize: 18,
    color: '#4A90A4',
    textAlign: 'center',
  },
  loadingText: {
    marginTop: 16,
    fontSize: 18,
    color: '#4A90A4',
    textAlign: 'center',
  },
  errorText: {
    fontSize: 24,
    color: '#1B365D',
    textAlign: 'center',
    fontWeight: 'bold',
    marginBottom: 8,
  },
  errorSubtext: {
    fontSize: 18,
    color: '#4A90A4',
    textAlign: 'center',
    marginBottom: 24,
  },
  retryButton: {
    backgroundColor: '#FF6B35',
    paddingHorizontal: 32,
    paddingVertical: 16,
    borderRadius: 12,
    minHeight: 44,
    justifyContent: 'center',
  },
  retryButtonText: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: 'bold',
    textAlign: 'center',
  },
  list: {
    flex: 1,
  },
  listContainer: {
    paddingHorizontal: 24,
    paddingBottom: 32,
  },
  tournamentCard: {
    backgroundColor: '#FFFFFF',
    padding: 16,
    marginBottom: 12,
    borderRadius: 12,
    shadowColor: '#1B365D',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.08,
    shadowRadius: 4,
    elevation: 4,
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
    minHeight: 24,
  },
  statusIndicator: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  statusText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: 'bold',
    letterSpacing: 0.5,
  },
  // Live indicator red dot
  liveIndicator: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#DC2626',
  },
  liveText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: 'bold',
  },
  tournamentName: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#1B365D',
    marginBottom: 6,
    lineHeight: 24,
  },
  locationContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 2,
  },
  tournamentLocation: {
    fontSize: 14,
    color: '#4A90A4',
    flex: 1,
  },
  countryFlag: {
    marginLeft: 8,
  },
  dateRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 4,
  },
  dateIcon: {
    marginRight: 6,
  },
  tournamentDate: {
    fontSize: 14,
    color: designTokens.neutrals.textSecondary,
    marginBottom: 12,
  },
  // Gender badge styles (like in match cards)
  genderBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#F3F4F6',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  genderSymbol: {
    fontSize: 14,
    fontWeight: 'bold',
  },
  menSymbol: {
    color: designTokens.linkTokens.default, // Blue for men
  },
  womenSymbol: {
    color: '#EC4899', // Pink for women
  },
  mixedSymbol: {
    color: '#8B5CF6', // Purple for mixed
  },
  tournamentPrize: {
    fontSize: 13,
    color: colors.success,
    fontWeight: '600',
    marginTop: 4,
  },
  tournamentParticipants: {
    fontSize: 12,
    color: designTokens.neutrals.textSecondary,
    fontWeight: '500',
    marginTop: 2,
  },
  tournamentVenue: {
    fontSize: 12,
    color: designTokens.neutrals.textSecondary,
    fontWeight: '500',
    marginTop: 2,
  },
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 8,
  },
  defaultSwitchContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  defaultSwitchLabel: {
    fontSize: 14,
    color: colors.textSecondary,
    fontWeight: '500',
  },
  defaultSwitch: {
    transform: [{ scaleX: 0.8 }, { scaleY: 0.8 }],
  },
  openButton: {
    backgroundColor: '#FF6B35',
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 20,
    minWidth: 80,
    alignItems: 'center',
  },
  openButtonText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: 'bold',
    letterSpacing: 0.5,
  },
  emptyState: {
    alignItems: 'center',
    paddingVertical: 48,
    paddingHorizontal: 24,
  },
  emptyText: {
    fontSize: 20,
    fontWeight: 'bold',
    color: '#1B365D',
    textAlign: 'center',
    marginBottom: 8,
  },
  emptySubtext: {
    fontSize: 16,
    color: '#4A90A4',
    textAlign: 'center',
  },
  // Dropdown Styles
  dropdownContainer: {
    paddingHorizontal: 24,
    marginBottom: 16,
    position: 'relative',
    zIndex: 1000,
  },
  dropdownButton: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  dropdownButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#1B365D',
    flex: 1,
  },
  dropdownArrow: {
    fontSize: 14,
    color: designTokens.neutrals.textSecondary,
    fontWeight: 'bold',
  },
  dropdownList: {
    position: 'absolute',
    top: '100%',
    left: 24,
    right: 24,
    backgroundColor: '#FFFFFF',
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 4,
    },
    shadowOpacity: 0.15,
    shadowRadius: 8,
    elevation: 8,
    maxHeight: 200,
    zIndex: 1001,
  },
  dropdownScroll: {
    maxHeight: 180, // Slightly less than dropdownList to account for padding
  },
  dropdownItem: {
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F3F4F6',
  },
  activeDropdownItem: {
    backgroundColor: '#F0F9FF',
  },
  dropdownItemText: {
    fontSize: 16,
    color: designTokens.neutrals.textPrimary,
  },
  activeDropdownItemText: {
    color: '#1B365D',
    fontWeight: '600',
  },
  monthNavigatorContainer: {
    paddingHorizontal: 24,
    marginBottom: 16,
  },
  monthNavigator: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#E5E7EB',
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  calendarIconButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#F3F4F6',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E5E7EB',
    marginRight: 16,
  },
  monthNavButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#F3F4F6',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#E5E7EB',
  },
  monthDisplayContainer: {
    alignItems: 'center',
    minWidth: 160,
    marginHorizontal: 16,
  },
  monthDisplayText: {
    fontSize: 18,
    fontWeight: 'bold',
    color: '#1B365D',
    marginBottom: 2,
    textAlign: 'center',
  },
  seasonsList: {
    flex: 1,
  },
  seasonHeader: {
    backgroundColor: colors.primary, // Dark Titanium
    paddingHorizontal: 16,
    paddingVertical: 16,
    marginTop: 20, // Restore original margin
    marginBottom: 0,
    borderBottomWidth: 2,
    borderBottomColor: colors.accent, // Gold border
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderRadius: 8,
    marginHorizontal: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 10, // Highest z-index for season headers
    zIndex: 10,
  },
  expandedSeasonHeader: {
    backgroundColor: colors.secondary, // Medium Titanium
    borderColor: colors.accent,
    shadowOpacity: 0.15,
  },
  seasonHeaderContent: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  seasonHeaderText: {
    fontSize: 18,
    fontWeight: '700',
    color: '#FFFFFF', // White text on dark background
  },
  seasonContent: {
    paddingLeft: 16,
    marginBottom: 8,
  },
  monthHeader: {
    backgroundColor: designTokens.neutrals.bgSurface,
    paddingHorizontal: 16,
    paddingVertical: 12,
    marginTop: 8, // Restore original margin
    marginBottom: 0,
    borderBottomWidth: 1,
    borderBottomColor: designTokens.neutrals.borderSubtle,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderRadius: 6,
    marginHorizontal: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 2,
    elevation: 2, // Lowest z-index for month headers
    zIndex: 2,
  },
  expandedMonthHeader: {
    backgroundColor: designTokens.neutrals.bgPage,
    borderColor: colors.secondary,
    shadowOpacity: 0.1,
  },
  monthHeaderContent: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  monthHeaderText: {
    fontSize: 15,
    fontWeight: '600',
    color: colors.textPrimary,
  },
  tournamentCountText: {
    fontSize: 13,
    color: designTokens.neutrals.textSecondary,
    fontWeight: '500',
    backgroundColor: '#F3F4F6',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    overflow: 'hidden',
  },
  expandIndicator: {
    fontSize: 14,
    fontWeight: '600',
    color: designTokens.neutrals.textSecondary,
    marginLeft: 8,
    minWidth: 20,
    textAlign: 'center',
  },
  tournamentsContainer: {
    marginBottom: 8,
  },
  tournamentCardWrapper: {
    // Pressable wrapper for tournament cards
  },
  // LIVE tournaments wrapper with background and shadow
  liveTournamentsWrapper: {
    backgroundColor: '#F0F8FF',
    marginHorizontal: 16,
    marginBottom: 8,
    borderRadius: 12,
    paddingVertical: 8,
    shadowColor: '#1F2937',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 2,
  },
  // Section Headers
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingVertical: 8,
    gap: 8,
  },
  liveSectionHeader: {
    backgroundColor: 'transparent',
  },
  allTournamentsSectionHeader: {
    backgroundColor: 'transparent',
    marginTop: 8,
  },
  allTournamentsSectionHeaderSticky: {
    backgroundColor: '#FAFBFC',
    borderBottomWidth: 0,
    shadowColor: '#1F2937',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
    elevation: 5, // Lower than season headers
    zIndex: 5,
  },
  // Section Titles
  liveSectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#DC2626',
    letterSpacing: 0.5,
  },
  drawNote: { fontSize: 13, color: '#475569', textAlign: 'center', marginBottom: 8 },
  refreshButton: { marginLeft: 'auto', paddingVertical: 8, paddingHorizontal: 6 },
  refreshText: { color: colors.primary, fontSize: 15, fontWeight: '600' },
  allTournamentsSectionTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: colors.primary,
    letterSpacing: 0.5,
  },
  // LIVE tournaments section styles
  liveTournamentsSection: {
    paddingHorizontal: 8,
    marginTop: 4,
    marginBottom: 4,
  },
  liveCarousel: {
    marginHorizontal: -12, // Offset the padding to allow edge-to-edge scrolling
  },
  liveCarouselContainer: {
    paddingHorizontal: 12,
  },
  liveCarouselItem: {
    width: 280, // Fixed width for consistency
    marginRight: 16,
  },
  // Filter Toggle Link Styles
  filterToggleSection: {
    paddingHorizontal: 24,
    marginBottom: 8,
    alignItems: 'center',
  },
  filterToggleLink: {
    fontSize: 16,
    fontWeight: '500',
    color: colors.accent,
    textDecorationLine: 'underline',
  },
  expandableFiltersPanel: {
    backgroundColor: '#FFFFFF',
    borderTopWidth: 1,
    borderTopColor: '#E9ECEF',
    paddingTop: 16,
    paddingBottom: 8,
  },
  // Filter Row Styles
  filterRowContainer: {
    paddingHorizontal: 24,
    marginBottom: 16,
  },
  filterRowLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: '#1B365D',
    marginBottom: 8,
  },
  // Period Selector Buttons
  periodSelectorButtons: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  periodButton: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.primary,
    backgroundColor: 'transparent',
    flex: 1,
    alignItems: 'center',
    minWidth: 0,
  },
  activePeriodButton: {
    backgroundColor: colors.primary,
  },
  periodButtonText: {
    color: colors.primary,
    fontWeight: '600',
    fontSize: 13,
  },
  activePeriodButtonText: {
    color: '#FFFFFF',
  },
  // Status Filter Buttons
  statusFilterButtons: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  statusFilterButton: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: '#4A90A4',
    backgroundColor: 'transparent',
    flex: 1,
    alignItems: 'center',
  },
  activeStatusFilterButton: {
    backgroundColor: '#4A90A4',
  },
  statusFilterText: {
    color: '#4A90A4',
    fontWeight: '600',
    fontSize: 12,
  },
  activeStatusFilterText: {
    color: '#FFFFFF',
  },
  // US5 - Filter Panel Styles
  filterPanel: {
    backgroundColor: '#FFFFFF',
    borderBottomWidth: 1,
    borderBottomColor: '#E5E7EB',
    paddingVertical: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 3,
  },
  filterPanelHeader: {
    paddingHorizontal: 24,
    marginBottom: 16,
  },
  filterPanelTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: '#1B365D',
  },
  filterPanelActions: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 24,
    marginTop: 16,
    gap: 12,
  },
  resetButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.accent,
    backgroundColor: 'transparent',
    gap: 8,
  },
  resetButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: colors.accent,
  },
  saveCloseButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 8,
    backgroundColor: colors.primary,
    gap: 8,
  },
  saveCloseButtonText: {
    fontSize: 16,
    fontWeight: '600',
    color: '#FFFFFF',
  },
});

export default TournamentSelectionScreen;
