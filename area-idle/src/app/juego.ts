// El controlador: guarda el progreso (meta), arma cada partida, recibe los toques y avisa a la
// escena (eventos de la partida) y a la interfaz (la vista, un store de Svelte).
import { writable, type Readable } from 'svelte/store';
import { TALENT_BY_ID, type TalentId } from '../core/datos';
import { buyTalent, costOf, createMeta, finishRun, levelOf, loadMeta, nextLevel, stats, type Meta } from '../core/meta';
import { quickPicks } from '../core/rapida';
import { idleGoldPerMinute, idleReward, idleUnlocked } from '../core/inactivo';
import { simulatePlay, type SimulatedPlay } from '../core/bot';
import { claimableCount, claimBonus, claimMission, missionsUnlocked, rollDaily } from '../core/misiones';
import { createSurvivalRun } from '../core/run';
import { mejorar, type Intento, type PiezaId } from '../core/equipo';
import { ENTRADAS_MAX, msHastaEntrada, nivelBaseOlas, refillEntradas, survivalUnlocked, usarEntrada } from '../core/supervivencia';
import { applyStats, bossOf, circleFiring, createRun, moveCursor, startRun, stepRun, type Run, type RunEvent } from '../core/run';
import { BRUJA_DESDE, CABALLERO_DESDE, ELEMENTO_DESDE, ENEMIES, levelConfig, SACERDOTE_DESDE, type DamageType, type EnemyKind, type ZoneId } from '../core/datos';
import { locale, detectLocale } from '../i18n';
import type { AudioEngine, SoundId } from '../services/audio';
import { buyShop, endWeek, fight, INTENTOS_MAX, pvpUnlocked, syncPvp, type FightResult, type ShopId } from '../core/pvp';
import { activeGoldPerMinute } from '../core/inactivo';
import { clearRaw, loadDiarioRaw, loadRaw, saveDiarioRaw, saveRaw } from '../services/storage';
import { anotar, emptyDiario, jugar as jugarDiario, loadDiario, respondio, resumenDiario, type Animo, type Diario } from '../core/diario';
import { RankingService } from '../services/ranking';
import { cleanName, rankingEntry, rankingUnlocked } from '../core/ranking';
import { adStatus, autoBoostLeft, canWatchAd, claimAdGold, claimAutoBoost, ANUNCIO, type EstadoAnuncio } from '../core/anuncios';
import { createAds, type AdsService } from '../services/ads';

/**
 * Desde 0.26.0 hay una sola pantalla: los niveles se encadenan solos ('jugando'). 'fin' es solo el resultado
 * de la Supervivencia.
 */
export type Fase = 'jugando' | 'fin';

/** Cuánto dura el letrero entre niveles (s): un respiro, más largo si perdiste (para leer cuánto faltó). */
export const TRANSICION = { gano: 1.6, perdio: 2.4 } as const;

/** Lo que se abre con un nivel nuevo: sale una tarjeta que pausa el juego hasta que la cierras. */
export type Aviso = 'inactivo' | 'misiones' | 'ranking' | 'pvp' | 'supervivencia' | 'caballero' | 'sacerdote' | 'bruja' | 'elemento';

/** Entre un nivel y el siguiente: cómo te fue y a cuál vas. */
export interface Transicion {
  gano: boolean;
  nivel: number;
  siguiente: number;
  premio: number;
  oro: number;
  /** En un nivel de jefe: cuál y cuánta vida le quedó (si perdiste). */
  jefe: { kind: EnemyKind; queda: number } | null;
}

export interface Vista {
  fase: Fase;
  /** Segundos que quedan y los que dura la partida. */
  restante: number;
  duracion: number;
  oroPartida: number;
  reventados: number;
  /** El nivel que se juega, cuántos slimes trae y si se ganó (al terminar) y con qué premio. */
  nivel: number;
  total: number;
  gano: boolean;
  premio: number;
  vivos: number;
  /** El jugador ya tocó en esta partida (para esconder la pista). */
  toco: boolean;
  meta: Meta;
  /** Oro juntado mientras no jugabas, esperando a que lo cobres (se muestra fuera de la partida). */
  inactivo: { segundos: number; oro: number; tope: boolean } | null;
  /** Oro por ver un anuncio (desde el nivel 3): cuánto da, cuántos quedan hoy, la espera y si se está viendo uno. */
  anuncio: EstadoAnuncio & { viendo: boolean };
  /** El autoapuntado por anuncio: si ya se puede (nivel 3) y cuánto le queda (ms; 0: apagado). */
  auto: { abierto: boolean; restante: number };
  /** Oro por minuto sin jugar y hasta cuántas horas (null si aún no se abre). */
  ritmoInactivo: { porMinuto: number; horas: number } | null;
  /** Misiones abiertas y cuántas cosas hay para cobrar. */
  misiones: { abiertas: boolean; listas: number };
  /** Ranking (desde el nivel 17): si ya se abrió y tu nombre. */
  ranking: { abierto: boolean; nombre: string };
  /** PvP (desde el nivel 19). */
  pvp: { abierto: boolean };
  /** El árbol de mejoras abierto encima del juego (lo pausa). */
  mejorando: boolean;
  /** Supervivencia (desde el nivel 26): si ya se abrió, entradas, cuánto falta para la siguiente y récord. */
  supervivencia: { abierto: boolean; entradas: number; max: number; espera: number; record: number };
  /** Entre un nivel y el siguiente (un letrero de un par de segundos). */
  transicion: Transicion | null;
  /** Lo que se acaba de abrir (tarjeta que pausa el juego hasta cerrarla). */
  aviso: Aviso[];
  /** Al ganar, subir al siguiente nivel (si no, repite el mismo para juntar oro). */
  avanzar: boolean;
  /** El juego está en pausa (un panel, un anuncio, la bienvenida o un aviso). */
  pausa: boolean;
  /** En una partida de Supervivencia: la oleada, su tiempo, cuántos van y las Runas juntadas. */
  oleada: { ola: number; restante: number; duracion: number; total: number; muertos: number; bote: number; pausa: boolean; jefes: number } | null;
  /** Cómo te fue en la Supervivencia que acaba de terminar. */
  finOleadas: { olas: number; runas: number; oro: number; record: boolean } | null;
  /** El jefe del nivel (si es de jefe): quién, su vida y si está aturdido o furioso. */
  jefe: { kind: EnemyKind; vida: number; max: number; aturdido: boolean; furia: boolean } | null;
  /** La zona del nivel que se juega (o del elegido, fuera de la partida). */
  zona: ZoneId;

  /** La muralla en la partida: vida, y si ya cayó (sus aliados no atacan el resto del nivel). */
  muro: { vida: number; max: number; caido: boolean } | null;
  /** Sube en cada partida nueva (la escena se reinicia al verlo cambiar). */
  partida: number;
  /**
   * La barra de mejora rápida (en un nivel, no en la Supervivencia): sus botones con lo que cuestan y si te
   * alcanza, y si va la pista de "toca para mejorar" (la primera vez que te alcanza).
   */
  rapida: { botones: BotonRapido[]; pista: boolean } | null;
  /** Tu círculo descansa porque no tocas hace rato (sale una pista para tocar). */
  descansa: boolean;
  /** Diario de pruebas (solo en la versión de prueba): si toca preguntar cómo te sientes, y el resumen. */
  diario: { pregunta: boolean; resumen: ReturnType<typeof resumenDiario> } | null;
}

export interface BotonRapido {
  id: TalentId;
  nuevo: boolean;
  nivel: number;
  costo: number;
}

type Listener = (events: RunEvent[], run: Run) => void;

export class Juego {
  meta: Meta;
  run: Run | null = null;
  private readonly vista = writable<Vista>(undefined as unknown as Vista);
  readonly view: Readable<Vista> = this.vista;
  private listeners: Listener[] = [];
  private playListeners: (() => void)[] = [];
  private toco = false;
  private partida = 0;
  private premio = 0;

  private pendiente: { segundos: number; oro: number; tope: boolean } | null = null;
  /** Entre niveles: el letrero y cuánto le falta. */
  private transicion: (Transicion & { falta: number }) | null = null;
  private aviso: Aviso[] = [];
  /** Los paneles abiertos encima del juego (misiones, ranking, PvP…): mientras haya alguno, pausa. */
  private paneles = new Set<string>();
  /** Lo que empieza con el siguiente "¡Jugar!": un nivel o la Supervivencia. */
  private siguiente: 'nivel' | 'oleadas' = 'nivel';
  private finOleadas: Vista['finOleadas'] = null;
  /** El ranking compartido (en Claude) o solo tu fila (fuera de Claude). */
  readonly ranking = new RankingService();
  fase: Fase = 'jugando';
  /** El árbol de mejoras abierto encima del juego. */
  private mejorando = false;
  /** Lo que tapa la barra de mejora rápida (px; se mide al verla, esto es lo esperado): la escena sube la muralla. */
  abajoNivel = 96;
  /** El oro del nivel que ya pasó a tu bolsa (cada baja paga al momento). */
  private cobrado = 0;
  /** Segundos de juego sin tocar el campo (pasa de un nivel al siguiente: si te fuiste, tu círculo sigue descansando). */
  private sinTocar = 0;
  /** Diario de pruebas (solo en la versión de prueba). */
  private diario: Diario | null = __PRUEBAS__ ? loadDiario(loadDiarioRaw()) : null;
  private preguntaAnimo = false;
  private diarioGuardado = 0;
  private buyListeners: ((id: TalentId) => void)[] = [];
  private ultimaVista = 0;

  constructor(
    private readonly audio: AudioEngine,
    private readonly ads: AdsService = createAds(),
  ) {
    this.meta = loadMeta(loadRaw());
    this.pendiente = idleReward(this.meta, Date.now());
    this.audio.enabled = this.meta.ajustes.sonido;
    locale.set(this.meta.ajustes.idioma ?? detectLocale());
    this.anotar({ t: Date.now(), tipo: 'sesion', nivel: this.meta.nivel }, true);
    this.save();
    this.publish();
  }

  /** Diario de pruebas: anota (y guarda si se pide, o cada medio minuto). */
  private anotar(e: Parameters<typeof anotar>[1] | null, guardar = false): void {
    if (!this.diario) return;
    if (e) anotar(this.diario, e);
    const now = Date.now();
    if (guardar || now - this.diarioGuardado > 30_000) {
      this.diarioGuardado = now;
      saveDiarioRaw(this.diario);
    }
  }

  /** Cómo te sientes con el juego (😀 3, 😐 2, 🙁 1), con una frase si quieres; o "ahora no" (sin valor). */
  answerMood(valor: Animo | null, texto = ''): void {
    if (!this.diario) return;
    if (valor) this.anotar({ t: Date.now(), tipo: 'animo', valor, ...(texto.trim() ? { texto: texto.trim().slice(0, 300) } : {}), nivel: this.meta.nivel, jugadoMin: Math.round(this.diario.jugadoMin) }, true);
    respondio(this.diario);
    this.preguntaAnimo = false;
    this.publish();
  }

  /** Una nota libre en el diario (desde Ajustes). */
  addNote(texto: string): boolean {
    const limpio = texto.trim().slice(0, 500);
    if (!this.diario || !limpio) return false;
    this.anotar({ t: Date.now(), tipo: 'nota', texto: limpio, nivel: this.meta.nivel }, true);
    this.publish();
    return true;
  }

  /** El diario completo, para copiarlo y pasarlo. */
  exportDiario(): string {
    return this.diario ? JSON.stringify({ version: __APP_VERSION__, exportado: new Date().toISOString(), resumen: resumenDiario(this.diario), ...this.diario }) : '';
  }

  clearDiario(): void {
    if (!this.diario) return;
    this.diario = emptyDiario();
    this.anotar(null, true);
    this.publish();
  }

  /** Muestra un anuncio y lo anota en el diario. */
  private async verAnuncio(que: 'oro' | 'doble' | 'elemento' | 'auto') {
    const r = await this.ads.showRewarded(que);
    this.anotar({ t: Date.now(), tipo: 'anuncio', que, visto: r.rewarded }, true);
    return r;
  }

  /** La app vuelve del segundo plano: lo juntado mientras tanto (si fue más de un minuto). */
  resume(): void {
    const r = idleReward(this.meta, Date.now());
    if (r) this.pendiente = { segundos: (this.pendiente?.segundos ?? 0) + r.segundos, oro: (this.pendiente?.oro ?? 0) + r.oro, tope: r.tope };
    if (r) this.anotar({ t: Date.now(), tipo: 'sesion', nivel: this.meta.nivel, vuelve: true }, true);
    this.save();
    this.publish();
  }

  /** Viendo un anuncio ahora (para no abrir dos). */
  private viendoAnuncio = false;

  /** Ver un anuncio para ganar oro: si se ve completo, da lo de unos minutos jugando. Devuelve el oro (0 si no). */
  async watchAdGold(): Promise<number> {
    if (this.viendoAnuncio || !canWatchAd(this.meta, Date.now()) || !this.ads.isReady('oro')) return 0;
    this.viendoAnuncio = true;
    this.publish();
    const r = await this.verAnuncio('oro');
    this.viendoAnuncio = false;
    const oro = r.rewarded ? claimAdGold(this.meta, Date.now()) : 0;
    if (oro > 0) {
      this.audio.play('compra');
      this.save();
    }
    this.publish();
    return oro;
  }

  /**
   * Cambia el elemento de tu círculo (desde el nivel 45): cada cambio pide ver un anuncio completo. Si lo
   * cierras antes, no cambia. Devuelve si cambió.
   */
  async changeElement(tipo: DamageType): Promise<boolean> {
    if (this.viendoAnuncio || this.meta.nivel < ELEMENTO_DESDE || this.meta.elemento === tipo || !this.ads.isReady('elemento')) return false;
    this.viendoAnuncio = true;
    this.publish();
    const r = await this.verAnuncio('elemento');
    this.viendoAnuncio = false;
    if (r.rewarded) {
      this.meta.elemento = tipo;
      this.audio.play('compra');
      this.save();
      this.applyToRun();
    }
    this.publish();
    return r.rewarded;
  }

  /** Ver un anuncio para tener media hora de autoapuntado rápido (si ya andaba, vuelve a empezar la media hora). */
  async watchAdAuto(): Promise<boolean> {
    if (this.viendoAnuncio || this.meta.nivel < ANUNCIO.desde || !this.ads.isReady('auto')) return false;
    this.viendoAnuncio = true;
    this.publish();
    const r = await this.verAnuncio('auto');
    this.viendoAnuncio = false;
    const ok = r.rewarded && claimAutoBoost(this.meta, Date.now());
    if (ok) {
      this.audio.play('compra');
      this.save();
      if (this.run) this.run.autoBoost = true;
    }
    this.publish();
    return ok;
  }

  /** Prende o apaga las flechas de hielo de tus arqueros (si tienes el talento); gratis. */
  toggleIceArrows(): void {
    this.meta.flechasHielo = !this.meta.flechasHielo;
    this.save();
    this.applyToRun();
    this.publish();
  }

  /** Cobra lo juntado mientras no jugabas, ×2 si ves un anuncio completo (si no, se queda la ventana). */
  async collectIdleDouble(): Promise<number> {
    if (this.viendoAnuncio || !this.pendiente || !this.ads.isReady('doble')) return 0;
    this.viendoAnuncio = true;
    this.publish();
    const r = await this.verAnuncio('doble');
    this.viendoAnuncio = false;
    if (!r.rewarded || !this.pendiente) {
      this.publish();
      return 0;
    }
    this.pendiente = { ...this.pendiente, oro: this.pendiente.oro * 2 };
    return this.collectIdle();
  }

  /** Cobra lo juntado mientras no jugabas. */
  collectIdle(): number {
    const oro = this.pendiente?.oro ?? 0;
    this.meta.oro += oro;
    if (oro > 0) this.meta.cuenta.cobros++;
    this.pendiente = null;
    if (oro > 0) this.audio.play('compra');
    this.save();
    this.publish();
    return oro;
  }

  /** Modo pruebas: como si hubieras estado fuera `segundos` (se cobra en la ventana de bienvenida). */
  simulateAway(segundos: number): void {
    this.meta.ultimaVez = Date.now() - segundos * 1000;
    this.resume();
  }

  onEvents(fn: Listener): () => void {
    this.listeners.push(fn);
    return () => (this.listeners = this.listeners.filter((l) => l !== fn));
  }

  /** Lo comprado (en el árbol, la Herrería, el elemento…) lo toma al momento el nivel que se juega. */
  private applyToRun(): void {
    const run = this.run;
    if (run && !run.oleadas) applyStats(run, stats(this.meta));
  }

  /** ¿El juego está en pausa? (un panel abierto, el árbol, un anuncio, la bienvenida o un aviso) */
  get pausado(): boolean {
    return this.paneles.size > 0 || this.mejorando || this.viendoAnuncio || !!this.pendiente || this.aviso.length > 0;
  }

  /** Un panel encima del juego se abrió o se cerró (mientras haya alguno, el juego espera). */
  setPanel(nombre: string, abierto: boolean): void {
    if (abierto === this.paneles.has(nombre)) return;
    if (abierto) this.paneles.add(nombre);
    else this.paneles.delete(nombre);
    this.publish();
  }

  /** Avanzar (al ganar, subir) o quedarse repitiendo el nivel para juntar oro. */
  toggleAdvance(): void {
    this.meta.avanzar = !this.meta.avanzar;
    // Si lo vuelves a prender mientras repites uno de abajo, el siguiente es el más alto.
    this.save();
    this.publish();
  }

  /** Cerraste la tarjeta de lo que se abrió: sigue el juego. */
  dismissNotice(): void {
    this.aviso = [];
    this.publish();
  }

  /** Vuelve a empezar el nivel que toca ya (sin letrero y con el árbol cerrado): al volver de la Supervivencia. */
  restartLevel(): void {
    this.mejorando = false;
    this.restartRun();
  }

  /** Empieza ya el nivel que toca (sin letrero), dejando el árbol como esté (modo pruebas). */
  private restartRun(): void {
    this.transicion = null;
    this.fase = 'jugando';
    this.finOleadas = null;
    this.play();
  }

  /** La escena se apunta para saber cuándo empezar otra partida (botón ¡Jugar! u Otra vez). */
  onPlay(fn: () => void): () => void {
    this.playListeners.push(fn);
    return () => (this.playListeners = this.playListeners.filter((l) => l !== fn));
  }

  play(): void {
    for (const fn of this.playListeners) fn();
  }

  /** Empieza una partida en un campo de `alto` unidades (lo decide la escena según la pantalla). */
  start(alto: number, arriba?: number): RunEvent[] {
    if (this.siguiente === 'oleadas') {
      this.siguiente = 'nivel';
      this.run = createSurvivalRun(stats(this.meta), alto, nivelBaseOlas(this.meta.nivel), this.meta.nivel, Date.now(), arriba);
      this.premio = 0;
      this.finOleadas = null;
      this.partida++;
      this.fase = 'jugando';
      this.publish();
      return [];
    }
    this.run = createRun(stats(this.meta), alto, this.meta.jugando, Date.now(), arriba);
    this.run.manual = this.sinTocar;
    this.finOleadas = null;
    this.cobrado = 0;

    this.premio = 0;
    this.toco = false;
    this.partida++;
    this.fase = 'jugando';
    const events = startRun(this.run);
    this.publish();
    return events;
  }

  /** Lo llama la escena cada cuadro (`forzar`: aunque esté en pausa, para el modo pruebas). */
  step(dt: number, forzar = false): RunEvent[] {
    const run = this.run;
    if (!run) return [];
    // El autoapuntado del anuncio anda mientras dure su media hora (se acaba solo, aunque sea a media partida).
    run.autoBoost = this.meta.autoHasta > Date.now();
    if (this.fase !== 'jugando') return [];
    if (this.pausado && !forzar) {
      // En pausa no corre nada (ni el letrero entre niveles); la vista se refresca de vez en cuando.
      this.publishThrottled(250);
      return [];
    }
    // Entre niveles: el letrero un momento y luego, solo, el que sigue.
    if (this.transicion) {
      this.transicion.falta -= dt;
      if (this.transicion.falta <= 0) {
        this.transicion = null;
        this.play();
      } else this.publishThrottled(150);
      return [];
    }
    if (run.terminada) return [];
    this.sinTocar += dt;
    if (this.diario && !this.preguntaAnimo && jugarDiario(this.diario, dt)) this.preguntaAnimo = true;
    const events = stepRun(run, dt);
    // En un nivel, el oro de cada baja va a tu bolsa al momento (así la barra de mejora rápida se enciende
    // a mitad de la pelea); la Supervivencia paga al final.
    if (!run.oleadas && run.oro > this.cobrado) {
      this.meta.oro += run.oro - this.cobrado;
      this.cobrado = run.oro;
    }
    for (const e of events) {
      if (e.type === 'spawn' && run.t > 0) this.audio.play('aparece');
      else if (e.type === 'kill' && ENEMIES[e.kind].jefe) this.audio.play('jefeCae');
      else if (e.type === 'kill') this.audio.play(e.kind === 'azul' ? 'popGrande' : 'pop');
      else if (e.type === 'impact') this.audio.play(e.fuente === 'mago' ? 'magia' : e.fuente === 'sacerdote' ? 'gema' : 'disparo');
      else if (e.type === 'knightHit') this.audio.play('lanza');
      else if (e.type === 'darkRay') this.audio.play('magia');
      else if (e.type === 'knightDown') this.audio.play('aturde');
      else if (e.type === 'knightUp') this.audio.play('repara');
      else if (e.type === 'volley') this.audio.play('arco');
      else if (e.type === 'sling') this.audio.play(e.tipo === 'golpe' ? 'golpeMuro' : e.tipo === 'flecha' ? 'arco' : e.tipo === 'lanza' || e.tipo === 'cimitarra' || e.tipo === 'roca' ? 'lanza' : 'resortera');
      else if (e.type === 'bossJump') this.audio.play(run.jefe?.def.mueve === 'embestida' ? 'embiste' : run.jefe?.def.mueve === 'teletransporte' ? 'magia' : 'brinco');
      else if (e.type === 'charge') this.audio.play('embiste');
      else if (e.type === 'armorBreak') this.audio.play('critico');
      else if (e.type === 'wave') this.audio.play(e.jefes ? 'furia' : 'invoca');
      else if (e.type === 'waveClear') this.audio.play('gema');
      else if (e.type === 'bossStun') this.audio.play('aturde');
      else if (e.type === 'bossSummon') this.audio.play(run.jefe?.def.escolta === 'lobo' ? 'aullido' : 'invoca');
      else if (e.type === 'bossThrow') this.audio.play('lanza');
      else if (e.type === 'bossRage') this.audio.play('furia');
      else if (e.type === 'wallHit') this.audio.play('golpeMuro');
      else if (e.type === 'wallDown') this.audio.play('derrumbe');
      else if (e.type === 'wallRepair') this.audio.play('repara');
      else if (e.type === 'rise') this.audio.play('invoca');
      else if (e.type === 'hit' && e.efecto === 'critico') this.audio.play('critico');
      else if (e.type === 'fire') this.audio.play('fuego');
      else if (e.type === 'end') this.end(e.gano);
    }
    for (const fn of this.listeners) fn(events, run);
    const now = performance.now();
    if (now - this.ultimaVista > 100 || this.fase !== 'jugando') {
      this.ultimaVista = now;
      this.publish();
    }
    return events;
  }

  private publishThrottled(ms: number): void {
    const now = performance.now();
    if (now - this.ultimaVista > ms) {
      this.ultimaVista = now;
      this.publish();
    }
  }

  /** El jugador tocó (o arrastró) en el campo: el círculo se queda ahí (en la pantalla principal también). */
  tap(x: number, y: number): void {
    if (!this.run || this.fase !== 'jugando' || this.pausado) return;
    moveCursor(this.run, x, y);
    this.sinTocar = 0;
    if (!this.toco) {
      this.toco = true;
      this.publish();
    }
  }

  private end(gano: boolean): void {
    const run = this.run!;
    if (run.oleadas) {
      this.endSurvival(run);
      return;
    }
    const antes = idleUnlocked(this.meta);
    const misionesAntes = missionsUnlocked(this.meta);
    const rankingAntes = rankingUnlocked(this.meta);
    const pvpAntes = pvpUnlocked(this.meta);
    const supervivenciaAntes = survivalUnlocked(this.meta);
    const nivelAntes = this.meta.nivel;
    this.premio = finishRun(this.meta, { oro: run.oro, cobrado: this.cobrado, ausente: !circleFiring(run), reventados: run.reventados, gano, nivel: run.nivel.nivel, porTipo: run.porTipo, muroCaido: run.muro.caido, jefe: run.nivel.jefe?.kind ?? null, segundos: run.t });
    // Lo que se acaba de abrir: una tarjeta que pausa el juego hasta cerrarla.
    const abrio: [Aviso, boolean][] = [
      ['caballero', nivelAntes < CABALLERO_DESDE && this.meta.nivel >= CABALLERO_DESDE],
      ['sacerdote', nivelAntes < SACERDOTE_DESDE && this.meta.nivel >= SACERDOTE_DESDE],
      ['bruja', nivelAntes < BRUJA_DESDE && this.meta.nivel >= BRUJA_DESDE],
      ['elemento', nivelAntes < ELEMENTO_DESDE && this.meta.nivel >= ELEMENTO_DESDE],
      ['supervivencia', !supervivenciaAntes && survivalUnlocked(this.meta)],
      ['pvp', !pvpAntes && pvpUnlocked(this.meta)],
      ['ranking', !rankingAntes && rankingUnlocked(this.meta)],
      ['misiones', !misionesAntes && missionsUnlocked(this.meta)],
      ['inactivo', !antes && idleUnlocked(this.meta)],
    ];
    this.aviso = abrio.filter(([, si]) => si).map(([a]) => a);
    for (const a of this.aviso) this.anotar({ t: Date.now(), tipo: 'abre', que: a, nivel: this.meta.nivel });
    // Y el que sigue: si ganaste, el más alto (o el mismo si no avanzas); si perdiste, uno menos.
    const nivel = run.nivel.nivel;
    nextLevel(this.meta, nivel, gano);
    const b = run.nivel.jefe ? bossOf(run) : undefined;
    this.transicion = {
      gano,
      nivel,
      siguiente: this.meta.jugando,
      premio: this.premio,
      oro: run.oro,
      jefe: run.nivel.jefe ? { kind: run.nivel.jefe.kind, queda: b ? Math.max(0, b.vida / run.nivel.jefe.vida) : 0 } : null,
      falta: gano ? TRANSICION.gano : TRANSICION.perdio,
    };
    if (!this.meta.vistos.includes('primera')) this.meta.vistos.push('primera');
    this.anotar({ t: Date.now(), tipo: 'nivel', nivel, gano, segundos: Math.round(run.t), oro: Math.round(run.oro), premio: this.premio });
    this.audio.play(gano ? 'fin' : 'pierde');
    this.save();
    this.publish();
  }

  /** Modo pruebas: abre el siguiente nivel sin jugarlo (y lo empieza). */
  unlockNext(): void {
    this.meta.nivel++;
    this.meta.jugando = this.meta.nivel;
    this.save();
    this.restartRun();
  }

  /** Abre o cierra el árbol de mejoras encima del juego (mientras está abierto, el juego espera). */
  toggleTree(abierto = !this.mejorando): void {
    this.mejorando = abierto;
    this.publish();
  }

  buy(id: TalentId): boolean {
    const ok = buyTalent(this.meta, id);
    this.audio.play(ok ? 'compra' : 'error');
    if (ok) {
      this.save();
      this.anotar({ t: Date.now(), tipo: 'compra', id, a: levelOf(this.meta, id), via: 'arbol' });
      // El nivel que se juega lo toma al momento.
      this.applyToRun();
    }
    this.publish();
    return ok;
  }

  /**
   * Un botón de la barra de mejora rápida, en medio del nivel: compra un nivel del talento y la partida lo
   * toma al momento (la escena lo festeja). Si no alcanza, no hace nada (sin sonido de error: es fácil
   * tocarlo de más al mantenerlo apretado).
   */
  quickBuy(id: TalentId): boolean {
    const run = this.run;
    if (this.fase !== 'jugando' || !run || run.oleadas) return false;
    if (!buyTalent(this.meta, id)) return false;
    applyStats(run, stats(this.meta));
    this.audio.play('compra');
    this.anotar({ t: Date.now(), tipo: 'compra', id, a: levelOf(this.meta, id), via: 'barra' });
    if (!this.meta.vistos.includes('rapida')) this.meta.vistos.push('rapida');
    this.save();
    for (const fn of this.buyListeners) fn(id);
    this.publish();
    return true;
  }

  /** La escena festeja cada compra de la barra rápida. */
  onQuickBuy(fn: (id: TalentId) => void): () => void {
    this.buyListeners.push(fn);
    return () => (this.buyListeners = this.buyListeners.filter((l) => l !== fn));
  }

  /** La barra de mejora rápida midió `px` de alto: la escena sube la muralla para que no la tape. */
  setLevelInset(px: number): void {
    if (px > 0) this.abajoNivel = px;
  }

  /** Lo que la escena deja libre abajo en la partida que empieza (la Supervivencia no lleva barra). */
  get reservaNivel(): number {
    return this.siguiente === 'oleadas' ? 0 : this.abajoNivel;
  }

  private rapida(): Vista['rapida'] {
    const run = this.run;
    if (this.fase !== 'jugando' || !run || run.oleadas) return null;
    const botones = quickPicks(this.meta).map((p) => ({ ...p, nivel: levelOf(this.meta, p.id), costo: costOf(TALENT_BY_ID[p.id], levelOf(this.meta, p.id)) }));
    // La pista, la primera vez que algo te alcanza (y ya tocaste el campo: una pista a la vez).
    const pista = !this.meta.vistos.includes('rapida') && this.toco && botones.some((b) => b.costo <= this.meta.oro);
    return { botones, pista };
  }

  setSound(on: boolean): void {
    this.meta.ajustes.sonido = on;
    this.audio.enabled = on;
    this.save();
    this.publish();
  }

  setLanguage(idioma: 'es' | 'en'): void {
    this.meta.ajustes.idioma = idioma;
    locale.set(idioma);
    this.save();
    this.publish();
  }

  /** Borra todo: partida nueva como recién instalado (los ajustes se quedan). */
  reset(): void {
    const ajustes = this.meta.ajustes;
    clearRaw();
    this.meta = createMeta();
    this.meta.ajustes = ajustes;
    this.save();
    this.aviso = [];
    this.paneles.clear();
    this.restartLevel();
  }

  /** Cobra una misión (diaria o permanente) o el bono diario. Devuelve las gemas. */
  claim(id: string | 'bono'): number {
    const gemas = id === 'bono' ? claimBonus(this.meta) : claimMission(this.meta, id);
    this.audio.play(gemas > 0 ? 'gema' : 'error');
    if (gemas > 0) this.save();
    this.publish();
    return gemas;
  }

  /** Supervivencia: gasta una entrada y empieza las oleadas. */
  playSurvival(): boolean {
    if (!survivalUnlocked(this.meta) || !usarEntrada(this.meta.supervivencia, Date.now())) {
      this.audio.play('error');
      this.publish();
      return false;
    }
    this.siguiente = 'oleadas';
    this.transicion = null;
    this.mejorando = false;
    this.save();
    this.play();
    return true;
  }

  /** Terminó la Supervivencia (cayó la muralla): Runas, oro y récord. */
  private endSurvival(run: Run): void {
    const o = run.oleadas!;
    const s = this.meta.supervivencia;
    const record = o.superadas > s.record;
    s.record = Math.max(s.record, o.superadas);
    s.partidas++;
    this.meta.runas += o.bote;
    this.meta.oro += run.oro;
    this.finOleadas = { olas: o.superadas, runas: o.bote, oro: run.oro, record };
    this.fase = 'fin';
    this.audio.play(o.superadas > 0 ? 'fin' : 'pierde');
    this.save();
    this.publish();
  }

  /** Herrería: intenta mejorar una pieza (a veces sale, a veces no). */
  forge(id: PiezaId): Intento | null {
    const r = mejorar(this.meta, id, Math.random());
    this.audio.play(!r ? 'error' : r.exito ? 'repara' : 'pierde');
    if (r) {
      this.save();
      this.applyToRun();
    }
    this.publish();
    return r;
  }

  /** Modo pruebas: entradas llenas y Runas de regalo. */
  survivalRefill(): void {
    this.meta.supervivencia.entradas = ENTRADAS_MAX;
    this.meta.supervivencia.desde = Date.now();
    this.save();
    this.publish();
  }

  addRunas(n: number): void {
    this.meta.runas += n;
    this.save();
    this.publish();
  }

  /** Vuelve a publicar la vista (p. ej. cuando vuelve un intento del PvP con la ventana abierta). */
  refresh(): void {
    this.publish();
  }

  /** Un sonido suelto (la batalla del PvP los pide). */
  sonar(id: SoundId): void {
    this.audio.play(id);
  }

  /** PvP: pelea contra un rival de tu liga. La ventana anima el resultado. */
  pvpFight(rivalId: string): FightResult | null {
    const r = fight(this.meta, rivalId, Date.now(), Math.random());
    if (!r) {
      this.audio.play('error');
      return null;
    }
    this.save();
    this.publish();
    return r;
  }

  /** PvP: compra en la tienda (con medallas). */
  pvpBuy(id: ShopId): boolean {
    const ok = buyShop(this.meta, id, activeGoldPerMinute(this.meta));
    this.audio.play(ok ? 'compra' : 'error');
    if (ok) {
      this.save();
      this.publish();
    }
    return ok;
  }

  /** Ya se vio cómo te fue la semana pasada. */
  pvpAck(): void {
    this.meta.pvp.resultado = null;
    this.save();
    this.publish();
  }

  /** Modo pruebas del PvP: intentos llenos, cerrar la semana ya, medallas de regalo. */
  pvpRefill(): void {
    this.meta.pvp.intentos = INTENTOS_MAX;
    this.meta.pvp.desde = Date.now();
    this.save();
    this.publish();
  }

  pvpEndWeek(): void {
    if (!pvpUnlocked(this.meta)) return;
    syncPvp(this.meta, Date.now());
    endWeek(this.meta, Date.now());
    this.save();
    this.publish();
  }

  addMedals(n: number): void {
    this.meta.pvp.medallas += n;
    this.save();
    this.publish();
  }

  /** Modo pruebas: gemas de regalo y un día nuevo (otras diarias). */
  addGems(n: number): void {
    this.meta.gemas += n;
    this.save();
    this.publish();
  }

  newDay(): void {
    rollDaily(this.meta, Date.now(), 1 + Math.floor(Math.random() * 1e6));
    this.save();
    this.publish();
  }

  /** Modo pruebas: oro de regalo. */
  addGold(oro: number): void {
    this.meta.oro += oro;
    this.save();
    this.publish();
  }

  /** Modo pruebas: los anuncios de oro sin espera y con los del día completos. */
  resetAds(): void {
    this.meta.anuncios = { dia: '', vistos: 0, ultimo: 0 };
    this.save();
    this.publish();
  }

  /**
   * Modo pruebas: avanza la partida como si hubieras jugado `segundos` (partidas, oro, compras en el
   * árbol, niveles). Devuelve un resumen.
   */
  simulatePlay(segundos: number): SimulatedPlay {
    const r = simulatePlay(this.meta, segundos);
    this.save();
    // Con lo nuevo (nivel y tropas), vuelve a empezar el nivel que toca.
    this.restartRun();
    return r;
  }

  /** Modo pruebas: termina la partida ya. */
  endNow(): void {
    const run = this.run;
    if (!run || this.fase !== 'jugando') return;
    // Entre niveles: el que sigue, ya.
    if (this.transicion) this.transicion.falta = 0;
    else if (run.oleadas) run.muro.caido = true;
    else run.stats = { ...run.stats, duracion: run.t };
    this.step(0.0001, true);
  }

  save(): void {
    this.meta.ultimaVez = Date.now();
    saveRaw(this.meta);
    // Con el ranking abierto, tu fila se manda cada que se guarda (solo si cambió).
    if (rankingUnlocked(this.meta)) {
      void this.ranking.start();
      this.ranking.submit(rankingEntry(this.meta));
    }
  }

  /** Tu nombre en el ranking. Devuelve true si cambió. */
  setName(nombre: string): boolean {
    const limpio = cleanName(nombre);
    if (!limpio || limpio === this.meta.nombre) return false;
    this.meta.nombre = limpio;
    this.save();
    this.publish();
    return true;
  }

  private publish(): void {
    const run = this.run;
    // Las diarias cambian a medianoche (y se eligen la primera vez que se abren); el PvP recarga
    // intentos y, si cambió la semana, la cierra.
    rollDaily(this.meta, Date.now());
    if (syncPvp(this.meta, Date.now())) saveRaw(this.meta);
    if (survivalUnlocked(this.meta)) refillEntradas(this.meta.supervivencia, Date.now());
    this.vista.set({
      fase: this.fase,
      restante: run ? Math.max(0, run.stats.duracion - run.t) : 0,
      duracion: run?.stats.duracion ?? stats(this.meta).duracion,
      oroPartida: run?.oro ?? 0,
      reventados: run?.reventados ?? 0,
      nivel: run ? run.nivel.nivel : this.meta.jugando,
      total: run?.nivel.total ?? 0,
      gano: run?.gano ?? false,
      premio: this.premio,
      inactivo: this.pendiente,
      anuncio: { ...adStatus(this.meta, Date.now()), viendo: this.viendoAnuncio },
      auto: { abierto: this.meta.nivel >= ANUNCIO.desde, restante: autoBoostLeft(this.meta, Date.now()) },
      muro: run ? { ...run.muro } : null,
      jefe: run?.nivel.jefe
        ? (() => {
            const b = bossOf(run);
            return { kind: run.nivel.jefe.kind, vida: b?.vida ?? 0, max: run.nivel.jefe.vida, aturdido: (run.jefe?.aturdido ?? 0) > 0, furia: run.jefe?.furia ?? false };
          })()
        : null,
      zona: run ? run.nivel.zona : levelConfig(this.meta.jugando).zona,

      ritmoInactivo: idleUnlocked(this.meta) ? { porMinuto: idleGoldPerMinute(this.meta), horas: stats(this.meta).inactivo.horas } : null,
      supervivencia: { abierto: survivalUnlocked(this.meta), entradas: this.meta.supervivencia.entradas, max: ENTRADAS_MAX, espera: msHastaEntrada(this.meta.supervivencia, Date.now()), record: this.meta.supervivencia.record },
      oleada: run?.oleadas && this.fase === 'jugando' ? (() => {
        const o = run.oleadas!;
        const vivos = run.enemies.filter((e) => !e.cria).length;
        return { ola: Math.max(1, o.ola), restante: Math.max(0, o.restante), duracion: o.duracion, total: run.nivel.total, muertos: Math.max(0, run.salieron - vivos), bote: o.bote, pausa: o.pausa > 0, jefes: run.enemies.filter((e) => ENEMIES[e.kind].jefe).length };
      })() : null,
      finOleadas: this.fase === 'fin' ? this.finOleadas : null,
      pvp: { abierto: pvpUnlocked(this.meta) },
      mejorando: this.mejorando,
      transicion: this.transicion ? { ...this.transicion } : null,
      aviso: [...this.aviso],
      avanzar: this.meta.avanzar,
      pausa: this.pausado,
      ranking: { abierto: rankingUnlocked(this.meta), nombre: this.meta.nombre },
      misiones: { abiertas: missionsUnlocked(this.meta), listas: claimableCount(this.meta) },
      vivos: run?.enemies.length ?? 0,
      toco: this.toco,
      // Una copia: la interfaz solo se entera de un cambio si recibe un objeto nuevo.
      meta: { ...this.meta, talentos: { ...this.meta.talentos }, ajustes: { ...this.meta.ajustes }, cuenta: { ...this.meta.cuenta }, misiones: { ...this.meta.misiones }, pvp: { ...this.meta.pvp }, equipo: { niveles: { ...this.meta.equipo.niveles }, suerte: { ...this.meta.equipo.suerte } }, supervivencia: { ...this.meta.supervivencia } },
      partida: this.partida,
      rapida: this.rapida(),
      // Tu círculo descansa (no tocaste en un rato): la pista para que vuelvas.
      descansa: !!run && this.fase === 'jugando' && !this.transicion && !circleFiring(run),
      diario: this.diario ? { pregunta: this.preguntaAnimo && this.fase === 'jugando' && !this.pausado, resumen: resumenDiario(this.diario) } : null,
    });
  }
}
