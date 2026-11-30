// Diario de pruebas (solo en la versión de prueba, desde 0.26.4): lo que pasa en tus partidas, para saber
// dónde el juego aburre o frustra sin tener más jugadores. Anota las sesiones, cada nivel (ganado o
// perdido, cuánto duró), cada compra (por la barra o el árbol), lo que se abre, los anuncios y, cada
// `preguntaCadaMin` minutos de juego, cómo te sientes (😀 😐 🙁, y una frase si quieres). Se exporta
// desde Ajustes para analizarlo.

export const DIARIO = { preguntaCadaMin: 10, max: 4000 } as const;

export type Animo = 1 | 2 | 3;

export type Entrada =
  | { t: number; tipo: 'sesion'; nivel: number; vuelve?: boolean }
  | { t: number; tipo: 'nivel'; nivel: number; gano: boolean; segundos: number; oro: number; premio: number }
  | { t: number; tipo: 'compra'; id: string; a: number; via: 'barra' | 'arbol' }
  | { t: number; tipo: 'abre'; que: string; nivel: number }
  | { t: number; tipo: 'anuncio'; que: string; visto: boolean }
  | { t: number; tipo: 'animo'; valor: Animo; texto?: string; nivel: number; jugadoMin: number }
  | { t: number; tipo: 'nota'; texto: string; nivel: number };

export interface Diario {
  entradas: Entrada[];
  /** Minutos jugando de verdad (sin pausas) en total, y en el que se preguntó por última vez. */
  jugadoMin: number;
  preguntadoMin: number;
}

export const emptyDiario = (): Diario => ({ entradas: [], jugadoMin: 0, preguntadoMin: 0 });

/** Agrega una entrada (las más viejas se van si pasa del tope). */
export function anotar(d: Diario, e: Entrada): void {
  d.entradas.push(e);
  if (d.entradas.length > DIARIO.max) d.entradas.splice(0, d.entradas.length - DIARIO.max);
}

/** Suma tiempo jugando. Devuelve true si toca preguntar cómo te sientes. */
export function jugar(d: Diario, segundos: number): boolean {
  d.jugadoMin += segundos / 60;
  return d.jugadoMin - d.preguntadoMin >= DIARIO.preguntaCadaMin;
}

/** Respondiste (o dijiste "ahora no"): la próxima pregunta, dentro de otros diez minutos. */
export function respondio(d: Diario): void {
  d.preguntadoMin = d.jugadoMin;
}

/** Un resumen corto para Ajustes y para leerlo rápido. */
export function resumenDiario(d: Diario): { sesiones: number; minutos: number; niveles: number; perdidos: number; compras: number; barra: number; animos: Record<Animo, number>; notas: number } {
  const animos: Record<Animo, number> = { 1: 0, 2: 0, 3: 0 };
  let sesiones = 0;
  let niveles = 0;
  let perdidos = 0;
  let compras = 0;
  let barra = 0;
  let notas = 0;
  for (const e of d.entradas) {
    if (e.tipo === 'sesion') sesiones++;
    else if (e.tipo === 'nivel') {
      niveles++;
      if (!e.gano) perdidos++;
    } else if (e.tipo === 'compra') {
      compras++;
      if (e.via === 'barra') barra++;
    } else if (e.tipo === 'animo') animos[e.valor]++;
    else if (e.tipo === 'nota') notas++;
  }
  return { sesiones, minutos: Math.round(d.jugadoMin), niveles, perdidos, compras, barra, animos, notas };
}

/** Tolera un diario viejo o dañado. */
export function loadDiario(raw: unknown): Diario {
  const d = emptyDiario();
  if (!raw || typeof raw !== 'object') return d;
  const r = raw as Partial<Diario>;
  if (Array.isArray(r.entradas)) d.entradas = r.entradas.filter((e) => e && typeof e === 'object' && typeof (e as Entrada).t === 'number' && typeof (e as Entrada).tipo === 'string').slice(-DIARIO.max) as Entrada[];
  if (typeof r.jugadoMin === 'number' && Number.isFinite(r.jugadoMin) && r.jugadoMin >= 0) d.jugadoMin = r.jugadoMin;
  if (typeof r.preguntadoMin === 'number' && Number.isFinite(r.preguntadoMin) && r.preguntadoMin >= 0) d.preguntadoMin = Math.min(r.preguntadoMin, d.jugadoMin);
  return d;
}
