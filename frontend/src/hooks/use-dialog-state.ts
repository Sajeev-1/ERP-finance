import { useState } from 'react';

/**
 * Form state for a dialog that must start fresh every time it opens.
 * `reset()` re-runs `init` with the current props, so an edit dialog shows the
 * latest record and a "New …" dialog does not keep the previous entry.
 */
export function useResettableState<T>(init: () => T) {
  const [state, setState] = useState(init);
  const reset = () => setState(init());
  return [state, setState, reset] as const;
}
