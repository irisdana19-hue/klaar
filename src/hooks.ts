import { useEffect, useState } from 'preact/hooks';

/** true als de media-query klopt (bv. groot scherm). */
export function useMedia(query: string): boolean {
  const [ja, setJa] = useState(() => matchMedia(query).matches);
  useEffect(() => {
    const m = matchMedia(query);
    const opWijzig = () => setJa(m.matches);
    m.addEventListener('change', opWijzig);
    return () => m.removeEventListener('change', opWijzig);
  }, [query]);
  return ja;
}
