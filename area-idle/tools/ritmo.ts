// Termómetro de ritmo: el jugador simulado juega sin parar y, por zona, se mide qué tan seguido pasa algo
// bueno (una compra, un nivel nuevo, algo que se abre) y dónde se atora (el tramo más largo sin avanzar, las
// rachas de derrotas, los intentos con cada jefe). No dice si el juego es divertido, pero encuentra los
// tramos aburridos o frustrantes. Uso: npm run ritmo [minutos]
import { BRUJA_DESDE, CABALLERO_DESDE, ELEMENTO_DESDE, isBossLevel, MISIONES_DESDE, PVP_DESDE, RANKING_DESDE, SACERDOTE_DESDE, SUPERVIVENCIA_DESDE, zoneOf, type ZoneId } from '../src/core/datos';
import { PAUSA_ENTRE_PARTIDAS, playAndShop } from '../src/core/bot';
import { createMeta, levelOf } from '../src/core/meta';
import { INACTIVO } from '../src/core/datos';

const MINUTOS = Number(process.argv[2] ?? 240);

/** Lo que se abre al llegar a cierto nivel. */
const SE_ABRE: [number, string][] = [
  [INACTIVO.desde, 'oro sin jugar'],
  [MISIONES_DESDE, 'misiones'],
  [RANKING_DESDE, 'ranking'],
  [PVP_DESDE, 'PvP'],
  [CABALLERO_DESDE, 'caballero'],
  [SUPERVIVENCIA_DESDE, 'Supervivencia'],
  [SACERDOTE_DESDE, 'sacerdote'],
  [BRUJA_DESDE, 'bruja'],
  [ELEMENTO_DESDE, 'elemento'],
];
const ALIADOS = ['arqueros', 'mago', 'caballero', 'sacerdote', 'bruja'] as const;

interface Zona {
  segundos: number;
  nuevos: number;
  compras: number;
  partidas: number;
  perdidas: number;
  rachaPerdidas: number;
  sinAvanzar: number;
  huecos: number[];
}

const meta = createMeta();
const zonas = new Map<ZoneId, Zona>();
const zona = (z: ZoneId) => zonas.get(z) ?? (zonas.set(z, { segundos: 0, nuevos: 0, compras: 0, partidas: 0, perdidas: 0, rachaPerdidas: 0, sinAvanzar: 0, huecos: [] }), zonas.get(z)!);
const hitos: string[] = [];
const jefes = new Map<number, number>();
let t = 0;
let ultimaCosaBuena = 0;
let ultimoNivelNuevo = 0;
let racha = 0;
let i = 0;
const totalCompras = () => Object.values(meta.talentos).reduce((a, b) => a + (b ?? 0), 0);
const hora = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

while (t < MINUTOS * 60) {
  const z = zona(zoneOf(meta.nivel));
  const nivel = meta.jugando;
  const antes = { nivel: meta.nivel, compras: totalCompras(), aliados: ALIADOS.filter((a) => levelOf(meta, a) > 0) };
  if (isBossLevel(nivel) && nivel === meta.nivel) jefes.set(nivel, (jefes.get(nivel) ?? 0) + 1);
  const r = playAndShop(meta, 1 + i++ * 7919, true);
  const dur = r.segundos + PAUSA_ENTRE_PARTIDAS;
  t += dur;
  z.segundos += dur;
  z.partidas++;
  if (!r.gano) {
    z.perdidas++;
    racha++;
    z.rachaPerdidas = Math.max(z.rachaPerdidas, racha);
  } else racha = 0;
  const compras = totalCompras() - antes.compras;
  z.compras += compras;
  let buena = compras > 0;
  if (meta.nivel > antes.nivel) {
    z.nuevos++;
    buena = true;
    z.sinAvanzar = Math.max(z.sinAvanzar, t - ultimoNivelNuevo);
    ultimoNivelNuevo = t;
    for (const [n, que] of SE_ABRE) if (antes.nivel < n && meta.nivel >= n) hitos.push(`${hora(t)}  se abre ${que} (nivel ${n})`);
  }
  for (const a of ALIADOS) if (!antes.aliados.includes(a) && levelOf(meta, a) > 0) hitos.push(`${hora(t)}  compra ${a}`);
  if (buena) {
    z.huecos.push(t - ultimaCosaBuena);
    ultimaCosaBuena = t;
  }
}
// El tramo final sin nivel nuevo también cuenta.
const zf = zona(zoneOf(meta.nivel));
zf.sinAvanzar = Math.max(zf.sinAvanzar, t - ultimoNivelNuevo);

const med = (a: number[]) => {
  const b = [...a].sort((x, y) => x - y);
  return b.length ? b[Math.floor(b.length / 2)]! : 0;
};
console.log(`== Termómetro de ritmo: ${MINUTOS} min sin parar (llegó al ${meta.nivel - 1})`);
console.log('zona       min  niveles  compras/min  algo bueno cada (mediana · peor)  más tiempo sin nivel nuevo  perdidas  peor racha');
for (const [id, z] of zonas) {
  console.log(
    `${id.padEnd(9)} ${String(Math.round(z.segundos / 60)).padStart(4)}  ${String(z.nuevos).padStart(7)}  ${(z.compras / (z.segundos / 60)).toFixed(1).padStart(11)}  ${`${Math.round(med(z.huecos))} s · ${hora(Math.max(0, ...z.huecos))}`.padStart(32)}  ${hora(z.sinAvanzar).padStart(26)}  ${`${Math.round((100 * z.perdidas) / Math.max(1, z.partidas))}%`.padStart(8)}  ${String(z.rachaPerdidas).padStart(10)}`,
  );
}
console.log('jefes (intentos): ' + [...jefes].map(([n, k]) => `${n}:${k}`).join(' '));
console.log('hitos:');
for (const h of hitos) console.log('  ' + h);
