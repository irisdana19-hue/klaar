import { useEffect, useState } from 'preact/hooks';

// Heel kleine router: alleen "/" (leerling) en "/coach".
export function navigeer(pad: string) {
  if (location.pathname !== pad) {
    history.pushState(null, '', pad);
    dispatchEvent(new PopStateEvent('popstate'));
  }
}

export function usePad(): string {
  const [pad, setPad] = useState(location.pathname);
  useEffect(() => {
    const opPop = () => setPad(location.pathname);
    addEventListener('popstate', opPop);
    return () => removeEventListener('popstate', opPop);
  }, []);
  return pad;
}
