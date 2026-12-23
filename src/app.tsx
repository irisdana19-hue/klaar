import { useCallback, useEffect, useState } from 'preact/hooks';
import { bewaarSessie, ik, leesSessie, NietAangemeld, wisBewaardeWeken, wisSessie, type Sessie } from './api';
import { navigeer, usePad } from './router';
import { Coach } from './screens/Coach';
import { CoachLeerling } from './screens/CoachLeerling';
import { CoachVakken } from './screens/CoachVakken';
import { Koppel } from './screens/Koppel';
import { Login } from './screens/Login';
import { MijnPunten } from './screens/MijnPunten';
import { Week } from './screens/Week';

type KoppelModus = 'nieuw' | 'vervangen' | null;

export function App() {
  const pad = usePad();
  const [sessie, setSessie] = useState<Sessie | null>(() => leesSessie());
  const [koppelModus, setKoppelModus] = useState<KoppelModus>(() => (leesSessie()?.koppeling === 'ontbreekt' ? 'nieuw' : null));
  const [melding, setMelding] = useState<string | null>(null);
  const [punten, setPunten] = useState(false);

  const afmelden = useCallback(() => {
    wisSessie();
    setSessie(null);
    setKoppelModus(null);
    setMelding(null);
    setPunten(false);
    navigeer('/');
  }, []);

  /** Onthoudt de staat van de agenda-link op dit toestel (voor een volgende start). */
  const zetKoppeling = useCallback((k: Sessie['koppeling']) => {
    const s = leesSessie();
    if (s && s.rol === 'leerling' && s.koppeling !== k) bewaarSessie({ ...s, koppeling: k });
    if (k === 'ontbreekt') setKoppelModus('nieuw');
  }, []);

  // Bewaard jeton nog geldig? (Zonder internet vertrouwen we het bewaarde jeton.)
  useEffect(() => {
    if (!sessie) return;
    ik()
      .then((r) => r.rol === 'leerling' && zetKoppeling(r.koppeling))
      .catch((e) => e instanceof NietAangemeld && afmelden());
  }, []);

  // Juiste scherm per rol: een coach gaat naar /coach, een leerling nooit.
  useEffect(() => {
    if (sessie?.rol === 'coach' && !pad.startsWith('/coach')) navigeer('/coach');
    if (sessie?.rol === 'leerling' && pad !== '/') navigeer('/');
    if (!sessie && pad !== '/') navigeer('/');
  }, [sessie, pad]);

  if (!sessie) {
    return (
      <Login
        opAangemeld={(s) => {
          setSessie(s);
          setKoppelModus(s.koppeling === 'ontbreekt' ? 'nieuw' : null);
        }}
      />
    );
  }
  if (sessie.rol === 'coach') {
    const m = pad.match(/^\/coach\/leerling\/([A-Za-z0-9_-]{1,40})$/);
    if (m) return <CoachLeerling key={m[1]} id={m[1]} sessie={sessie} opAfmelden={afmelden} />;
    if (pad === '/coach/vakken') return <CoachVakken sessie={sessie} opAfmelden={afmelden} />;
    return <Coach sessie={sessie} opAfmelden={afmelden} />;
  }

  if (koppelModus) {
    return (
      <Koppel
        modus={koppelModus}
        opAfmelden={afmelden}
        opTerug={koppelModus === 'vervangen' ? () => setKoppelModus(null) : undefined}
        opGelukt={(aantal) => {
          wisBewaardeWeken();
          zetKoppeling('gekoppeld');
          setMelding(`Gelukt! We vonden ${aantal} ${aantal === 1 ? 'taak' : 'taken'} voor deze week.`);
          setKoppelModus(null);
        }}
      />
    );
  }
  if (punten) return <MijnPunten opTerug={() => setPunten(false)} opAfmelden={afmelden} />;
  return (
    <Week
      sessie={sessie}
      opPunten={() => {
        setMelding(null);
        setPunten(true);
      }}
      opAfmelden={afmelden}
      melding={melding}
      opMeldingWeg={() => setMelding(null)}
      opKoppelen={(modus) => {
        setMelding(null);
        if (modus === 'nieuw') zetKoppeling('ontbreekt');
        else setKoppelModus('vervangen');
      }}
    />
  );
}
