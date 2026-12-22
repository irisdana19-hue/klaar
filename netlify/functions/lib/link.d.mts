export interface Controle {
  ok: boolean;
  op: string;
  reden?: string;
}
export interface Koppeling {
  url: string;
  bron: 'leerling' | 'upload';
  sinds: string;
  controle?: Controle;
}
export type Fiche = Koppeling | { gewist: string; url?: undefined };
export type KoppelStaat = 'gekoppeld' | 'ontbreekt' | 'werkt-niet';

export interface MiniStore {
  get(key: string, opties: { type: 'json' }): Promise<any>;
  setJSON(key: string, waarde: unknown): Promise<unknown>;
  delete(key: string): Promise<unknown>;
}

export const LINK_MAX: number;
export const ICS_PAD: string;
export function controleerLink(invoer: unknown, opties?: { testPrefix?: string }): { ok: true; url: string } | { ok: false; reden: string };
export function testPrefix(env?: Record<string, string | undefined>): string | undefined;
export function vingerafdruk(url: string): string;
export function staatVan(k: Fiche | null | undefined): KoppelStaat;
export function leesFiche(store: MiniStore, id: string): Promise<Fiche | null>;
export function eigenaarVan(store: MiniStore, url: string): Promise<string | null>;
export function bewaarKoppeling(store: MiniStore, id: string, url: string, bron: Koppeling['bron'], nu?: string): Promise<'ok' | 'bezet'>;
export function wisKoppeling(store: MiniStore, id: string, nu?: string): Promise<void>;
export function noteerControle(store: MiniStore, id: string, url: string, ok: boolean, reden?: string, nu?: string): Promise<void>;
export function beslisUpload(fiche: Fiche | null | undefined, url: string): 'leerling-behouden' | 'zelfde' | 'schrijven';
