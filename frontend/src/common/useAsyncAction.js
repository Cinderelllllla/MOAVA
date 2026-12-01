import { useCallback, useRef, useState } from 'react';

export default function useAsyncAction() {
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  const runAction = useCallback(async action => {
    if (busyRef.current) return undefined;
    busyRef.current = true;
    setBusy(true);
    try {
      return await action();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }, []);

  return { busy, runAction };
}
