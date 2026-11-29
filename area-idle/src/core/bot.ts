// Un jugador simulado: juega el nivel elegido tocando donde hay más slimes, compra en la barra de mejora
// rápida a media partida y en el árbol entre partidas. Si pierde, baja un nivel para juntar oro y, al
// ganarlo, vuelve a intentarlo (como el ciclo continuo del juego). Lo usan
// el simulador de balance (tools/simular.ts) y las pruebas.
import { TALENT_BY_ID, TALENTS, type EnemyKind } from './datos';
import { claimBonus, claimMission, dailyProgress, permanentProgress, rollDaily } from './misiones';
import { buyTalent, costOf, finishRun, levelOf, nextLevel, stats, talentState, type Meta } from './meta';
import { quickPicks } from './rapida';
import { applyStats, bestSpot, circleFiring, createRun, moveCursor, startRun, stepRun } from './run';

/** Segundos que pasa un jugador entre partidas (ver el fin, comprar en el árbol). */
export const PAUSA_ENTRE_PARTIDAS = 6;

/** Alto típico del campo en un celular vertical (unidades). */
export const BOT_FIELD_H = 700;

export interface BotRun {
  nivel: number;
  gano: boolean;
  oro: number;
  premio: number;
  reventados: number;
  total: number;
  segundos: number;
  muroCaido: boolean;
  compras: string[];
}

/**
 * Juega una partida completa del nivel elegido; el bot mueve el círculo cada `cadaCuanto` segundos. Con
 * `rapida` (desde 0.25.0, como un jugador con la barra de mejora rápida), cada vez que mueve el círculo
 * cobra lo que lleva y compra en la barra lo que le alcance; la partida toma lo comprado al momento.
 */
export function playRun(meta: Meta, seed: number, cadaCuanto = 1, rapida = true, toca = true): { oro: number; cobrado: number; ausente: boolean; reventados: number; gano: boolean; total: number; segundos: number; muroCaido: boolean; porTipo: Partial<Record<EnemyKind, number>>; jefe: EnemyKind | null } {
  const run = createRun(stats(meta), BOT_FIELD_H, meta.jugando, seed);
  startRun(run);
  const dt = 1 / 30;
  let next = 0;
  let cobrado = 0;
  // Sin tocar (la app abierta, sin nadie): el círculo se queda donde estaba y descansa.
  if (!toca) run.manual = Infinity;
  while (!run.terminada) {
    if (toca && run.t >= next) {
      const spot = bestSpot(run);
      moveCursor(run, spot.x, spot.y);
      next += cadaCuanto;
      if (rapida) {
        meta.oro += run.oro - cobrado;
        cobrado = run.oro;
        if (quickBuy(meta)) applyStats(run, stats(meta));
      }
    }
    stepRun(run, dt);
  }
  return { oro: run.oro, cobrado, ausente: !circleFiring(run), reventados: run.reventados, gano: run.gano, total: run.nivel.total, segundos: run.t, muroCaido: run.muro.caido, porTipo: run.porTipo, jefe: run.nivel.jefe?.kind ?? null };
}

/** Compra en la barra de mejora rápida, lo más barato de sus botones, mientras alcance. Dice si compró algo. */
export function quickBuy(meta: Meta): boolean {
  let compro = false;
  for (;;) {
    const opciones = quickPicks(meta).map((p) => ({ id: p.id, cost: costOf(TALENT_BY_ID[p.id], levelOf(meta, p.id)) }));
    opciones.sort((a, b) => a.cost - b.cost);
    const pick = opciones[0];
    if (!pick || pick.cost > meta.oro || !buyTalent(meta, pick.id)) return compro;
    compro = true;
  }
}

/** Compra mientras alcance: siempre lo más barato que esté disponible. Devuelve qué compró. */
export function shop(meta: Meta, reliquias = false): string[] {
  const bought: string[] = [];
  // Con oro, lo más barato del árbol; con gemas (si se le pide), la Reliquia más barata.
  for (const gemas of reliquias ? [false, true] : [false]) {
    for (;;) {
      const options = TALENTS.filter((t) => (t.moneda === 'gemas') === gemas && talentState(meta, t) === 'disponible').map((t) => ({ t, cost: costOf(t, levelOf(meta, t.id)) }));
      options.sort((a, b) => a.cost - b.cost);
      const pick = options[0];
      if (!pick || pick.cost > (gemas ? meta.gemas : meta.oro)) break;
      buyTalent(meta, pick.t.id);
      bought.push(pick.t.id);
    }
  }
  return bought;
}

/** Cobra todas las misiones completas (y el bono del día). Devuelve las gemas. */
export function claimAll(meta: Meta): number {
  let gemas = 0;
  for (const p of [...dailyProgress(meta), ...permanentProgress(meta)]) if (p.completa && !p.cobrada) gemas += claimMission(meta, p.def.id);
  return gemas + claimBonus(meta);
}

/** Una vuelta: juega, cobra, compra y elige el siguiente nivel (el más alto, o el anterior si perdió ahí). */
export function playAndShop(meta: Meta, seed: number, misiones = false): BotRun {
  const nivel = meta.jugando;
  const r = playRun(meta, seed);
  const premio = finishRun(meta, { ...r, nivel });
  rollDaily(meta, Date.now());
  // El simulador de balance también cobra misiones y compra Reliquias; el botón de pruebas no,
  // para que lo puedas hacer tú.
  if (misiones) claimAll(meta);
  const compras = shop(meta, misiones);
  // Como el ciclo continuo del juego: si gana, sube; si pierde, baja uno, y al ganarlo vuelve a subir.
  nextLevel(meta, nivel, r.gano);
  return { nivel, gano: r.gano, oro: r.oro, premio, reventados: r.reventados, total: r.total, segundos: r.segundos, muroCaido: r.muroCaido, compras };
}

export interface SimulatedPlay {
  partidas: number;
  ganadas: number;
  desde: number;
  hasta: number;
  compras: number;
  oro: number;
}

/**
 * Juega `segundos` de tiempo de juego como lo haría un jugador atento (partidas, oro, compras en el
 * árbol, avanzar de nivel o juntar oro en el anterior), sobre la partida guardada. La última partida se
 * termina aunque se pase un poco del tiempo. Lo usa el modo pruebas ("+1 min de juego").
 */
export function simulatePlay(meta: Meta, segundos: number, seed = Date.now()): SimulatedPlay {
  const r: SimulatedPlay = { partidas: 0, ganadas: 0, desde: meta.nivel, hasta: meta.nivel, compras: 0, oro: 0 };
  let t = 0;
  while (t < segundos) {
    const p = playAndShop(meta, seed + r.partidas * 7919);
    t += p.segundos + PAUSA_ENTRE_PARTIDAS;
    r.partidas++;
    if (p.gano) r.ganadas++;
    r.compras += p.compras.length;
    r.oro += p.oro + p.premio;
  }
  r.hasta = meta.nivel;
  return r;
}
