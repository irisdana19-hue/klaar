import { useCallback, useEffect, useState } from 'preact/hooks';
import { ik, leesSessie, NietAangemeld, wisSessie, type Sessie } from './api';
import { navigeer, usePad } from './router';
import { Coach } from './screens/Coach';
import { Login } from './screens/Login';
import { Week } from './screens/Week';

export function App() {
  const pad = usePad();
  const [sessie, setSessie] = useState<Sessie | null>(() => leesSessie());

  const afmelden = useCallback(() => {
    wisSessie();
    setSessie(null);
    navigeer('/');
  }, []);

  // Bewaard jeton nog geldig? (Zonder internet vertrouwen we het bewaarde jeton.)
  useEffect(() => {
    if (!sessie) return;
    ik().catch((e) => e instanceof NietAangemeld && afmelden());
  }, []);

  // Juiste scherm per rol: een coach gaat naar /coach, een leerling nooit.
  useEffect(() => {
    if (sessie?.rol === 'coach' && !pad.startsWith('/coach')) navigeer('/coach');
    if (sessie?.rol === 'leerling' && pad !== '/') navigeer('/');
    if (!sessie && pad !== '/') navigeer('/');
  }, [sessie, pad]);

  if (!sessie) return <Login opAangemeld={setSessie} />;
  if (sessie.rol === 'coach') return <Coach sessie={sessie} opAfmelden={afmelden} />;
  return <Week sessie={sessie} opAfmelden={afmelden} />;
}
