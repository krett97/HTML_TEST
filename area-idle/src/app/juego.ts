// El controlador: guarda el progreso (meta), arma cada partida, recibe los toques y avisa a la
// escena (eventos de la partida) y a la interfaz (la vista, un store de Svelte).
import { writable, type Readable } from 'svelte/store';
import { TALENT_BY_ID, type TalentId } from '../core/datos';
import { buyTalent, chooseLevel, costOf, createMeta, finishRun, levelOf, loadMeta, stats, type Meta } from '../core/meta';
import { quickPicks } from '../core/rapida';
import { idleGoldPerMinute, idleReward, idleUnlocked } from '../core/inactivo';
import { simulatePlay, type SimulatedPlay } from '../core/bot';
import { claimableCount, claimBonus, claimMission, missionsUnlocked, rollDaily } from '../core/misiones';
import { createSurvivalRun } from '../core/run';
import { mejorar, type Intento, type PiezaId } from '../core/equipo';
import { ENTRADAS_MAX, msHastaEntrada, nivelBaseOlas, refillEntradas, survivalUnlocked, usarEntrada } from '../core/supervivencia';
import { applyStats, bossOf, createGuardRun, createRun, moveCursor, startGuardRun, startRun, stepRun, updateGuardRun, type Run, type RunEvent } from '../core/run';
import { BRUJA_DESDE, CABALLERO_DESDE, ELEMENTO_DESDE, ENEMIES, GUARDIA, levelConfig, SACERDOTE_DESDE, type DamageType, type EnemyKind, type ZoneId } from '../core/datos';
import { locale, detectLocale } from '../i18n';
import type { AudioEngine, SoundId } from '../services/audio';
import { buyShop, endWeek, fight, INTENTOS_MAX, pvpUnlocked, syncPvp, type FightResult, type ShopId } from '../core/pvp';
import { activeGoldPerMinute } from '../core/inactivo';
import { clearRaw, loadRaw, saveRaw } from '../services/storage';
import { RankingService } from '../services/ranking';
import { cleanName, rankingEntry, rankingUnlocked } from '../core/ranking';
import { adStatus, autoBoostLeft, canWatchAd, claimAdGold, claimAutoBoost, ANUNCIO, type EstadoAnuncio } from '../core/anuncios';
import { createAds, type AdsService } from '../services/ads';

export type Fase = 'jugando' | 'fin' | 'arbol';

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
  /** Esta partida abrió el oro por inactividad (aviso en el fin). */
  abrioInactivo: boolean;
  /** Esta partida abrió las misiones y las gemas (nivel 11). */
  abrioMisiones: boolean;
  /** Misiones abiertas y cuántas cosas hay para cobrar. */
  misiones: { abiertas: boolean; listas: number };
  /** Ranking (desde el nivel 17): si ya se abrió y tu nombre. */
  ranking: { abierto: boolean; nombre: string };
  abrioRanking: boolean;
  /** PvP (desde el nivel 19). */
  pvp: { abierto: boolean };
  /** Modo guardia andando (la pantalla principal): cuánto oro da por minuto si se revienta a todos, y si ya tienes tropas que peleen solas. */
  guardia: { porMinuto: number; tropas: boolean } | null;
  /** En la pantalla principal: el árbol de mejoras abierto encima del campo. */
  mejorando: boolean;
  /** Aún no has tocado el campo en la pantalla principal (sale la pista "toca para lanzar flechas"). */
  pistaGuardia: boolean;
  abrioPvp: boolean;
  /** Supervivencia (desde el nivel 26): si ya se abrió, entradas, cuánto falta para la siguiente y récord. */
  supervivencia: { abierto: boolean; entradas: number; max: number; espera: number; record: number };
  abrioSupervivencia: boolean;
  /** Se acaba de abrir el Caballero (nivel 21) o el Sacerdote (nivel 31). */
  abrioCaballero: boolean;
  abrioSacerdote: boolean;
  /** Se acaba de abrir la Bruja (nivel 41) o el cambio de elemento de tu círculo (nivel 45). */
  abrioBruja: boolean;
  abrioElemento: boolean;
  /** En una partida de Supervivencia: la oleada, su tiempo, cuántos van y las Runas juntadas. */
  oleada: { ola: number; restante: number; duracion: number; total: number; muertos: number; bote: number; pausa: boolean; jefes: number } | null;
  /** Cómo te fue en la Supervivencia que acaba de terminar. */
  finOleadas: { olas: number; runas: number; oro: number; record: boolean } | null;
  /** El jefe del nivel (si es de jefe): quién, su vida y si está aturdido o furioso. */
  jefe: { kind: EnemyKind; vida: number; max: number; aturdido: boolean; furia: boolean } | null;
  /** El nivel elegido en el árbol es de jefe (corona en el selector). */
  nivelDeJefe: boolean;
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
  private guardListeners: (() => void)[] = [];
  private toco = false;
  private partida = 0;
  private premio = 0;

  private pendiente: { segundos: number; oro: number; tope: boolean } | null = null;
  private abrioInactivo = false;
  private abrioMisiones = false;
  private abrioRanking = false;
  private abrioPvp = false;
  private abrioSupervivencia = false;
  private abrioCaballero = false;
  private abrioSacerdote = false;
  private abrioBruja = false;
  private abrioElemento = false;
  /** Lo que empieza con el siguiente "¡Jugar!": un nivel o la Supervivencia. */
  private siguiente: 'nivel' | 'oleadas' = 'nivel';
  private finOleadas: Vista['finOleadas'] = null;
  /** El ranking compartido (en Claude) o solo tu fila (fuera de Claude). */
  readonly ranking = new RankingService();
  /** Al abrir: quien ya jugó llega a la pantalla principal; quien es nuevo, directo a jugar. */
  fase: Fase = 'jugando';
  /** El árbol de mejoras abierto sobre la pantalla principal. */
  private mejorando = false;
  /** Lo que tapa la barra de abajo de la pantalla principal (px): la escena sube la muralla para que se vea. */
  abajo = 0;
  /** Lo mismo con la barra de mejora rápida de un nivel (px; se mide al verla, esto es lo esperado). */
  abajoNivel = 96;
  /** El oro del nivel que ya pasó a tu bolsa (cada baja paga al momento). */
  private cobrado = 0;
  private buyListeners: ((id: TalentId) => void)[] = [];
  private ultimaVista = 0;

  constructor(
    private readonly audio: AudioEngine,
    private readonly ads: AdsService = createAds(),
  ) {
    this.meta = loadMeta(loadRaw());
    this.pendiente = idleReward(this.meta, Date.now());
    this.fase = this.meta.partidas > 0 ? 'arbol' : 'jugando';
    this.audio.enabled = this.meta.ajustes.sonido;
    locale.set(this.meta.ajustes.idioma ?? detectLocale());
    this.save();
    this.publish();
  }

  /** La app vuelve del segundo plano: lo juntado mientras tanto (si fue más de un minuto). */
  resume(): void {
    const r = idleReward(this.meta, Date.now());
    if (r) this.pendiente = { segundos: (this.pendiente?.segundos ?? 0) + r.segundos, oro: (this.pendiente?.oro ?? 0) + r.oro, tope: r.tope };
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
    const r = await this.ads.showRewarded('oro');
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
    const r = await this.ads.showRewarded('elemento');
    this.viendoAnuncio = false;
    if (r.rewarded) {
      this.meta.elemento = tipo;
      this.audio.play('compra');
      this.save();
      // La guardia toma el elemento nuevo.
      if (this.run?.guardia) updateGuardRun(this.run, stats(this.meta), this.oroGuardia());
    }
    this.publish();
    return r.rewarded;
  }

  /** Ver un anuncio para tener media hora de autoapuntado rápido (si ya andaba, vuelve a empezar la media hora). */
  async watchAdAuto(): Promise<boolean> {
    if (this.viendoAnuncio || this.meta.nivel < ANUNCIO.desde || !this.ads.isReady('auto')) return false;
    this.viendoAnuncio = true;
    this.publish();
    const r = await this.ads.showRewarded('auto');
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
    if (this.run?.guardia) updateGuardRun(this.run, stats(this.meta), this.oroGuardia());
    this.publish();
  }

  /** Cobra lo juntado mientras no jugabas, ×2 si ves un anuncio completo (si no, se queda la ventana). */
  async collectIdleDouble(): Promise<number> {
    if (this.viendoAnuncio || !this.pendiente || !this.ads.isReady('doble')) return 0;
    this.viendoAnuncio = true;
    this.publish();
    const r = await this.ads.showRewarded('doble');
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

  /** La escena se apunta para saber cuándo empezar la guardia (al entrar al árbol). */
  onGuard(fn: () => void): () => void {
    this.guardListeners.push(fn);
    return () => (this.guardListeners = this.guardListeners.filter((l) => l !== fn));
  }

  /** ¿Hay tropas para la guardia? (al menos un arquero o el mago) */
  get hayTropas(): boolean {
    const s = stats(this.meta);
    return s.arqueros.cantidad > 0 || s.mago.activo;
  }

  /** Oro por baja en guardia: el 10 % de lo que de verdad ganas jugando, si se revienta a todos. */
  private oroGuardia(): number {
    return GUARDIA.eficiencia * activeGoldPerMinute(this.meta) * (GUARDIA.cada / 60);
  }

  /** Oro por minuto de la guardia (si tus tropas alcanzan a todos). */
  get ritmoGuardia(): number {
    return GUARDIA.eficiencia * activeGoldPerMinute(this.meta);
  }

  /** Empieza la guardia (la pantalla principal) en un campo de `alto` unidades: pocos enemigos, tus tropas y tu círculo si tocas. */
  startGuard(alto: number, arriba?: number): RunEvent[] {
    if (this.fase !== 'arbol') {
      if (this.run?.guardia) this.run = null;
      return [];
    }
    this.run = createGuardRun(stats(this.meta), alto, this.meta.nivel, this.oroGuardia(), Date.now(), arriba);
    return startGuardRun(this.run);
  }

  private guard(): void {
    for (const fn of this.guardListeners) fn();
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

  /** Lo llama la escena cada cuadro. */
  step(dt: number): RunEvent[] {
    const run = this.run;
    if (!run) return [];
    // El autoapuntado del anuncio anda mientras dure su media hora (se acaba solo, aunque sea a media partida).
    run.autoBoost = this.meta.autoHasta > Date.now();
    if (run.guardia) return this.stepGuard(run, dt);
    if (this.fase !== 'jugando') return [];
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

  /** La guardia: tus tropas (y tu círculo si tocas); el oro va directo a tu bolsa. Suena al reventar y cuando cae tu lluvia de flechas. */
  private stepGuard(run: Run, dt: number): RunEvent[] {
    if (this.fase !== 'arbol') return [];
    const events = stepRun(run, dt);
    if (events.some((e) => e.type === 'kill')) this.audio.play('pop');
    else if (events.some((e) => e.type === 'impact' && e.fuente === 'jugador')) this.audio.play('disparo');
    for (const fn of this.listeners) fn(events, run);
    if (run.oro > 0) {
      this.meta.oro += run.oro;
      run.oro = 0;
    }
    const now = performance.now();
    if (now - this.ultimaVista > 250) {
      this.ultimaVista = now;
      this.publish();
    }
    return events;
  }

  /** El jugador tocó (o arrastró) en el campo: el círculo se queda ahí (en la pantalla principal también). */
  tap(x: number, y: number): void {
    if (!this.run || (this.fase !== 'jugando' && !(this.fase === 'arbol' && this.run.guardia))) return;
    moveCursor(this.run, x, y);
    if (this.run.guardia) {
      if (!this.meta.vistos.includes('toqueGuardia')) {
        this.meta.vistos.push('toqueGuardia');
        this.save();
        this.publish();
      }
      return;
    }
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
    this.premio = finishRun(this.meta, { oro: run.oro, cobrado: this.cobrado, reventados: run.reventados, gano, nivel: run.nivel.nivel, porTipo: run.porTipo, muroCaido: run.muro.caido, jefe: run.nivel.jefe?.kind ?? null, segundos: run.t });
    this.abrioInactivo = !antes && idleUnlocked(this.meta);
    this.abrioMisiones = !misionesAntes && missionsUnlocked(this.meta);
    this.abrioRanking = !rankingAntes && rankingUnlocked(this.meta);
    this.abrioPvp = !pvpAntes && pvpUnlocked(this.meta);
    this.abrioSupervivencia = !supervivenciaAntes && survivalUnlocked(this.meta);
    this.abrioCaballero = nivelAntes < CABALLERO_DESDE && this.meta.nivel >= CABALLERO_DESDE;
    this.abrioSacerdote = nivelAntes < SACERDOTE_DESDE && this.meta.nivel >= SACERDOTE_DESDE;
    this.abrioBruja = nivelAntes < BRUJA_DESDE && this.meta.nivel >= BRUJA_DESDE;
    this.abrioElemento = nivelAntes < ELEMENTO_DESDE && this.meta.nivel >= ELEMENTO_DESDE;
    if (!this.meta.vistos.includes('primera')) this.meta.vistos.push('primera');
    this.fase = 'fin';
    this.audio.play(gano ? 'fin' : 'pierde');
    this.save();
    this.publish();
  }

  /** Elige el nivel (de 1 al más alto abierto) y, si `jugar`, empieza la partida. */
  playLevel(nivel: number, jugar = true): void {
    chooseLevel(this.meta, nivel);
    this.save();
    this.publish();
    if (jugar) this.play();
  }

  /** Modo pruebas: abre el siguiente nivel sin jugarlo. */
  unlockNext(): void {
    this.meta.nivel++;
    this.meta.jugando = this.meta.nivel;
    this.save();
    this.publish();
  }

  /** A la pantalla principal (el campo con la guardia), con el árbol de mejoras abierto o no. */
  home(mejorar = false): void {
    const volvia = this.fase !== 'arbol';
    this.fase = 'arbol';
    this.mejorando = mejorar;
    this.publish();
    if (volvia) this.guard();
  }

  /** Abre el árbol de mejoras (desde el fin de una partida, a la pantalla principal con el árbol abierto). */
  openTree(): void {
    this.home(true);
  }

  /** Abre o cierra el árbol sobre la pantalla principal. */
  toggleTree(abierto = !this.mejorando): void {
    this.mejorando = abierto;
    this.publish();
  }

  /** La barra de abajo de la pantalla principal midió `px` de alto. */
  setBottomInset(px: number): void {
    this.abajo = Math.max(0, px);
  }

  buy(id: TalentId): boolean {
    const ok = buyTalent(this.meta, id);
    this.audio.play(ok ? 'compra' : 'error');
    if (ok) {
      this.save();
      // La guardia toma lo comprado (si no andaba, empieza).
      if (this.fase === 'arbol') {
        if (this.run?.guardia) updateGuardRun(this.run, stats(this.meta), this.oroGuardia());
        else this.guard();
      }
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
    if (this.fase !== 'jugando' || !run || run.oleadas || run.guardia) return false;
    if (!buyTalent(this.meta, id)) return false;
    applyStats(run, stats(this.meta));
    this.audio.play('compra');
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
    if (this.fase !== 'jugando' || !run || run.oleadas || run.guardia) return null;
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
    this.fase = 'arbol';
    this.mejorando = false;
    this.publish();
    this.guard();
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
      // Si la guardia anda, toma el equipo nuevo.
      if (this.run?.guardia) updateGuardRun(this.run, stats(this.meta), this.oroGuardia());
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
    this.publish();
    // Con lo nuevo (nivel y tropas), la guardia vuelve a empezar.
    if (this.fase === 'arbol') this.guard();
    return r;
  }

  /** Modo pruebas: termina la partida ya. */
  endNow(): void {
    if (this.run?.oleadas && this.fase === 'jugando') {
      this.run.muro.caido = true;
      this.step(0.0001);
      return;
    }
    if (this.run && this.fase === 'jugando') {
      this.run.stats = { ...this.run.stats, duracion: this.run.t };
      this.step(0.0001);
    }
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
      nivel: run && this.fase !== 'arbol' ? run.nivel.nivel : this.meta.jugando,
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
      nivelDeJefe: !!levelConfig(this.meta.jugando).jefe,
      zona: run && this.fase !== 'arbol' ? run.nivel.zona : levelConfig(this.meta.jugando).zona,

      ritmoInactivo: idleUnlocked(this.meta) ? { porMinuto: idleGoldPerMinute(this.meta), horas: stats(this.meta).inactivo.horas } : null,
      abrioInactivo: this.abrioInactivo && this.fase === 'fin',
      abrioMisiones: this.abrioMisiones && this.fase === 'fin',
      abrioRanking: this.abrioRanking && this.fase === 'fin',
      abrioPvp: this.abrioPvp && this.fase === 'fin',
      abrioSupervivencia: this.abrioSupervivencia && this.fase === 'fin',
      abrioCaballero: this.abrioCaballero && this.fase === 'fin',
      abrioSacerdote: this.abrioSacerdote && this.fase === 'fin',
      abrioBruja: this.abrioBruja && this.fase === 'fin',
      abrioElemento: this.abrioElemento && this.fase === 'fin',
      supervivencia: { abierto: survivalUnlocked(this.meta), entradas: this.meta.supervivencia.entradas, max: ENTRADAS_MAX, espera: msHastaEntrada(this.meta.supervivencia, Date.now()), record: this.meta.supervivencia.record },
      oleada: run?.oleadas && this.fase === 'jugando' ? (() => {
        const o = run.oleadas!;
        const vivos = run.enemies.filter((e) => !e.cria).length;
        return { ola: Math.max(1, o.ola), restante: Math.max(0, o.restante), duracion: o.duracion, total: run.nivel.total, muertos: Math.max(0, run.salieron - vivos), bote: o.bote, pausa: o.pausa > 0, jefes: run.enemies.filter((e) => ENEMIES[e.kind].jefe).length };
      })() : null,
      finOleadas: this.fase === 'fin' ? this.finOleadas : null,
      pvp: { abierto: pvpUnlocked(this.meta) },
      guardia: run?.guardia && this.fase === 'arbol' ? { porMinuto: this.ritmoGuardia, tropas: this.hayTropas } : null,
      mejorando: this.fase === 'arbol' && this.mejorando,
      pistaGuardia: this.fase === 'arbol' && !this.meta.vistos.includes('toqueGuardia'),
      ranking: { abierto: rankingUnlocked(this.meta), nombre: this.meta.nombre },
      misiones: { abiertas: missionsUnlocked(this.meta), listas: claimableCount(this.meta) },
      vivos: run?.enemies.length ?? 0,
      toco: this.toco,
      // Una copia: la interfaz solo se entera de un cambio si recibe un objeto nuevo.
      meta: { ...this.meta, talentos: { ...this.meta.talentos }, ajustes: { ...this.meta.ajustes }, cuenta: { ...this.meta.cuenta }, misiones: { ...this.meta.misiones }, pvp: { ...this.meta.pvp }, equipo: { niveles: { ...this.meta.equipo.niveles }, suerte: { ...this.meta.equipo.suerte } }, supervivencia: { ...this.meta.supervivencia } },
      partida: this.partida,
      rapida: this.rapida(),
    });
  }
}
