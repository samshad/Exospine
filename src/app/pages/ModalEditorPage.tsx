import { backgroundKeyOf, backgroundOf } from '@/shared/lib/modal-route';
import { type JSX, Suspense } from 'react';
import { useLocation, useNavigate } from 'react-router';

import { BackgroundPage } from '../router/background-page';

/** An editor dialog over the page the user was on, or over `fallback` when opened by address. */
export function ModalEditorPage({
  fallback,
  render,
}: {
  fallback: string;
  render: (onClose: () => void) => JSX.Element;
}) {
  const location = useLocation();
  const navigate = useNavigate();
  const background = backgroundOf(location.state);
  const close = () => {
    if (background !== null) void navigate(-1);
    else void navigate(fallback, { replace: true });
  };
  return (
    <>
      <BackgroundPage
        path={background ?? fallback}
        backgroundKey={backgroundKeyOf(location.state)}
      />
      <Suspense fallback={null}>{render(close)}</Suspense>
    </>
  );
}
