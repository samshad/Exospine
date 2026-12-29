import { useEffect, useRef } from 'react';
import { useNavigate } from 'react-router';

/**
 * Closes an editor dialog: back to the page behind it, or to `fallback` when it was opened by
 * address. Does nothing once the editor is off the screen: Back during a save has closed it
 * already, and a second step back would leave the page the person is on (#850).
 */
export function useEditorClose(background: string | null, fallback: string): () => void {
  const navigate = useNavigate();
  const left = useRef(false);
  useEffect(() => {
    left.current = false;
    return () => {
      left.current = true;
    };
  }, []);
  return () => {
    if (left.current) return;
    if (background !== null) void navigate(-1);
    else void navigate(fallback, { replace: true });
  };
}
