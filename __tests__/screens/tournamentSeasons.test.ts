import React from 'react';
import { act, fireEvent, render, waitFor } from '@testing-library/react-native';
import { Platform, RefreshControl } from 'react-native';
import TournamentSelectionScreen from '../../screens/TournamentSelectionScreen';
import { VisApiClient } from '../../services/api/VisApiClient';

jest.mock('../../hooks/useEventStatuses', () => ({ useEventStatuses: () => () => 'SCHEDULED' }));
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock('../../components/navigation/NavigationHeader', () => () => null);
jest.mock('../../components/Icons/MaterialCommunityIcons', () => ({ Icon: () => null }));
jest.mock('../../components/tournament/TournamentLoadingSkeleton', () => ({
  TournamentLoadingSkeleton: () => null,
}));
jest.mock('../../components/entities/Tournament', () => ({
  TournamentCard: ({ tournament }: { tournament: { name: string; tournamentType: string } }) => {
    const React = jest.requireActual('react');
    const { Text } = jest.requireActual('react-native');
    return React.createElement(Text, { accessibilityLabel: tournament.tournamentType }, tournament.name);
  },
}));
jest.mock('../../services/api/VisApiClient', () => ({ VisApiClient: jest.fn() }));

const originalPlatform = Platform.OS;
const getEventList = jest.fn();
const getBeachTournamentList = jest.fn();
const getBeachTournament = jest.fn();
const eventsXml = `<Events>
  <Event No="1" Name="BPT Current" StartDate="2026-11-01" EndDate="2026-11-03" />
  <Event No="2" Name="BPT Dubai 2027" StartDate="2027-01-10" EndDate="2027-01-15" />
  <Event No="3" Name="BPT Future 2028" StartDate="2028-02-10" EndDate="2028-02-15" />
  <Event No="4" Name="BPT Invalid" StartDate="invalid-date" EndDate="invalid-date" />
  <Event No="5" Name="BPT Old" StartDate="2000-01-10" EndDate="2000-01-15" />
</Events>`;

beforeEach(() => {
  // Exercise the webapp branch, which does not use native sticky headers.
  Platform.OS = 'web';
  jest.useFakeTimers();
  jest.setSystemTime(new Date('2026-11-08T12:00:00Z'));
  getEventList.mockReset().mockResolvedValue({ success: true, xmlData: eventsXml });
  getBeachTournamentList.mockReset().mockResolvedValue({ success: true, xmlData: '<BeachTournaments />' });
  getBeachTournament.mockReset().mockResolvedValue({ success: false });
  (VisApiClient as jest.Mock).mockImplementation(() => ({ getEventList, getBeachTournamentList, getBeachTournament }));
});

afterEach(() => {
  Platform.OS = originalPlatform;
  jest.clearAllTimers();
  jest.useRealTimers();
});

it('shows future seasons in descending order before the calendar year changes', async () => {
  const screen = render(React.createElement(TournamentSelectionScreen));
  await waitFor(() => expect(screen.getByText('Season 2027')).toBeTruthy());
  expect(screen.getAllByText(/^Season /).map(node => node.props.children))
    .toEqual(['Season 2028', 'Season 2027', 'Season 2026']);
  expect(screen.queryByText('Season NaN')).toBeNull();
  expect(screen.queryByText('Season 2000')).toBeNull();
  fireEvent.press(screen.getByText('Season 2027'));
  fireEvent.press(screen.getByText('January'));
  expect(screen.getByText('BPT Dubai 2027')).toBeTruthy();
  fireEvent.press(screen.getByText('Season 2028'));
  fireEvent.press(screen.getByText('February'));
  expect(screen.getByText('BPT Future 2028')).toBeTruthy();
  screen.unmount();
});

it('keeps future seasons available after refreshing', async () => {
  getEventList.mockImplementation(async request => ({
    success: true,
    xmlData: request.endDate ? '<Events />' : eventsXml,
  }));
  const screen = render(React.createElement(TournamentSelectionScreen));
  await waitFor(() => expect(getEventList).toHaveBeenCalledTimes(1));
  await act(async () => {
    await screen.UNSAFE_getByType(RefreshControl).props.onRefresh();
  });
  expect(getEventList).toHaveBeenCalledTimes(2);
  expect(getEventList.mock.calls[1]?.[0]).toEqual(getEventList.mock.calls[0]?.[0]);
  expect(screen.getByText('Season 2027')).toBeTruthy();
  screen.unmount();
});

it('retries without narrowing the request to the current calendar year', async () => {
  getEventList.mockRejectedValueOnce(new Error('Network request failed'));
  const screen = render(React.createElement(TournamentSelectionScreen));
  await waitFor(() => expect(screen.getByText('Try Again')).toBeTruthy());
  fireEvent.press(screen.getByText('Try Again'));
  await waitFor(() => expect(getEventList).toHaveBeenCalledTimes(2));
  expect(getEventList.mock.calls[1]?.[0]).toEqual(getEventList.mock.calls[0]?.[0]);
  await waitFor(() => expect(screen.getByText('Season 2027')).toBeTruthy());
  screen.unmount();
});

it('expands the current season and month when the calendar reaches a formerly excluded year', async () => {
  jest.setSystemTime(new Date('2027-01-08T12:00:00Z'));
  const screen = render(React.createElement(TournamentSelectionScreen));
  await waitFor(() => expect(screen.getByText('BPT Dubai 2027')).toBeTruthy());
  screen.unmount();
});

it('refreshes a web tab with newly published events and keeps them offline', async () => {
  const screen = render(React.createElement(TournamentSelectionScreen));
  await waitFor(() => expect(screen.getByText('BPT Current')).toBeTruthy());
  const refresh = () => fireEvent.press(screen.getByLabelText('Refresh tournaments'));
  const added = '<Event No="1905" Name="Beach Elite Itapema" StartDate="2026-12-09" EndDate="2026-12-13" />';
  getEventList.mockResolvedValueOnce({ success: true, xmlData: eventsXml.replace('</Events>', added + '</Events>') });
  refresh();
  await waitFor(() => expect(screen.getByText('December')).toBeTruthy());
  fireEvent.press(screen.getByText('December'));
  await waitFor(() => expect(screen.getByText('Beach Elite Itapema')).toBeTruthy());
  expect(screen.getByLabelText('BPT ELITE')).toBeTruthy();
  expect(getEventList).toHaveBeenLastCalledWith({});
  getEventList.mockRejectedValueOnce(new Error('Offline'));
  refresh();
  await waitFor(() => expect(screen.getByText(/Showing the previous calendar/)).toBeTruthy());
  expect(screen.getByText('Beach Elite Itapema')).toBeTruthy();
  expect(getBeachTournament).not.toHaveBeenCalled();
  screen.unmount();
});

const drawsXml = `<BeachTournaments>
  <BeachTournament No="9584" NoEvent="2" Name="BPT Dubai 2027" StartDate="2027-01-10" Gender="0" />
  <BeachTournament No="9647" NoEvent="" Code="MBEHAM27" Gender="0" Name="Beach Elite - Hamburg" StartDate="2027-08-04" EndDateMainDraw="2027-08-08" CountryCode="DE" />
  <BeachTournament No="9648" NoEvent="" Code="WBEHAM27" Gender="1" Name="Beach Elite - Hamburg" StartDate="2027-08-04" EndDateMainDraw="2027-08-08" CountryCode="DE" />
</BeachTournaments>`;

it('shows unlinked draws once and keeps them when the draw feed is offline', async () => {
  getBeachTournamentList.mockResolvedValueOnce({ success: true, xmlData: drawsXml });
  const screen = render(React.createElement(TournamentSelectionScreen));
  fireEvent.press(await screen.findByText('Season 2027'));
  fireEvent.press(screen.getByText('August'));
  expect(screen.getAllByText('Beach Elite - Hamburg')).toHaveLength(1);
  expect(screen.getByText('2 tournaments')).toBeTruthy();
  expect(screen.getByText(/Calendar only/)).toBeTruthy();
  getBeachTournamentList.mockRejectedValueOnce(new Error('Offline'));
  fireEvent.press(screen.getByLabelText('Refresh tournaments'));
  await screen.findByText(/Showing the previous calendar/);
  expect(screen.getByText('Beach Elite - Hamburg')).toBeTruthy();
  screen.unmount();
});

it('loads events even if the draw service fails and retries on refresh', async () => {
  getBeachTournamentList.mockResolvedValueOnce({ success: false });
  const screen = render(React.createElement(TournamentSelectionScreen));
  await screen.findByText(/Some upcoming tournaments/);
  expect(screen.getByText('BPT Current')).toBeTruthy();
  getBeachTournamentList.mockResolvedValueOnce({ success: true, xmlData: drawsXml });
  fireEvent.press(screen.getByLabelText('Refresh tournaments'));
  await screen.findByText('2 tournaments');
  expect(screen.queryByText(/Some upcoming tournaments/)).toBeNull();
  screen.unmount();
});

it('applies level settings to events and unlinked draws without reloading VIS', async () => {
  const { saveLevels } = require('../../hooks/useTournamentLevels');
  const { defaults, levels } = require('../../utils/tournamentLevels');
  getBeachTournamentList.mockResolvedValueOnce({ success: true, xmlData: `<BeachTournaments>
    <BeachTournament No="10" NoEvent="1" Type="15" OrganizerCode="AVC" Name="Domestic" StartDate="2026-11-01" />
    <BeachTournament No="11" NoEvent="" Type="12" Name="CSVP Open" Gender="0" StartDate="2026-11-12" />
    <BeachTournament No="12" NoEvent="" Type="34" Name="Zone finals" Gender="0" StartDate="2026-11-13" />
  </BeachTournaments>` });
  const screen = render(React.createElement(TournamentSelectionScreen));
  await screen.findByText('CSVP Open');
  expect(screen.queryByText('BPT Current')).toBeNull();
  expect(screen.queryByText('Zone finals')).toBeNull();
  act(() => saveLevels(levels));
  expect(screen.getAllByText('3 tournaments').length).toBeGreaterThan(0);
  expect(screen.getByText('Zone finals')).toBeTruthy();
  act(() => saveLevels(['national']));
  expect(screen.getByText('BPT Current')).toBeTruthy();
  expect(screen.queryByText('Season 2027')).toBeNull();
  expect(screen.queryByText('CSVP Open')).toBeNull();
  expect(getEventList).toHaveBeenCalledTimes(1);
  act(() => saveLevels(defaults));
  screen.unmount();
});
