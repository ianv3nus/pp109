import { useCallback, useState } from 'react';

/** El rojo de clip queda marcado hasta que se hace clic sobre el medidor. */
export function useClipLatch(clipNow: boolean): [boolean, () => void] {
  const [held, setHeld] = useState(false);
  if (clipNow && !held) setHeld(true);
  const reset = useCallback(() => setHeld(false), []);
  return [held || clipNow, reset];
}
