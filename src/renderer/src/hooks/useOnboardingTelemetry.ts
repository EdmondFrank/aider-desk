import { useCallback, useEffect, useRef } from 'react';

import type { OnboardingAction } from '@common/onboarding';

import { useApi } from '@/contexts/ApiContext';

export const useOnboardingTelemetry = (enabled: boolean) => {
  const api = useApi();
  const pending = useRef(Promise.resolve());

  const track = useCallback(
    (action: OnboardingAction) => {
      if (enabled) {
        pending.current = pending.current.then(() => api.trackOnboarding(action)).catch(() => undefined);
      }
      return pending.current;
    },
    [api, enabled],
  );

  useEffect(() => {
    void track({ type: 'start' });
  }, [track]);

  return track;
};
