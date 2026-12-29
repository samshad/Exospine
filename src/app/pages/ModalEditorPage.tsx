import { backgroundKeyOf, backgroundOf } from '@/shared/lib/modal-route';
import { type JSX, Suspense } from 'react';
import { useLocation } from 'react-router';

import { BackgroundPage } from '../router/background-page';
import { useEditorClose } from './use-editor-close';

/** An editor dialog over the page the user was on, or over `fallback` when opened by address. */
export function ModalEditorPage({
  fallback,
  render,
}: {
  fallback: string;
  render: (onClose: () => void) => JSX.Element;
}) {
  const location = useLocation();
  const background = backgroundOf(location.state);
  const close = useEditorClose(background, fallback);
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
