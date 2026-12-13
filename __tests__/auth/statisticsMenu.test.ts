import React from 'react';
import { cleanupAsync, fireEvent, renderAsync, screen } from '@testing-library/react-native';
import { router } from 'expo-router';
import RefereeStatsLab from '../../app/referee-stats-lab';

jest.mock('expo-router', () => ({ router: { canGoBack: jest.fn(), back: jest.fn(), replace: jest.fn() } }));
jest.mock('../../components/navigation/NavigationHeader', () => ({
  NavigationHeader: ({ rightComponent }: { rightComponent: React.ReactNode }) => rightComponent,
}));
jest.mock('../../services/auth/AccessService', () => ({
  statoAccesso: async () => ({ stato: 'anonimo' }),
}));

afterEach(cleanupAsync);

it.each([true, false])('provides a way out before sign in, history available: %s', async hasHistory => {
  jest.clearAllMocks();
  (router.canGoBack as jest.Mock).mockReturnValue(hasHistory);
  await renderAsync(React.createElement(RefereeStatsLab));
  expect(await screen.findByText('Sign in required')).toBeTruthy();
  fireEvent.press(screen.getByText('Back'));
  if (hasHistory) expect(router.back).toHaveBeenCalled();
  else expect(router.replace).toHaveBeenCalledWith('/tournament-selection');
});
