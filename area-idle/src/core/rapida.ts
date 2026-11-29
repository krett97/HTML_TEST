// La barra de mejora rápida (desde 0.25.0): durante un nivel, abajo, tres botones para mejorar sin abrir el
// árbol. El primero siempre es Daño (lo que más se nota); si hay un aliado nuevo por abrir (el mago, el
// arquero, el caballero…), sale como "¡Nuevo!" aunque cueste más: es una meta a la vista; y el resto, lo
// más barato que ya se puede comprar (como juega el simulador). El árbol queda para quien quiera elegir.
import { TALENTS, type TalentDef, type TalentId } from './datos';
import { costOf, levelOf, talentState, talentVisible, type Meta } from './meta';

export const RAPIDA = { botones: 3 } as const;

export interface Rapida {
  id: TalentId;
  /** Nunca lo has comprado (sale con "¡Nuevo!"). */
  nuevo: boolean;
}

/** Lo que se puede comprar con oro ahora (sin las Reliquias, que son con gemas). */
function comprables(meta: Meta): TalentDef[] {
  return TALENTS.filter((t) => t.moneda !== 'gemas' && talentVisible(meta, t) && talentState(meta, t) === 'disponible');
}

/** Los botones de la barra, en orden. */
export function quickPicks(meta: Meta): Rapida[] {
  const costo = (t: TalentDef) => costOf(t, levelOf(meta, t.id));
  const lista = comprables(meta).sort((a, b) => costo(a) - costo(b));
  const picks: Rapida[] = [];
  const pon = (t: TalentDef) => picks.push({ id: t.id, nuevo: levelOf(meta, t.id) === 0 });
  const danio = lista.find((t) => t.id === 'danio');
  if (danio) pon(danio);
  // Un aliado nuevo (la raíz de su árbol), el más barato.
  const aliado = lista.find((t) => t.raiz && t.id !== 'danio' && levelOf(meta, t.id) === 0);
  if (aliado) pon(aliado);
  for (const t of lista) {
    if (picks.length >= RAPIDA.botones) break;
    if (!picks.some((p) => p.id === t.id)) pon(t);
  }
  return picks;
}
