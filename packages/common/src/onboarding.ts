export const ONBOARDING_STEP_NAMES = ['welcome', 'choosePath', 'connectModel', 'configure', 'extensions', 'openProject', 'finish'] as const;

export type OnboardingPath = 'aider' | 'agent';

export type OnboardingAction =
  | { type: 'start' }
  | { type: 'step'; step: number; direction: 'forward' | 'back' }
  | { type: 'path'; path: OnboardingPath }
  | { type: 'providerAdded'; provider: string; verified?: boolean }
  | { type: 'providerSkipped' };
