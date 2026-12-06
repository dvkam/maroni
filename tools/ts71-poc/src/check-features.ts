import {
  featureName as stakingFeature,
  steps as stakingSteps,
} from "../../../apps/desktop-e2e/src/features/staking.feature";
import { featureName as onboardingFeature } from "../../../apps/desktop-e2e/src/features/onboarding.feature";

export const summary = {
  stakingFeature,
  stakingStepCount: stakingSteps.length,
  onboardingFeature,
};
