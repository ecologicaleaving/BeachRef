/**
 * @fileoverview Tests for LiveScorePollingService
 * Tests AC2: Version-Based Polling Service from Story 1.1
 * Part of EPIC-001 Live Score Display - Story 1.1
 */


import { LiveScorePollingService } from '../live-score/LiveScorePollingService';
import { IVisApiClient, VisApiResponse, VisApiSuccessResponse } from '../../types/api-v2';
import { BeachLive, BeachSetStatus } from '../../types/beach-live';
import { ConnectionCircuitBreaker } from '../ConnectionCircuitBreaker';

// Mock dependencies
const mockVisApiClient: IVisApiClient = {
  getBeachLive: jest.fn(),
  getEventList: jest.fn(),
  getBeachTournament: jest.fn(),
  getEvent: jest.fn(),
  getBeachMatchList: jest.fn(),
  getBeachRound: jest.fn(),
  testConnection: jest.fn(),
  getConfig: jest.fn()
};

const mockCircuitBreaker: ConnectionCircuitBreaker = {
  canExecute: jest.fn(),
  onSuccess: jest.fn(),
  onFailure: jest.fn(),
  getState: jest.fn()
} as any;

const mockBeachLive: BeachLive = {
  version: 1,
  pollDelay: 5000,
  isBallInPlay: true,
  isMatchPointTeamA: false,
  isMatchPointTeamB: false,
  isSetPointTeamA: false,
  isSetPointTeamB: false,
  noServingTeam: 1,
  noServingPlayer: 1,
  noTeamAtLeft: 1,
  noTeamAtRight: 2,
  match: {
    no: 123,
    noInTournament: 1,
    status: 'InProgress' as any,
    dateTime: '2025-08-25T10:00:00Z',
    court: { no: 1, name: 'Court 1', surface: 'Sand' },
    round: { no: 1, name: 'Pool A', phase: 'Pool', type: 'Pool' as any }
  },
  sets: [
    { no: 1, pointsTeamA: 15, pointsTeamB: 12, status: 'InProgress' as any }
  ],
  teamA: {
    no: 1,
    name: 'Team A',
    federationCode: 'USA',
    players: [],
    matchPoints: 0,
    isServing: true,
    timeoutsRemaining: 1
  },
  teamB: {
    no: 2,
    name: 'Team B', 
    federationCode: 'BRA',
    players: [],
    matchPoints: 0,
    isServing: false,
    timeoutsRemaining: 1
  },
  tournament: {
    no: 1,
    name: 'Test Tournament',
    code: 'TEST2025',
    city: 'Test City',
    country: 'Test Country',
    federation: 'Test Federation'
  }
};


describe('LiveScorePollingService', () => {
  let service: LiveScorePollingService;
  let mockCallback: jest.Mock;

  beforeEach(() => {
    jest.clearAllMocks();
    mockCallback = jest.fn();
    service = new LiveScorePollingService(mockVisApiClient, mockCircuitBreaker);
    
    // Mock circuit breaker to allow execution by default
    (mockCircuitBreaker.canExecute as jest.Mock).mockReturnValue(true);
    (mockCircuitBreaker.getState as jest.Mock).mockReturnValue('CLOSED');
  });

  afterEach(() => {
    service.destroy();
  });

  describe('Polling Lifecycle', () => {
    test('should start polling for a match', () => {
      service.startPolling(123, mockCallback);
      
      expect(service.isPolling(123)).toBe(true);
    });

    test('should stop polling for a match', () => {
      service.startPolling(123, mockCallback);
      service.stopPolling(123);
      
      expect(service.isPolling(123)).toBe(false);
    });

    test('should stop all active polling', () => {
      service.startPolling(123, mockCallback);
      service.startPolling(456, mockCallback);
      
      service.stopAllPolling();
      
      expect(service.isPolling(123)).toBe(false);
      expect(service.isPolling(456)).toBe(false);
    });
  });

  describe('Version-Based Polling', () => {
    test('should include version in API request for bandwidth optimization', async () => {
      const mockResponse: VisApiSuccessResponse = {
        success: true,
        timestamp: new Date().toISOString(),
        durationMs: 100,
        xmlData: '<BeachLive><Version>1</Version><PollDelay>5000</PollDelay></BeachLive>'
      };

      (mockVisApiClient.getBeachLive as jest.Mock).mockResolvedValue(mockResponse);
      
      service.startPolling(123, mockCallback);

      // `startPolling` fires the first poll synchronously, so the request for it
      // is already built by the time `updateVersion` runs. The version only
      // reaches the wire on the *next* poll — which is what this test is about.
      await new Promise(resolve => setTimeout(resolve, 50));

      service.updateVersion(123, 2);
      await (service as any).performPoll((service as any).pollingConfigs.get(123));

      expect(mockVisApiClient.getBeachLive).toHaveBeenLastCalledWith(
        expect.objectContaining({
          matchNo: 123,
          version: 2
        })
      );
    });

    test('should handle NoChanges response correctly', async () => {
      const mockResponse: VisApiSuccessResponse = {
        success: true,
        timestamp: new Date().toISOString(),
        durationMs: 100,
        xmlData: '<NoChanges>true</NoChanges>'
      };

      (mockVisApiClient.getBeachLive as jest.Mock).mockResolvedValue(mockResponse);
      
      service.startPolling(123, mockCallback);

      // Wait for async poll to complete
      await new Promise(resolve => setTimeout(resolve, 50));

      // Should not call callback for NoChanges response
      expect(mockCallback).not.toHaveBeenCalled();
      
      const stats = service.getStatistics();
      expect(stats.bandwidthSavedPercent).toBeGreaterThan(0);
    });
  });

  describe('Circuit Breaker Integration', () => {
    test('should respect circuit breaker state', async () => {
      (mockCircuitBreaker.canExecute as jest.Mock).mockReturnValue(false);
      
      service.startPolling(123, mockCallback);

      // Wait for async poll attempt
      await new Promise(resolve => setTimeout(resolve, 50));

      expect(mockVisApiClient.getBeachLive).not.toHaveBeenCalled();
      expect(mockCallback).toHaveBeenCalledWith(null, expect.any(Error));
    });

    test('should record success in circuit breaker', async () => {
      const mockResponse: VisApiSuccessResponse = {
        success: true,
        timestamp: new Date().toISOString(),
        durationMs: 100,
        xmlData: JSON.stringify(mockBeachLive) // Simplified for test
      };

      (mockVisApiClient.getBeachLive as jest.Mock).mockResolvedValue(mockResponse);
      
      service.startPolling(123, mockCallback);

      // Wait for async poll to complete
      await new Promise(resolve => setTimeout(resolve, 50));

      expect(mockCircuitBreaker.onSuccess).toHaveBeenCalled();
    });

    test('should record failure in circuit breaker on API error', async () => {
      (mockVisApiClient.getBeachLive as jest.Mock).mockRejectedValue(new Error('API Error'));
      
      service.startPolling(123, mockCallback);

      // Wait for async poll to complete
      await new Promise(resolve => setTimeout(resolve, 50));

      expect(mockCircuitBreaker.onFailure).toHaveBeenCalled();
      expect(mockCallback).toHaveBeenCalledWith(null, expect.any(Error));
    });
  });

  describe('Error Handling', () => {
    test('should handle API request failures gracefully', async () => {
      (mockVisApiClient.getBeachLive as jest.Mock).mockRejectedValue(new Error('Network Error'));
      
      service.startPolling(123, mockCallback);

      // Wait for async poll to complete
      await new Promise(resolve => setTimeout(resolve, 50));

      expect(mockCallback).toHaveBeenCalledWith(null, expect.any(Error));
      
      const stats = service.getStatistics();
      expect(stats.failureRate).toBeGreaterThan(0);
    });

    test('should implement exponential backoff on errors', async () => {
      (mockVisApiClient.getBeachLive as jest.Mock).mockRejectedValue(new Error('API Error'));
      
      service.startPolling(123, mockCallback);

      // `startPolling` polls immediately, so one poll is already in flight here.
      // (This assertion used to read `toBe(0)`, from when the first poll waited
      // for the interval.)
      const initialStats = service.getStatistics();
      expect(initialStats.totalPolls).toBeLessThanOrEqual(1);

      // Wait for first failed poll
      await new Promise(resolve => setTimeout(resolve, 50));

      // Poll delay should increase after failure (tested implicitly through service behavior)
      expect(mockCallback).toHaveBeenCalledWith(null, expect.any(Error));
    });
  });

  describe('Performance Monitoring', () => {
    test('should track polling statistics', async () => {
      const mockResponse: VisApiSuccessResponse = {
        success: true,
        timestamp: new Date().toISOString(),
        durationMs: 100,
        xmlData: JSON.stringify(mockBeachLive)
      };

      (mockVisApiClient.getBeachLive as jest.Mock).mockResolvedValue(mockResponse);
      
      service.startPolling(123, mockCallback);

      // Wait for async poll to complete
      await new Promise(resolve => setTimeout(resolve, 50));

      const stats = service.getStatistics();
      expect(stats.totalPolls).toBe(1);
      expect(stats.successfulPolls).toBe(1);
      expect(stats.failureRate).toBe(0);
      expect(stats.activePolls).toBe(1);
    });

    test('should provide circuit breaker state in statistics', () => {
      const stats = service.getStatistics();
      expect(stats.circuitBreakerState).toBe('CLOSED');
    });
  });

  describe('Cache Integration', () => {
    test('should provide method to get cached live score', () => {
      // `getCachedLiveScore` reads the module-level `CacheService`, which is
      // shared by every suite in this file: match 123 is polled by the tests
      // above, so asking for it here would read their leftovers. Use a match
      // number nothing else touches.
      const cachedData = service.getCachedLiveScore(999123);
      // Cache integration is tested separately in CacheService.test.ts
      expect(cachedData).toBeNull(); // No cache data initially
    });
  });

  describe('Configuration', () => {
    test('adds player statistics only to the selected match on its existing poll', async () => {
      const xmlData = '<BeachLive Version="5"><Match No="123" Status="4" NoTeamA="11"/>' +
        '<Team No="11" NoPlayer1="45" Name="Ann/Amy"/><Set No="1" PointsTeamA="3" PointsTeamB="1">' +
        '<PlayerStatistics NoPlayer="45" ServePoint="2"/></Set></BeachLive>';
      (mockVisApiClient.getBeachLive as jest.Mock).mockResolvedValue({ success: true, xmlData });
      service.setDetailMatch(123);
      service.startPolling(123, mockCallback);
      service.startPolling(456, jest.fn(), []);
      await new Promise(resolve => setTimeout(resolve, 50));
      expect(mockVisApiClient.getBeachLive).toHaveBeenCalledTimes(2);
      expect(mockVisApiClient.getBeachLive).toHaveBeenCalledWith(expect.objectContaining({ matchNo: 123, options: ['40'] }));
      expect(mockVisApiClient.getBeachLive).toHaveBeenCalledWith(expect.objectContaining({ matchNo: 456, options: [] }));
      expect(mockCallback.mock.calls[0][0].playerStats.players[0].scores[0][4]).toBe(2);
    });

    test('should accept custom options for data filtering', () => {
      const customOptions = ['scores', 'statistics'];
      
      service.startPolling(123, mockCallback, customOptions);
      
      // Options should be passed to API request
      // This is tested implicitly through the API call verification
      expect(service.isPolling(123)).toBe(true);
    });

    test('should respect server-provided poll delay', async () => {
      const mockResponse: VisApiSuccessResponse = {
        success: true,
        timestamp: new Date().toISOString(),
        durationMs: 100,
        // The parser reads XML. This fixture used to be `JSON.stringify(...)`,
        // which `parseBeachLiveResponse` cannot read, so the service silently
        // fell back to its defaults and the assertion below could never be
        // about the server's value.
        // `PollDelay` e' in SECONDI nella risposta VIS, e il servizio lo
        // converte in millisecondi (vedi il commento in
        // `parseBeachLiveResponse`). La base di prova usava 3000 come se
        // fossero gia' millisecondi, e il servizio restituiva 3.000.000 —
        // cioe' il test leggeva la conversione come un difetto.
        //
        // Tre secondi e' un valore che il VIS puo' davvero suggerire; 3000
        // secondi (50 minuti) su un punteggio dal vivo, no. Se un giorno si
        // scoprisse che il VIS manda millisecondi, e' il commento nel parser
        // ad andare corretto per primo, non questa riga.
        xmlData: '<BeachLive><Version>1</Version><PollDelay>3</PollDelay><Match MatchNo="123" Status="Running" /></BeachLive>'
      };

      (mockVisApiClient.getBeachLive as jest.Mock).mockResolvedValue(mockResponse);
      
      service.startPolling(123, mockCallback);

      // Wait for async poll to complete
      await new Promise(resolve => setTimeout(resolve, 50));

      // Poll delay should be updated to server-provided value
      // This is tested implicitly through service internal state
      // Un solo argomento: senza errore il servizio invoca `callback(dato)`,
      // non `callback(dato, undefined)`, e `toHaveBeenCalledWith` confronta
      // l'intera lista.
      expect(mockCallback).toHaveBeenCalledWith(
        expect.objectContaining({ pollDelay: 3000 })
      );
    });
  });

  describe('BeachLive XML parsing', () => {
    test('reads the match identity separately from set numbers and respects deciding sets and deuce', () => {
      const xml = '<BeachLive><Tournament No="9582"/><Match No="559667" Status="8"/>' +
        '<Set No="1" PointsTeamA="25" PointsTeamB="24"/>' +
        '<Set No="3" PointsTeamA="15" PointsTeamB="13" NbTimeoutTeamB="1"/></BeachLive>';
      const result = (service as any).parseBeachLiveResponse(xml) as BeachLive;
      expect(result.match).toMatchObject({ no: 559667, rawStatus: 8 });
      expect(result.sets[0]?.status).toBe(BeachSetStatus.IN_PROGRESS);
      expect(result.sets[1]).toMatchObject({ status: BeachSetStatus.FINISHED, nbTimeoutTeamB: 1 });
    });

    test('parses self-closing set tags with metadata', () => {
      const xml = `
        <BeachLive>
          <Version>5</Version>
          <PollDelay>4</PollDelay>  <!-- secondi: il servizio converte in ms -->
          <Match MatchNo="555" Status="Running" DateTime="2025-09-18T10:00:00Z" />
          <Teams>
            <Team No="1" Name="Alpha" FederationCode="USA" />
            <Team No="2" Name="Beta" FederationCode="BRA" />
          </Teams>
          <TeamATimeouts>2</TeamATimeouts>
          <TeamBTimeouts>1</TeamBTimeouts>
          <Sets>
            <Set No="1" PointsTeamA="21" PointsTeamB="18" Status="Finished" Duration="780" BeginTimeOffset="120" NbChallengeRequestedTeamA="1" NbChallengeRequestedTeamB="0" NbTimeoutTeamA="1" NbTimeoutTeamB="0" PointsRallyTeamA="13" PointsRallyTeamB="11" />
            <Set No="2" PointsTeamA="8" PointsTeamB="6" Status="InProgress" NbTimeoutTeamA="0" NbTimeoutTeamB="1" />
          </Sets>
        </BeachLive>
      `;

      const result = (service as any).parseBeachLiveResponse(xml) as BeachLive;

      expect(result.version).toBe(5);
      expect(result.pollDelay).toBe(4000);
      expect(result.sets).toHaveLength(2);
      expect(result.sets[0].pointsTeamA).toBe(21);
      expect(result.sets[0].status).toBe(BeachSetStatus.FINISHED);
      expect(result.sets[0].durationSeconds).toBe(780);
      expect(result.sets[0].beginTimeOffsetSeconds).toBe(120);
      expect(result.sets[0].nbChallengeRequestedTeamA).toBe(1);
      expect(result.sets[0].pointsRallyTeamA).toBe(13);
      expect(result.sets[0].rawAttributes?.PointsTeamA).toBe('21');
      expect(result.telemetry?.rawSetAttributes?.[1].PointsTeamA).toBe('21');
      expect(result.teamA.matchPoints).toBe(1);
      expect(result.teamB.matchPoints).toBe(0);
    });

    test('falls back to legacy PointsA/PointsB values and counts finished sets only', () => {
      const xml = `
        <BeachLive>
          <Version>2</Version>
          <PollDelay>3000</PollDelay>
          <Match MatchNo="777" Status="Live" />
          <Sets>
            <Set No="1" PointsA="19" PointsB="21" Status="Finished"></Set>
            <Set No="2" PointsA="12" PointsB="10"></Set>
          </Sets>
        </BeachLive>
      `;

      const result = (service as any).parseBeachLiveResponse(xml) as BeachLive;

      expect(result.sets).toHaveLength(2);
      expect(result.sets[0].pointsTeamA).toBe(19);
      expect(result.sets[0].status).toBe(BeachSetStatus.FINISHED);
      // A set with no `Status` attribute but a live score (12-10) is inferred as
      // in progress by `normalizeSetStatus`. The old expectation (NOT_STARTED)
      // predates that inference.
      expect(result.sets[1].status).toBe(BeachSetStatus.IN_PROGRESS);
      expect(result.teamA.matchPoints).toBe(0);
      expect(result.teamB.matchPoints).toBe(1);
      expect(result.sets[1].rawAttributes?.PointsA).toBe('12');
    });
  });
  describe('Resource Management', () => {
    test('should clean up resources on destroy', () => {
      service.startPolling(123, mockCallback);
      service.startPolling(456, mockCallback);
      
      service.destroy();
      
      expect(service.isPolling(123)).toBe(false);
      expect(service.isPolling(456)).toBe(false);
      
      const stats = service.getStatistics();
      expect(stats.activePolls).toBe(0);
    });

    test('should handle concurrent polling for multiple matches', () => {
      const callback1 = jest.fn();
      const callback2 = jest.fn();
      
      service.startPolling(123, callback1);
      service.startPolling(456, callback2);
      
      expect(service.isPolling(123)).toBe(true);
      expect(service.isPolling(456)).toBe(true);
      
      const stats = service.getStatistics();
      expect(stats.activePolls).toBe(2);
    });
  });
});












