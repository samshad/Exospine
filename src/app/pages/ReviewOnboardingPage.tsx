import { useLocation, useNavigate } from 'react-router';

import { SaveBanner } from '../layouts/SaveBanner';
import { OnboardingPage } from './OnboardingPage';

/** The /onboarding address once onboarding is finished: "Done" goes back. */
export function ReviewOnboardingPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const goBack = () => {
    // "default" means this page was the first one opened, so there is nothing to go back to.
    if (location.key === 'default') void navigate('/');
    else void navigate(-1);
  };
  return (
    <>
      <SaveBanner />
      <OnboardingPage mode="review" onDone={goBack} />
    </>
  );
}
