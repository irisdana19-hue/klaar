export function naamSleutel(naam: string): string;
export function hashCode(code: string): Promise<string>;
export function controleerCode(code: string, opgeslagen: string | null | undefined): Promise<boolean>;
export function isGeldigeCode(code: unknown): code is string;
