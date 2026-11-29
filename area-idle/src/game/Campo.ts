// La escena: la explanada de pasto, los slimes, tu círculo donde llueven flechas, el mago con sus
// bolas de fuego y los arqueros. Solo dibuja: la partida vive en core/run.ts y la avanza el
// controlador (app/juego.ts) en cada cuadro.
import Phaser from 'phaser';
import type { Juego } from '../app/juego';
import { ENEMIES, levelConfig, TALENT_BY_ID, type EnemyKind, type TalentId, type ZoneId } from '../core/datos';
import { formatNum } from '../core/format';
import { crearFuenteNumeros, NUMEROS } from './numeros';
import { tierDe } from '../core/equipo';
import { ALLY_ROW, archerSpots, autoAiming, circleActive, FIELD_W, hidden, priestSpot, witchSpot, wizardSpot, type Forma, type Run, type RunEvent } from '../core/run';

const URLS = import.meta.glob<string>('../assets/arte/*.png', { eager: true, query: '?url', import: 'default' });

/** Profundidades (de atrás hacia adelante). */
const D = { pasto: 0, deco: 1, mancha: 2, fuego: 3, sombra: 3.5, slime: 4, aliado: 6, muro: 6.2, flecha: 6.5, destello: 7, particula: 8, numero: 9, cursor: 10 };
/** Medidas de los PNG (px) y cómo se ven en el campo (unidades). */
const MAGO = { px: 150, alto: 46 };
const ARQUERO = { px: 120, alto: 34 };
const CABALLERO = { px: 130, alto: 40 };
const SACERDOTE = { px: 130, alto: 38 };
const BRUJA = { px: 130, alto: 40 };
const VERDE_CURA = 0x7fe07a;
/** El color de tu círculo, tus flechas y su destello según el elemento que elegiste (físico: el amarillo de siempre). */
const COLOR_ELEMENTO: Record<string, number> = { fisico: 0xffd23f, fuego: 0xff8a2a, hielo: 0x9fe2ff, energia: 0x5ce1e6, muerte: 0x9a6ad8, luz: 0xfff3a0 };
const FLECHA_PX = 72;
/** Cuántas cosas a la vez, como máximo (con cientos de slimes no caben todas). */
const MAX_NUMEROS = 70;
const MAX_MANCHAS = 60;
const COLOR: Record<EnemyKind, number> = { verde: 0x8be06a, azul: 0x5cc1f2, rojo: 0xff6b5e, rey: 0xffa53a, goblin: 0x7cc35a, lobo: 0x9aa0ad, orco: 0x8aa070, orcoArquero: 0x8aa070, loboBlanco: 0xf4f6fb, arana: 0x5a3f66, esqueleto: 0xe8e0cc, loboNegro: 0x4a4a58, bandido: 0x8a5a3c, esqueletoMago: 0x8a5ad1, escorpion: 0xc06a36, bandidoDesierto: 0xe2c48c, minotauro: 0x8a5a3a, ciclope: 0x9fb4c8, liderBandido: 0xa8322c, golem: 0x9a958c, golemito: 0x9a958c, guerreroHierro: 0xb9bfcc, arqueroHierro: 0xb9bfcc, dragoncito: 0xe0603c, dragonAcero: 0x9aa3b4 };
/** Textura de cada enemigo y su ancho (el jefe va en un lienzo más grande, con corona). */
const TEXTURA: Record<EnemyKind, { key: string; base: (radio: number) => number; origenY: number }> = {
  verde: { key: 'slime_verde', base: (r) => (r * 2.3) / 96, origenY: 0.92 },
  azul: { key: 'slime_azul', base: (r) => (r * 2.3) / 96, origenY: 0.92 },
  rojo: { key: 'slime_rojo', base: (r) => (r * 2.3) / 96, origenY: 0.92 },
  rey: { key: 'jefe_rey', base: (r) => (r * 3.2) / 200, origenY: 0.91 },
  goblin: { key: 'goblin', base: (r) => (r * 2.5) / 96, origenY: 0.96 },
  lobo: { key: 'lobo', base: (r) => (r * 3) / 112, origenY: 0.93 },
  orco: { key: 'orco', base: (r) => (r * 2.5) / 112, origenY: 0.97 },
  orcoArquero: { key: 'orcoArquero', base: (r) => (r * 2.5) / 112, origenY: 0.97 },
  loboBlanco: { key: 'loboBlanco', base: (r) => (r * 4) / 140, origenY: 0.9 },
  arana: { key: 'arana', base: (r) => (r * 3.4) / 112, origenY: 0.9 },
  esqueleto: { key: 'esqueleto', base: (r) => (r * 2.6) / 96, origenY: 0.97 },
  loboNegro: { key: 'loboNegro', base: (r) => (r * 3) / 112, origenY: 0.93 },
  bandido: { key: 'bandido', base: (r) => (r * 2.6) / 96, origenY: 0.97 },
  esqueletoMago: { key: 'esqueletoMago', base: (r) => (r * 3.4) / 140, origenY: 0.95 },
  escorpion: { key: 'escorpion', base: (r) => (r * 3.2) / 120, origenY: 0.9 },
  bandidoDesierto: { key: 'bandidoDesierto', base: (r) => (r * 2.6) / 96, origenY: 0.97 },
  minotauro: { key: 'minotauro', base: (r) => (r * 2.6) / 120, origenY: 0.97 },
  ciclope: { key: 'ciclope', base: (r) => (r * 2.6) / 124, origenY: 0.97 },
  liderBandido: { key: 'liderBandido', base: (r) => (r * 3.4) / 140, origenY: 0.95 },
  golem: { key: 'golem', base: (r) => (r * 2.4) / 120, origenY: 0.97 },
  golemito: { key: 'golemito', base: (r) => (r * 2.6) / 60, origenY: 0.92 },
  guerreroHierro: { key: 'guerreroHierro', base: (r) => (r * 2.6) / 100, origenY: 0.97 },
  arqueroHierro: { key: 'arqueroHierro', base: (r) => (r * 2.6) / 100, origenY: 0.97 },
  dragoncito: { key: 'dragoncito', base: (r) => (r * 3.4) / 120, origenY: 0.85 },
  dragonAcero: { key: 'dragonAcero', base: (r) => (r * 4.4) / 180, origenY: 0.88 },
};
/** Lo que hay tirado en el pasto según la zona (clave del dibujo y su escala). */
const ADORNOS: Record<ZoneId, [string, number][]> = {
  campo: [['flor_blanca', 0.2], ['flor_roja', 0.2], ['piedra', 0.24], ['arbusto', 0.3]],
  batalla: [['espada', 0.22], ['tabla', 0.22], ['escudo', 0.26], ['piedra', 0.22], ['espada', 0.2], ['flor_blanca', 0.16]],
  pradera: [['craneo', 0.24], ['casco', 0.24], ['peto', 0.26], ['piedra', 0.22], ['craneo', 0.2], ['espada', 0.2]],
  desierto: [['cactus', 0.3], ['vasija', 0.24], ['craneo', 0.2], ['piedra', 0.22], ['cactus', 0.24]],
  montana: [['pena', 0.3], ['pino', 0.3], ['piedra', 0.24], ['pena', 0.24], ['casco', 0.2], ['pino', 0.26]],
};
/** El pasto de cada zona (la Pradera amarilla tiene hierba seca). */
const PASTO: Record<ZoneId, string> = { campo: 'pasto', batalla: 'pasto', pradera: 'pasto_amarillo', desierto: 'arena', montana: 'roca_suelo' };
const AMARILLO = 0xffd23f;
const AZUL_AUTO = 0x6cc8f5;
const FUEGO = 0xff8a2a;
const CAFE = 0x3a2518;

interface SlimeVisual {
  img: Phaser.GameObjects.Image;
  sombra: Phaser.GameObjects.Image;
  base: number;
  /** 1 al recibir un golpe; baja a 0 (el apachurrón). */
  golpe: number;
  /** 0 → 1 al aparecer. */
  nace: number;
  fase: number;
  /** El jefe en el aire: cuánto lleva del brinco y cuánto dura (0: en el piso). */
  salto: number;
  saltoDura: number;
  /** El color con que se está dibujando (maldito: morado; frenado: celeste; normal: blanco). */
  tinte?: number;
}

interface Numero {
  text: Phaser.GameObjects.BitmapText;
  vida: number;
  x: number;
  y: number;
}

interface FuegoVisual {
  /** Tierra quemada (oscura) y el borde de brasas (brilla y titila). */
  img: Phaser.GameObjects.Image;
  borde: Phaser.GameObjects.Image;
  restante: number;
  total: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

export class Campo extends Phaser.Scene {
  private pasto!: Phaser.GameObjects.TileSprite;
  /** La muralla de abajo (se repite a lo ancho), su sombra sobre el pasto y la torre del mago. */
  private muralla!: Phaser.GameObjects.TileSprite;
  private sombraMuro!: Phaser.GameObjects.Image;
  private torre!: Phaser.GameObjects.Image;
  private cursor!: Phaser.GameObjects.Graphics;
  private cursorR = 0;
  /** Si el círculo se dibujó en modo autoapuntado (azul). */
  private cursorAuto = false;
  private cursorElemento = 'fisico';
  private readonly cursorPos = { x: FIELD_W / 2, y: 280 };
  private mago!: Phaser.GameObjects.Image;
  private arqueros: Phaser.GameObjects.Image[] = [];
  /** El caballero (en el campo), su barra de vida y su tajo; el sacerdote (en la muralla). */
  private caballero!: Phaser.GameObjects.Image;
  private barraCaballero!: Phaser.GameObjects.Graphics;
  private tajo = 0;
  private sacerdote!: Phaser.GameObjects.Image;
  /** La bruja, flotando delante de la muralla. */
  private bruja!: Phaser.GameObjects.Image;
  /** La telaraña sobre cada arquero enredado. */
  private telas: (Phaser.GameObjects.Image | null)[] = [];
  private flechas!: Phaser.GameObjects.Graphics;
  private readonly slimes = new Map<number, SlimeVisual>();
  private readonly libres: SlimeVisual[] = [];
  private readonly numeros: Numero[] = [];
  private readonly numerosLibres: Phaser.GameObjects.BitmapText[] = [];
  private readonly manchas: Phaser.GameObjects.Image[] = [];
  private readonly fuegos: FuegoVisual[] = [];
  private readonly lluviaLibre: Phaser.GameObjects.Image[] = [];
  private decoraciones: Phaser.GameObjects.Image[] = [];
  private emisores!: Record<EnemyKind | 'fuego' | 'llama' | 'polvo' | 'aparece' | 'confeti' | 'piedra', Phaser.GameObjects.Particles.ParticleEmitter>;
  /** Las piedras de los rojos en el aire y la barra de vida de la muralla. */
  private piedrasG!: Phaser.GameObjects.Graphics;
  private barraMuro!: Phaser.GameObjects.Graphics;
  private zoom = 1;
  private tiempo = 0;
  /** Cuánto sube la cámara (unidades) en la pantalla principal para que la muralla quede arriba de los botones. */
  private levante = 0;
  /** Si el círculo se veía en el cuadro anterior (en guardia aparece donde tocaste, sin deslizarse). */
  private cursorVisto = false;
  private unsub: (() => void)[] = [];

  constructor(private readonly juego: Juego) {
    super('campo');
  }

  /** Alto del campo en unidades (el ancho siempre es FIELD_W). */
  get alto(): number {
    return this.scale.height / this.zoom;
  }

  preload(): void {
    for (const [path, url] of Object.entries(URLS)) this.load.image(path.slice(path.lastIndexOf('/') + 1, -4), url);
  }

  create(): void {
    this.texturas();
    crearFuenteNumeros(this);
    this.ajustarCamara();
    this.scale.on(Phaser.Scale.Events.RESIZE, this.ajustarCamara, this);

    this.pasto = this.add.tileSprite(0, 0, FIELD_W, this.alto + 400, 'pasto').setOrigin(0, 0).setTileScale(0.36).setDepth(D.pasto);
    // El arte de la muralla y la torre va a 8 px por unidad.
    this.muralla = this.add.tileSprite(0, 0, FIELD_W, ALLY_ROW, 'muralla').setOrigin(0, 0).setTileScale(1 / 8).setDepth(D.muro);
    this.sombraMuro = this.add.image(0, 0, 'rectangulo').setOrigin(0, 1).setTint(0x1e4a2a).setAlpha(0.25).setDepth(D.sombra - 0.1);
    this.torre = this.add.image(0, 0, 'torre').setOrigin(0, 1).setScale(1 / 8).setDepth(D.muro + 0.01);
    this.colocarMuralla();
    this.cursor = this.add.graphics().setDepth(D.cursor);
    this.flechas = this.add.graphics().setDepth(D.flecha);
    this.piedrasG = this.add.graphics().setDepth(D.flecha);
    this.barraMuro = this.add.graphics().setDepth(D.muro + 0.1);
    this.mago = this.add.image(0, 0, 'mago').setOrigin(0.5, 1).setScale(MAGO.alto / MAGO.px).setDepth(D.aliado).setVisible(false);
    this.sacerdote = this.add.image(0, 0, 'sacerdote').setOrigin(0.5, 1).setScale(SACERDOTE.alto / SACERDOTE.px).setDepth(D.aliado).setVisible(false);
    this.bruja = this.add.image(0, 0, 'bruja').setOrigin(0.5, 1).setScale(BRUJA.alto / BRUJA.px).setDepth(D.aliado).setVisible(false);
    this.caballero = this.add.image(0, 0, 'caballero').setOrigin(0.5, 1).setScale(CABALLERO.alto / CABALLERO.px).setDepth(D.slime + 0.5).setVisible(false);
    this.barraCaballero = this.add.graphics().setDepth(D.numero - 0.5);

    const particulas = (tint: number, extra: Phaser.Types.GameObjects.Particles.ParticleEmitterConfig = {}) =>
      this.add
        .particles(0, 0, 'gota', {
          speed: { min: 40, max: 120 },
          angle: { min: 0, max: 360 },
          scale: { start: 0.09, end: 0 },
          lifespan: { min: 260, max: 520 },
          gravityY: 120,
          tint,
          emitting: false,
          ...extra,
        })
        .setDepth(D.particula);
    this.emisores = {
      verde: particulas(COLOR.verde),
      azul: particulas(COLOR.azul),
      rojo: particulas(COLOR.rojo),
      rey: particulas(COLOR.rey, { speed: { min: 60, max: 200 }, scale: { start: 0.16, end: 0 }, lifespan: { min: 400, max: 800 } }),
      goblin: particulas(COLOR.goblin),
      lobo: particulas(COLOR.lobo),
      orco: particulas(COLOR.orco, { scale: { start: 0.11, end: 0 } }),
      orcoArquero: particulas(COLOR.orcoArquero, { scale: { start: 0.11, end: 0 } }),
      loboBlanco: particulas(COLOR.loboBlanco, { speed: { min: 60, max: 200 }, scale: { start: 0.16, end: 0 }, lifespan: { min: 400, max: 800 } }),
      arana: particulas(COLOR.arana),
      esqueleto: particulas(COLOR.esqueleto, { scale: { start: 0.11, end: 0 } }),
      loboNegro: particulas(COLOR.loboNegro),
      bandido: particulas(COLOR.bandido),
      esqueletoMago: particulas(COLOR.esqueletoMago, { speed: { min: 60, max: 200 }, scale: { start: 0.16, end: 0 }, lifespan: { min: 400, max: 800 } }),
      escorpion: particulas(COLOR.escorpion),
      bandidoDesierto: particulas(COLOR.bandidoDesierto),
      minotauro: particulas(COLOR.minotauro, { scale: { start: 0.12, end: 0 } }),
      ciclope: particulas(COLOR.ciclope, { scale: { start: 0.12, end: 0 } }),
      liderBandido: particulas(COLOR.liderBandido, { speed: { min: 60, max: 200 }, scale: { start: 0.16, end: 0 }, lifespan: { min: 400, max: 800 } }),
      golem: particulas(COLOR.golem, { scale: { start: 0.13, end: 0 } }),
      golemito: particulas(COLOR.golemito),
      guerreroHierro: particulas(COLOR.guerreroHierro, { scale: { start: 0.11, end: 0 } }),
      arqueroHierro: particulas(COLOR.arqueroHierro),
      dragoncito: particulas(COLOR.dragoncito),
      dragonAcero: particulas(COLOR.dragonAcero, { speed: { min: 60, max: 200 }, scale: { start: 0.16, end: 0 }, lifespan: { min: 400, max: 800 } }),
      piedra: particulas(0xc9c0b2, { speed: { min: 40, max: 110 }, angle: { min: 200, max: 340 }, gravityY: 300, scale: { start: 0.07, end: 0.03 }, lifespan: 500, tint: [0xc9c0b2, 0xa89e8f, 0x8a7f70] }),
      fuego: particulas(FUEGO, { speed: { min: 50, max: 140 }, scale: { start: 0.1, end: 0 }, gravityY: -30, tint: [FUEGO, AMARILLO, 0xef5a4c] }),
      llama: particulas(FUEGO, { gravityY: -90, speed: { min: 5, max: 25 }, angle: { min: 250, max: 290 }, scale: { start: 0.07, end: 0 }, lifespan: 420, tint: [FUEGO, AMARILLO] }),
      polvo: particulas(0xf3ead2, { speed: { min: 15, max: 50 }, angle: { min: 200, max: 340 }, scale: { start: 0.06, end: 0 }, lifespan: 300, gravityY: 60 }),
      // La chispa de aparición: estrellitas que giran y se apagan.
      aparece: this.add
        .particles(0, 0, 'chispa', {
          speed: { min: 18, max: 45 },
          angle: { min: 0, max: 360 },
          rotate: { start: 0, end: 180 },
          scale: { start: 0.14, end: 0 },
          lifespan: 380,
          tint: [0xffffff, 0xfff3a0, 0xffd23f],
          emitting: false,
        })
        .setDepth(D.particula),
      confeti: particulas(0xffffff, { speed: { min: 80, max: 220 }, angle: { min: 220, max: 320 }, gravityY: 260, scale: { start: 0.08, end: 0.04 }, lifespan: 1400, tint: [0xef5a4c, 0xffd23f, 0x5ec47a, 0x5cc1f2, 0xa46cf0] }),
    };


    // Se toca para mover el círculo; si se arrastra, el círculo sigue al dedo.
    this.input.on(Phaser.Input.Events.POINTER_DOWN, (p: Phaser.Input.Pointer) => this.juego.tap(p.worldX, p.worldY));
    this.input.on(Phaser.Input.Events.POINTER_MOVE, (p: Phaser.Input.Pointer) => {
      if (p.isDown) this.juego.tap(p.worldX, p.worldY);
    });

    this.unsub.push(
      this.juego.onEvents((events, run) => this.dibujar(events, run)),
      this.juego.onPlay(() => this.nuevaPartida()),
      this.juego.onGuard(() => this.nuevaGuardia()),
      this.juego.onQuickBuy((id) => this.festejarCompra(id)),
    );
    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.unsub.forEach((off) => off()));

    if (this.juego.fase === 'jugando') this.nuevaPartida();
    else this.nuevaGuardia();
  }

  /** Texturas hechas en código: la gota de las partículas, disco, anillo, rectángulo, bola de fuego y sombra. */
  private texturas(): void {
    const g = this.make.graphics({}, false);
    g.fillStyle(0xffffff).fillCircle(32, 32, 32).generateTexture('gota', 64, 64).clear();
    g.fillStyle(0xffffff).fillCircle(64, 64, 64).generateTexture('disco', 128, 128).clear();
    g.lineStyle(10, 0xffffff).strokeCircle(64, 64, 58).generateTexture('anillo', 128, 128).clear();
    g.fillStyle(0xffffff).fillRoundedRect(0, 0, 128, 48, 14).generateTexture('rectangulo', 128, 48).clear();
    // El cuadrado de la explosión del mago (y del suelo en llamas) y su borde.
    g.fillStyle(0xffffff).fillRoundedRect(0, 0, 128, 128, 18).generateTexture('cuadro', 128, 128).clear();
    g.lineStyle(7, 0xffffff).strokeRoundedRect(4, 4, 120, 120, 16).generateTexture('marco', 128, 128).clear();
    g.fillStyle(0xef5a4c).fillCircle(32, 32, 30).fillStyle(FUEGO).fillCircle(30, 30, 22).fillStyle(AMARILLO).fillCircle(27, 27, 12).generateTexture('bola', 64, 64).clear();
    // Estrellita de cuatro puntas: la chispa con que aparecen los slimes.
    g.fillStyle(0xffffff).fillPoints([0, -32, 7, -7, 32, 0, 7, 7, 0, 32, -7, 7, -32, 0, -7, -7].reduce<Phaser.Math.Vector2[]>((acc, v, i, arr) => (i % 2 ? acc : [...acc, new Phaser.Math.Vector2(arr[i]! + 32, arr[i + 1]! + 32)]), []), true).generateTexture('chispa', 64, 64).clear();
    g.fillStyle(0x1e4a2a, 0.28).fillEllipse(32, 12, 64, 24).generateTexture('sombra', 64, 24).destroy();
  }

  private ajustarCamara(): void {
    this.zoom = this.scale.width / FIELD_W;
    this.cameras.main.setOrigin(0, 0).setZoom(this.zoom).setScroll(0, this.levante);
    // Más alto que la pantalla: cuando la cámara sube (pantalla principal) también hay pasto abajo.
    this.pasto?.setSize(FIELD_W, this.alto + 400);
    if (this.muralla) this.colocarMuralla();
  }

  private colocarMuralla(): void {
    const top = this.alto - ALLY_ROW;
    this.muralla.setPosition(0, top);
    this.sombraMuro.setPosition(0, top + 9).setScale(FIELD_W / 128, 10 / 48);
    this.torre.setPosition(0, this.alto);
  }

  /** Arriba van la barra del nivel, el reloj y el oro (unos 92 px de pantalla): ahí no salen slimes ni adornos. */
  private libreArriba(): number {
    const pxPorUnidad = this.game.canvas.getBoundingClientRect().width / FIELD_W || 1;
    return 92 / pxPorUnidad;
  }

  /**
   * La cámara sube lo que tapa la barra de abajo: la de la pantalla principal, o en un nivel la de mejora
   * rápida (la Supervivencia no lleva barra).
   */
  private levanteObjetivo(): number {
    const pxPorUnidad = this.game.canvas.getBoundingClientRect().width / FIELD_W || 1;
    if (this.juego.fase === 'arbol') return Math.min(this.alto / 3, this.juego.abajo / pxPorUnidad);
    const run = this.juego.run;
    if (this.juego.fase === 'jugando' && run && !run.oleadas && !run.guardia) return Math.min(this.alto / 4, this.juego.abajoNivel / pxPorUnidad);
    return 0;
  }

  /** Flores, piedras y arbustos al azar sobre el pasto. */
  private decorar(zona: ZoneId): void {
    this.pasto.setTexture(PASTO[zona]);
    this.decoraciones.forEach((d) => d.destroy());
    this.decoraciones = [];
    const tipos = ADORNOS[zona];
    for (let i = 0; i < 16; i++) {
      const [key, scale] = tipos[i % tipos.length]!;
      const img = this.add
        .image(Phaser.Math.Between(10, FIELD_W - 10), Phaser.Math.Between(Math.ceil(this.libreArriba()), Math.max(Math.ceil(this.libreArriba()) + 20, Math.floor(this.alto - ALLY_ROW) - 6)), key)
        .setOrigin(0.5, 1)
        .setScale(scale * Phaser.Math.FloatBetween(0.8, 1.2))
        .setFlipX(Math.random() < 0.5)
        .setDepth(D.deco)
        .setAlpha(0.95);
      this.decoraciones.push(img);
    }
  }

  /** Deja el campo vacío: sin slimes, números, manchas ni fuego. */
  private limpiar(): void {
    for (const v of this.slimes.values()) this.soltar(v);
    this.slimes.clear();
    for (const n of this.numeros) this.numerosLibres.push(n.text.setVisible(false));
    this.numeros.length = 0;
    this.manchas.forEach((m) => m.destroy());
    this.manchas.length = 0;
    this.fuegos.forEach((f) => (f.img.destroy(), f.borde.destroy()));
    this.fuegos.length = 0;
  }

  /** El mago y los arqueros en su lugar (los que haya), y la muralla entera. */
  private colocarTropas(run: Run): void {
    const m = wizardSpot(run);
    this.mago.setVisible(run.stats.mago.activo).setPosition(m.x, m.y).clearTint().setAngle(0).setAlpha(1);
    const p = priestSpot(run);
    this.sacerdote.setVisible(run.stats.sacerdote.activo).setPosition(p.x, p.y).clearTint().setAngle(0).setAlpha(1);
    const b = witchSpot(run);
    this.bruja.setVisible(run.stats.bruja.activo).setPosition(b.x, b.y).clearTint().setAngle(0).setAlpha(1);
    const c = run.caballero;
    this.caballero.setVisible(!!c).setAngle(0).setAlpha(1).clearTint();
    if (c) this.caballero.setPosition(c.x, c.y);
    this.muralla.clearTint();
    this.torre.clearTint();
    this.arqueros.forEach((a) => a.destroy());
    this.arqueros = archerSpots(run).map((p) => this.add.image(p.x, p.y, this.claveEquipo('arquero', 'arqueros')).setOrigin(0.5, 1).setScale(ARQUERO.alto / ARQUERO.px).setDepth(D.aliado));
    this.aplicarEquipo();
    this.telas.forEach((t) => t?.destroy());
    this.telas = [];
    // Si compraste a media partida con la muralla caída, siguen caídos.
    if (run.muro.caido) {
      for (const img of [this.muralla, this.torre]) img.setTint(0x8a8378);
      const caido = (img: Phaser.GameObjects.Image, lado: number) => img.setTint(0x8a8a8a).setAngle(24 * lado).setAlpha(0.75);
      if (this.mago.visible) caido(this.mago, -1);
      if (this.sacerdote.visible) caido(this.sacerdote, 1);
      this.arqueros.forEach((a, i) => caido(a, i % 2 ? 1 : -1));
    }
  }

  /**
   * Compraste con la barra de mejora rápida: un anillo dorado se abre donde se nota lo comprado (tu círculo,
   * o el aliado de esa rama), sale un "+1" verde y el aliado destella.
   */
  private festejarCompra(id: TalentId): void {
    const run = this.juego.run;
    if (!run) return;
    const seccion = TALENT_BY_ID[id].seccion;
    const aliado: { p: { x: number; y: number }; img: Phaser.GameObjects.Image } | null =
      seccion === 'mago' ? { p: wizardSpot(run), img: this.mago }
      : seccion === 'sacerdote' ? { p: priestSpot(run), img: this.sacerdote }
      : seccion === 'bruja' ? { p: witchSpot(run), img: this.bruja }
      : seccion === 'caballero' && run.caballero ? { p: run.caballero, img: this.caballero }
      : seccion === 'arqueros' && this.arqueros[0] ? { p: archerSpots(run)[0]!, img: this.arqueros[0] }
      : null;
    const img = aliado?.img;
    const x = aliado ? aliado.p.x : this.cursorPos.x;
    const y = aliado ? aliado.p.y - 18 : this.cursorPos.y;
    this.anilloEn(x, y, 0xffd23f, 1.1);
    this.time.delayedCall(90, () => this.anilloEn(x, y, 0xfff3a0, 0.8));
    this.emisores.aparece.explode(10, x, y);
    this.numero(x, y - 10, 1, 0x8dff6e, 15, '+');
    if (img && img.visible && !run.muro.caido) {
      img.setTint(0xfff3a0);
      this.time.delayedCall(160, () => {
        if (!this.juego.run?.muro.caido) img.clearTint();
      });
    }
  }

  private nuevaPartida(): void {
    this.limpiar();
    // En un nivel la muralla sube sobre la barra de mejora rápida (y arriba no salen enemigos bajo el oro).
    const pxPorUnidad = this.game.canvas.getBoundingClientRect().width / FIELD_W || 1;
    this.levante = Math.min(this.alto / 4, this.juego.reservaNivel / pxPorUnidad);
    this.cameras.main.setScroll(0, this.levante);
    const events = this.juego.start(this.alto, this.levante + this.libreArriba());
    const run = this.juego.run!;
    this.decorar(run.nivel.zona);
    this.cursorPos.x = run.cursor.x;
    this.cursorPos.y = run.cursor.y;
    this.cursor.setVisible(true);
    this.colocarTropas(run);
    this.dibujar(events, run);
  }

  /** La pantalla principal (modo guardia): pocos enemigos, tus tropas y tu círculo si tocas. */
  private nuevaGuardia(): void {
    this.limpiar();
    this.levante = this.levanteObjetivo();
    this.cameras.main.setScroll(0, this.levante);
    const events = this.juego.startGuard(this.alto, this.levante + this.libreArriba());
    const run = this.juego.run;
    if (!run?.guardia) {
      this.decorar(levelConfig(this.juego.meta.jugando).zona);
      this.mago.setVisible(false);
      this.sacerdote.setVisible(false);
      this.caballero.setVisible(false);
      this.bruja.setVisible(false);
      this.cursor.setVisible(false);
      this.arqueros.forEach((a) => a.destroy());
      this.arqueros = [];
      this.muralla.clearTint();
      this.torre.clearTint();
      return;
    }
    this.decorar(run.nivel.zona);
    this.colocarTropas(run);
    this.dibujar(events, run);
  }

  /** La textura según el equipo de la Herrería: `mago`, `mago_1`… `mago_3`. */
  private claveEquipo(base: string, grupo: 'mago' | 'arqueros' | 'base'): string {
    const t = tierDe(this.juego.meta.equipo.niveles, grupo);
    return t ? `${base}_${t}` : base;
  }

  /** Viste al mago, a los arqueros, la muralla y la torre con su etapa de equipo (si cambió). */
  private equipoVisto = '';
  private aplicarEquipo(): void {
    const n = this.juego.meta.equipo.niveles;
    const clave = `${tierDe(n, 'mago')}${tierDe(n, 'arqueros')}${tierDe(n, 'base')}${this.arqueros.length}`;
    if (clave === this.equipoVisto) return;
    this.equipoVisto = clave;
    this.mago.setTexture(this.claveEquipo('mago', 'mago'));
    for (const a of this.arqueros) a.setTexture(this.claveEquipo('arquero', 'arqueros'));
    this.muralla.setTexture(this.claveEquipo('muralla', 'base'));
    this.torre.setTexture(this.claveEquipo('torre', 'base'));
  }

  update(_time: number, deltaMs: number): void {
    const dt = Math.min(0.05, deltaMs / 1000);
    this.tiempo += dt;
    this.juego.step(dt);
    this.aplicarEquipo();
    const run = this.juego.run;
    // Si compraste tropas (en guardia, o con la barra de mejora rápida en un nivel), se acomodan.
    if (run && (this.arqueros.length !== run.stats.arqueros.cantidad || this.mago.visible !== run.stats.mago.activo || this.sacerdote.visible !== run.stats.sacerdote.activo || this.bruja.visible !== run.stats.bruja.activo || this.caballero.visible !== !!run.caballero)) this.colocarTropas(run);
    // La cámara sube (pantalla principal) o baja (un nivel) suave; en guardia, los enemigos no pasean bajo el oro.
    const objetivo = this.levanteObjetivo();
    if (Math.abs(objetivo - this.levante) > 0.05) {
      this.levante += (objetivo - this.levante) * (1 - Math.pow(0.002, dt));
      this.cameras.main.setScroll(0, this.levante);
    }
    if (run?.guardia) run.arriba = Math.min(run.h / 3, objetivo + this.libreArriba());
    if (run) {
      this.moverSlimes(run, dt);
      this.dibujarCursor(run, dt);
      this.dibujarFlechas(run);
      this.dibujarPiedras(run);
      this.dibujarBarraMuro(run);
      this.dibujarCaballero(run, dt);
      // La bruja flota (sube y baja despacio).
      if (this.bruja.visible) this.bruja.setY(witchSpot(run).y - 3 - Math.sin(this.tiempo * 2.2) * 3);
    } else {
      this.caballero.setVisible(false);
      this.barraCaballero.clear();
    }
    this.moverNumeros(dt);
    this.moverFuegos(dt);
  }

  // ---- Slimes ----

  private tomar(kind: EnemyKind): SlimeVisual {
    const v = this.libres.pop();
    const t = TEXTURA[kind];
    const base = t.base(ENEMIES[kind].radio);
    if (v) {
      v.img.setTexture(t.key).setOrigin(0.5, t.origenY).clearTint().setVisible(true);
      v.tinte = 0xffffff;
      v.sombra.setVisible(true);
      v.base = base;
      v.salto = 0;
      v.saltoDura = 0;
      return v;
    }
    return {
      img: this.add.image(0, 0, t.key).setOrigin(0.5, t.origenY),
      sombra: this.add.image(0, 0, 'sombra').setDepth(D.sombra),
      base,
      golpe: 0,
      nace: 0,
      fase: 0,
      salto: 0,
      saltoDura: 0,
    };
  }

  private soltar(v: SlimeVisual): void {
    v.img.setVisible(false);
    v.sombra.setVisible(false);
    this.libres.push(v);
  }

  private moverSlimes(run: Run, dt: number): void {
    for (const e of run.enemies) {
      const v = this.slimes.get(e.id);
      if (!v) continue;
      v.nace = Math.min(1, v.nace + dt * 6);
      v.golpe = Math.max(0, v.golpe - dt * 7);
      // Saltitos: cada uno a su ritmo (el jefe, más lento y pesado).
      const jefe = run.jefe?.id === e.id;
      const salto = Math.abs(Math.sin(this.tiempo * (jefe ? 2.5 : 5) + v.fase));
      const aplasta = 1 - salto;
      const s = v.base * (v.nace < 1 ? Phaser.Math.Easing.Back.Out(v.nace) : 1);
      // El brinco del jefe: sube en arco y su sombra se queda en el piso.
      let alto = 0;
      if (v.saltoDura > 0) {
        v.salto += dt;
        // El Dragón de acero vuela mucho más alto que el brinco del Rey.
        alto = Math.sin(Math.PI * Math.min(1, v.salto / v.saltoDura)) * (run.jefe?.def.mueve === 'vuelo' ? 110 : 46);
        if (v.salto >= v.saltoDura) v.saltoDura = 0;
      }
      // Los que vuelan van arriba de su sombra, aleteando.
      if (ENEMIES[e.kind].vuela) alto += 18 + Math.sin(this.tiempo * 6 + v.fase) * 3;
      // Maldito por la bruja: morado; frenado por el hielo: celeste (los jefes, además, rojizos en furia).
      const maldito = (e.maldito ?? 0) > run.t;
      const frio = !!e.lento && e.lento.hasta > run.t;
      const tinte = maldito ? 0xd6b8ff : frio ? 0xb8e8ff : 0xffffff;
      if (jefe) v.img.setTint(run.jefe!.furia && Math.sin(this.tiempo * 12) > 0 ? 0xff8a80 : tinte);
      else if (tinte !== v.tinte) {
        v.tinte = tinte;
        if (tinte !== 0xffffff) v.img.setTint(tinte);
        else v.img.clearTint();
      }
      // Bajo la arena (escorpión) apenas se ve; a media teletransportación (Esqueleto Mago), nada.
      const oculto = hidden(run, e);
      const alfa = !oculto ? 1 : jefe ? 0 : 0.18;
      v.img.setAlpha(alfa);
      v.sombra.setVisible(!oculto);
      v.img
        .setPosition(e.x, e.y - salto * (jefe ? 3.5 : 2.4) - alto)
        .setScale(s * (1 + 0.08 * aplasta + 0.25 * v.golpe), s * (1 - 0.08 * aplasta - 0.2 * v.golpe))
        .setDepth(D.slime + e.y / 10000)
        .setFlipX(e.vx < 0);
      v.sombra.setPosition(e.x, e.y + 1).setScale(((ENEMIES[e.kind].radio * 2) / 64) * (1 - 0.2 * salto) * (1 - alto / 120), 0.3);
    }
  }

  // ---- Lo que pasa en la partida ----

  private dibujar(events: RunEvent[], run: Run): void {
    let numeros = 0;
    for (const e of events) {
      switch (e.type) {
        case 'spawn': {
          const v = this.tomar(e.kind);
          v.nace = 0;
          v.golpe = 0;
          v.fase = Math.random() * Math.PI * 2;
          v.img.setPosition(e.x, e.y);
          this.slimes.set(e.id, v);
          this.aparicion(e.x, e.y);
          break;
        }
        case 'hit': {
          const v = this.slimes.get(e.id);
          if (v) v.golpe = 1;
          // Contra una debilidad, número grande y rojizo; contra una fortaleza, chico y gris.
          // Un crítico de tus flechas: número rosa y grande.
          const color = e.efecto === 'critico' ? 0xff5ad2 : e.efecto === 'debil' ? 0xff7043 : e.efecto === 'fuerte' ? 0xa0a8b8 : e.fuente === 'fuego' ? 0xffb15c : 0xffffff;
          const tamano = e.efecto === 'critico' ? 11.5 : e.efecto === 'debil' ? 10.5 : e.efecto === 'fuerte' ? 6.5 : 8;
          // Al jefe aturdido: números dorados y grandes (le duele doble).
          const aturdido = run.jefe?.id === e.id && run.jefe.aturdido > 0;
          const alto = run.jefe?.id === e.id ? 30 : 10;
          if (aturdido) this.numero(e.x, e.y - alto, e.danio, 0xffd23f, 12);
          else if (numeros++ < 30 || run.jefe?.id === e.id || e.efecto === 'critico') this.numero(e.x, e.y - alto, e.danio, color, tamano);
          break;
        }
        case 'kill': {
          const v = this.slimes.get(e.id);
          if (v) {
            this.soltar(v);
            this.slimes.delete(e.id);
          }
          if (ENEMIES[e.kind].jefe) {
            // ¡Cayó el jefe! Gran explosión de baba, confeti y sacudida.
            for (let i = 0; i < 4; i++) this.time.delayedCall(i * 80, () => this.emisores[e.kind].explode(25, e.x + Phaser.Math.Between(-20, 20), e.y - 20));
            this.emisores.confeti.explode(40, e.x, e.y - 30);
            this.sacudir(380, 0.005);
            this.cameras.main.flash(300, 255, 220, 160);
            for (let i = 0; i < 5; i++) this.mancha(e.x + Phaser.Math.Between(-25, 25), e.y + Phaser.Math.Between(-10, 10), COLOR[e.kind]);
          } else this.emisores[e.kind].explode(e.kind === 'azul' ? 12 : 8, e.x, e.y - 6);
          this.mancha(e.x, e.y, COLOR[e.kind]);
          // En guardia, lo que sale es el oro que da cada uno.
          if (run.guardia) this.numero(e.x, e.y - 12, e.oro, 0xffc93c, 9, '+');
          else if (numeros++ < 30) this.numero(e.x, e.y - 12, e.danio, 0xffe27a);
          break;
        }
        case 'shot':
          if (e.fuente === 'mago') this.bolaDeFuego(e.x, e.y, e.demora);
          else if (e.fuente === 'sacerdote') this.columnaDeLuz(e.x, e.y, e.forma.tipo === 'circulo' ? e.forma.r : 18, e.demora);
          else if (e.forma.tipo === 'circulo') this.lluvia(e.x, e.y, e.forma.r, e.demora, run.stats.elemento === 'fisico' ? null : COLOR_ELEMENTO[run.stats.elemento]!);
          break;
        case 'impact':
          this.impacto(e.x, e.y, e.forma, e.fuente === 'mago', e.fuente === 'sacerdote', e.fuente === 'jugador' ? COLOR_ELEMENTO[run.stats.elemento] : undefined);
          break;
        case 'knightHit': {
          // Un tajo: se inclina hacia el blanco y queda una media luna blanca.
          this.tajo = 0.2;
          this.caballero.setFlipX(e.tx < e.x);
          const ang = Math.atan2(e.ty - e.y + 14, e.tx - e.x);
          const arco = this.add.graphics().setDepth(D.destello);
          arco.lineStyle(4, 0xffffff, 0.95).beginPath().arc(e.x, e.y - 14, 18, ang - 1.1, ang + 1.1).strokePath();
          arco.lineStyle(2, AMARILLO, 0.9).beginPath().arc(e.x, e.y - 14, 22, ang - 0.9, ang + 0.9).strokePath();
          this.tweens.add({ targets: arco, alpha: 0, duration: 200, ease: 'Quad.out', onComplete: () => arco.destroy() });
          break;
        }
        case 'darkRay': {
          // Un rayo de oscuridad: morado oscuro con el centro claro; se desvanece rápido.
          const g = this.add.graphics().setDepth(D.destello);
          g.lineStyle(e.ancho + 6, 0x2e1a46, 0.35).lineBetween(e.x0, e.y0, e.x1, e.y1);
          g.lineStyle(e.ancho, 0x7a3fb8, 0.85).lineBetween(e.x0, e.y0, e.x1, e.y1);
          g.lineStyle(Math.max(2, e.ancho * 0.3), 0xe0c8ff, 1).lineBetween(e.x0, e.y0, e.x1, e.y1);
          this.tweens.add({ targets: g, alpha: 0, duration: 260, ease: 'Quad.in', onComplete: () => g.destroy() });
          const orbe = this.add.image(e.x0, e.y0, 'disco').setTint(0x7a3fb8).setAlpha(0.9).setScale(0.12).setDepth(D.destello);
          this.tweens.add({ targets: orbe, scale: 0.26, alpha: 0, duration: 240, onComplete: () => orbe.destroy() });
          break;
        }
        case 'knightDown':
          // Cae (queda tirado y transparente) hasta que vuelve a la muralla.
          this.emisores.polvo.explode(10, e.x, e.y);
          this.tweens.killTweensOf(this.caballero);
          this.tweens.add({ targets: this.caballero, angle: this.caballero.flipX ? -85 : 85, alpha: 0.35, duration: 260, ease: 'Quad.in' });
          break;
        case 'knightUp':
          this.tweens.killTweensOf(this.caballero);
          this.caballero.setAngle(0).setAlpha(1).setPosition(e.x, e.y);
          this.emisores.aparece.explode(14, e.x, e.y - 16);
          break;
        case 'heal':
          // La cura del sacerdote: destellos verdes y "+N" en el caballero o a lo largo de la muralla.
          if (e.a === 'caballero') {
            this.emisores.aparece.explode(8, e.x, e.y - 20);
            this.numero(e.x, e.y - 44, e.n, VERDE_CURA, 8, '+');
          } else {
            for (const img of [this.muralla, this.torre]) img.setTint(0xc8f5b8);
            this.time.delayedCall(220, () => {
              if (!this.juego.run?.muro.caido) for (const img of [this.muralla, this.torre]) img.clearTint();
            });
            for (let i = 0; i < 4; i++) this.emisores.aparece.explode(3, 50 + i * 85, this.alto - ALLY_ROW + 6);
            this.numero(e.x, e.y - 40, e.n, VERDE_CURA, 8, '+');
          }
          break;
        case 'fire': {
          const img = this.add.image(e.x, e.y, 'cuadro').setTint(0x5a240c).setAlpha(0.4).setScale(e.w / 128, e.h / 128).setDepth(D.fuego);
          const borde = this.add.image(e.x, e.y, 'marco').setTint(0xff7a1a).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0.9).setScale(e.w / 128, e.h / 128).setDepth(D.fuego);
          this.fuegos.push({ img, borde, restante: e.duracion, total: e.duracion, x: e.x, y: e.y, w: e.w, h: e.h });
          break;
        }
        case 'volley': {
          const a = this.arqueros[e.arquero];
          if (a) {
            const y = archerSpots(run)[e.arquero]?.y ?? a.y;
            this.tweens.killTweensOf(a);
            a.setY(y);
            this.tweens.add({ targets: a, y: y - 3, duration: 70, yoyo: true, ease: 'Quad.out' });
          }
          break;
        }
        case 'sling': {
          // Tira algo (se encoge al soltarlo) o, si es un orco pegado a la muralla, la golpea.
          const v = this.slimes.get(e.id);
          if (v) v.golpe = e.tipo === 'golpe' ? 1 : 0.7;
          if (e.tipo === 'golpe') this.emisores.piedra.explode(5, e.x, this.alto - ALLY_ROW + 8);
          else this.emisores.polvo.explode(3, e.x, e.y - 4);
          break;
        }
        case 'wallHit': {
          this.emisores.piedra.explode(7, e.x, e.y);
          for (const img of [this.muralla, this.torre]) img.setTint(0xffa090);
          this.time.delayedCall(90, () => {
            if (!this.juego.run?.muro.caido) for (const img of [this.muralla, this.torre]) img.clearTint();
          });
          // Solo los golpes fuertes (jefes) mueven un poco la pantalla; los normales, no.
          if (e.danio >= 10) this.sacudir(90, 0.0015);
          break;
        }
        case 'bossJump': {
          const v = this.slimes.get(e.id);
          if (run.jefe?.def.mueve === 'teletransporte') {
            // Se desvanece en llamas y reaparece en otro lado entre llamas.
            this.emisores.llama.explode(18, e.x, e.y - 20);
            this.anilloEn(e.x, e.y - 10, FUEGO, 0.5);
            this.time.delayedCall(e.dura * 1000, () => {
              this.emisores.llama.explode(18, e.tx, e.ty - 20);
              this.anilloEn(e.tx, e.ty - 10, FUEGO, 0.5);
            });
            if (v) v.golpe = 0.8;
            break;
          }
          const embiste = run.jefe?.def.mueve === 'embestida';
          if (v) {
            // El Rey brinca en arco; el Lobo embiste por el piso (se estira y deja una estela de polvo).
            v.salto = 0;
            v.saltoDura = embiste ? 0 : e.dura;
            v.golpe = embiste ? -0.6 : 0.8;
          }
          if (embiste) {
            const pasos = 8;
            for (let i = 0; i <= pasos; i++) {
              const t = i / pasos;
              this.time.delayedCall(t * e.dura * 1000, () => this.emisores.polvo.explode(4, e.x + (e.tx - e.x) * t, e.y + (e.ty - e.y) * t));
            }
          } else this.emisores.polvo.explode(10, e.x, e.y);
          break;
        }
        case 'bossStun':
          // Cae de golpe: polvo, anillo y sacudida. Queda aturdido (estrellitas).
          this.emisores.polvo.explode(24, e.x, e.y);
          this.anilloEn(e.x, e.y, 0xffffff, 0.55);
          this.sacudir(140, 0.0025);
          break;
        case 'bossSummon': {
          const v = this.slimes.get(e.id);
          if (v) v.golpe = 1;
          this.emisores.aparece.explode(16, e.x, e.y - 20);
          break;
        }
        case 'bossThrow': {
          const v = this.slimes.get(e.id);
          if (v) v.golpe = 0.9;
          break;
        }
        case 'burrow':
        case 'surface':
          // El escorpión se mete o sale de la arena: polvo.
          this.emisores.polvo.explode(e.type === 'burrow' ? 8 : 10, e.x, e.y);
          break;
        case 'charge': {
          // El minotauro arranca a embestir: bufido de polvo.
          const v = this.slimes.get(e.id);
          if (v) v.golpe = -0.6;
          this.emisores.polvo.explode(12, e.x, e.y);
          break;
        }
        case 'wave':
          // Empieza una oleada: chispas a lo ancho del campo.
          for (let i = 0; i < 5; i++) this.emisores.aparece.explode(6, 40 + i * 70, run.arriba + 30);
          break;
        case 'waveClear':
          // Oleada aguantada: confeti.
          for (let i = 0; i < 3; i++) this.time.delayedCall(i * 90, () => this.emisores.confeti.explode(12, 80 + i * 100, this.alto - 70));
          break;
        case 'armorBreak': {
          // Se le cae la armadura: chispas grises y un destello.
          const v = this.slimes.get(e.id);
          if (v) v.golpe = 1;
          this.emisores.piedra.explode(10, e.x, e.y - 10);
          this.anilloEn(e.x, e.y - 8, 0xdfe5ee, 0.35);
          break;
        }
        case 'rise': {
          // El esqueleto se vuelve a armar: polvo, huesitos y un destello.
          const v = this.slimes.get(e.id);
          if (v) v.golpe = 1;
          this.emisores.polvo.explode(10, e.x, e.y);
          this.emisores.esqueleto.explode(8, e.x, e.y - 10);
          this.anilloEn(e.x, e.y - 6, 0xe8e0cc, 0.3);
          break;
        }
        case 'web': {
          // Un arquero queda enredado: telaraña encima y se pone gris hasta soltarse.
          const a = this.arqueros[e.arquero];
          if (!a) break;
          this.telas[e.arquero]?.destroy();
          const tela = this.add.image(a.x, a.y - 14, 'telarana').setScale(0.42).setDepth(D.flecha).setAlpha(0.95);
          this.telas[e.arquero] = tela;
          a.setTint(0xb8b8c8);
          this.tweens.add({ targets: tela, alpha: 0, delay: e.dura * 1000 - 300, duration: 300, onComplete: () => {
            tela.destroy();
            if (this.telas[e.arquero] === tela) {
              this.telas[e.arquero] = null;
              this.arqueros[e.arquero]?.clearTint();
            }
          } });
          break;
        }
        case 'bossRage':
          this.cameras.main.flash(260, 255, 90, 70);
          this.sacudir(220, 0.003);
          break;
        case 'wallDown':
          this.derrumbe(run);
          break;
        case 'wallRepair': {
          // El albañil la parcha: destello verde y polvito a lo largo de la muralla.
          for (const img of [this.muralla, this.torre]) img.setTint(0xa8f0a0);
          this.time.delayedCall(260, () => {
            if (!this.juego.run?.muro.caido) for (const img of [this.muralla, this.torre]) img.clearTint();
          });
          const y = this.alto - ALLY_ROW;
          for (let i = 0; i < 6; i++) this.time.delayedCall(i * 50, () => this.emisores.polvo.explode(4, 30 + i * 60, y));
          this.emisores.aparece.explode(14, FIELD_W / 2, y - 10);
          break;
        }
        case 'end':
          if (e.gano) {
            // ¡Nivel superado! Destello y confeti desde abajo.
            this.cameras.main.flash(260, 255, 250, 210);
            for (let i = 0; i < 5; i++) this.time.delayedCall(i * 90, () => this.emisores.confeti.explode(14, 40 + i * 70, this.alto - 60));
          } else {
            // Se acabó el tiempo: un destello rojizo y los slimes que quedan se quedan saltando.
            this.cameras.main.flash(260, 255, 120, 100);
            this.sacudir(140, 0.0015);
          }
          break;
      }
    }
  }

  /** Cayó la muralla: se pone gris, sale polvo, y el mago y los arqueros quedan fuera de combate. */
  private derrumbe(run: Run): void {
    for (const img of [this.muralla, this.torre]) img.setTint(0x8a8378);
    const y = this.alto - ALLY_ROW + 16;
    for (let i = 0; i < 8; i++) this.time.delayedCall(i * 50, () => this.emisores.piedra.explode(10, 20 + i * 45, y));
    for (let i = 0; i < 6; i++) this.emisores.polvo.explode(10, 30 + i * 60, y);
    this.sacudir(260, 0.003);
    const caer = (img: Phaser.GameObjects.Image, lado: number) => {
      this.tweens.killTweensOf(img);
      img.setTint(0x8a8a8a);
      this.tweens.add({ targets: img, angle: 24 * lado, y: img.y + 6, alpha: 0.75, duration: 280, ease: 'Quad.in' });
    };
    if (this.mago.visible) caer(this.mago, -1);
    if (this.sacerdote.visible) caer(this.sacerdote, 1);
    this.arqueros.forEach((a, i) => caer(a, i % 2 ? 1 : -1));
    void run;
  }

  /** Las piedras de los rojos: vuelan en arco hasta la muralla. */
  private dibujarPiedras(run: Run): void {
    const g = this.piedrasG.clear();
    for (const p of run.piedras) {
      const total = Math.hypot(p.tx - p.sx, p.ty - p.sy) || 1;
      const avance = 1 - Math.hypot(p.tx - p.x, p.ty - p.y) / total;
      if (p.tipo === 'baba') {
        // La bola de baba del Rey: grande, naranja, con brillo, en un arco alto.
        const y = p.y - Math.sin(Math.PI * avance) * 70;
        g.fillStyle(CAFE).fillCircle(p.x, y, 6.5);
        g.fillStyle(COLOR.rey).fillCircle(p.x, y, 5.2);
        g.fillStyle(0xffd59a).fillCircle(p.x - 1.6, y - 1.6, 1.8);
        continue;
      }
      if (p.tipo === 'hoz') {
        // La hoz del Lobo: gira en el aire (media luna plateada con mango).
        const y = p.y - Math.sin(Math.PI * avance) * 40;
        const a = this.tiempo * 14;
        g.lineStyle(4.6, CAFE).beginPath().arc(p.x, y, 7, a, a + 2.4).strokePath();
        g.lineStyle(2.6, 0xdfe5ee).beginPath().arc(p.x, y, 7, a, a + 2.4).strokePath();
        g.lineStyle(2.4, 0xb2733a).lineBetween(p.x, y, p.x + Math.cos(a + 3.6) * 8, y + Math.sin(a + 3.6) * 8);
        continue;
      }
      if (p.tipo === 'llamarada') {
        // Llamarada de dragón: bola de fuego chica con estela, en un arco bajo.
        const y = p.y - Math.sin(Math.PI * avance) * 20;
        g.fillStyle(0xef5a4c, 0.45).fillCircle(p.x - (p.tx - p.sx) * 0.02, y - 3, 5.5);
        g.fillStyle(FUEGO).fillCircle(p.x, y, 4.2);
        g.fillStyle(AMARILLO).fillCircle(p.x, y, 2);
        continue;
      }
      if (p.tipo === 'bolaFuego') {
        // Bola de fuego del Esqueleto Mago: grande, naranja con centro amarillo, en un arco alto.
        const y = p.y - Math.sin(Math.PI * avance) * 60;
        g.fillStyle(0xef5a4c, 0.5).fillCircle(p.x, y, 8.5);
        g.fillStyle(FUEGO).fillCircle(p.x, y, 6.2);
        g.fillStyle(AMARILLO).fillCircle(p.x - 1, y - 1, 3.2);
        continue;
      }
      if (p.tipo === 'roca') {
        // La roca del cíclope: grande y gris, en un arco alto y lento.
        const y = p.y - Math.sin(Math.PI * avance) * 70;
        g.fillStyle(CAFE).fillCircle(p.x, y, 7.5);
        g.fillStyle(0xa89e8f).fillCircle(p.x, y, 6.3);
        g.fillStyle(0xc9c0b2).fillCircle(p.x - 2, y - 2, 2.4);
        continue;
      }
      if (p.tipo === 'cimitarra') {
        // Cimitarra girando (media luna plateada), en un arco bajo.
        const y = p.y - Math.sin(Math.PI * avance) * 22;
        const a = this.tiempo * 16;
        g.lineStyle(3.6, CAFE).beginPath().arc(p.x, y, 5.5, a, a + 2.2).strokePath();
        g.lineStyle(2, 0xdfe5ee).beginPath().arc(p.x, y, 5.5, a, a + 2.2).strokePath();
        continue;
      }
      if (p.tipo === 'telarana') {
        // Bola de telaraña blanca con su hilo hacia atrás, en un arco alto.
        const y = p.y - Math.sin(Math.PI * avance) * 50;
        g.fillStyle(CAFE).fillCircle(p.x, y, 4.2);
        g.fillStyle(0xf4f4f8).fillCircle(p.x, y, 3.3);
        g.lineStyle(0.8, 0xc8c8d4).strokeCircle(p.x, y, 1.8);
        continue;
      }
      if (p.tipo === 'daga') {
        // Daga girando, en un arco bajo.
        const y = p.y - Math.sin(Math.PI * avance) * 18;
        const a = this.tiempo * 18;
        const cx = Math.cos(a);
        const cy = Math.sin(a);
        g.lineStyle(2.4, CAFE).lineBetween(p.x - cx * 5, y - cy * 5, p.x + cx * 5, y + cy * 5);
        g.lineStyle(1.3, 0xdfe5ee).lineBetween(p.x, y, p.x + cx * 5, y + cy * 5);
        g.lineStyle(1.3, 0xb2733a).lineBetween(p.x - cx * 5, y - cy * 5, p.x, y);
        continue;
      }
      if (p.tipo === 'flechaHierro') {
        // Flecha de hierro: corta, gris oscuro, en línea casi recta.
        const ang = Math.atan2(p.ty - p.sy, p.tx - p.sx);
        const cx = Math.cos(ang);
        const cy = Math.sin(ang);
        g.lineStyle(2.2, CAFE).lineBetween(p.x - cx * 9, p.y - cy * 9, p.x, p.y);
        g.lineStyle(1.1, 0x8d93a6).lineBetween(p.x - cx * 9, p.y - cy * 9, p.x, p.y);
        g.fillStyle(0xdfe5ee).fillTriangle(p.x + cx * 3, p.y + cy * 3, p.x - cy * 2, p.y + cx * 2, p.x + cy * 2, p.y - cx * 2);
        continue;
      }
      if (p.tipo === 'lanza' || p.tipo === 'flecha') {
        // Lanza (larga, de madera) o flecha de orco (oscura): apuntan hacia donde van, en un arco bajo.
        const alto = p.tipo === 'lanza' ? 30 : 16;
        const y = p.y - Math.sin(Math.PI * avance) * alto;
        // Dirección: la del camino recto, inclinada por el arco (sube al principio, baja al final).
        const ang = Math.atan2((p.ty - p.sy) / total - (Math.cos(Math.PI * avance) * alto * Math.PI) / total, (p.tx - p.sx) / total);
        const largo = p.tipo === 'lanza' ? 14 : 10;
        const cx = Math.cos(ang);
        const cy = Math.sin(ang);
        const color = p.tipo === 'lanza' ? 0xb2733a : 0x4a3b30;
        g.lineStyle(p.tipo === 'lanza' ? 2.6 : 2, CAFE).lineBetween(p.x - cx * largo, y - cy * largo, p.x, y);
        g.lineStyle(p.tipo === 'lanza' ? 1.4 : 1, color).lineBetween(p.x - cx * largo, y - cy * largo, p.x, y);
        g.fillStyle(0xdfe5ee).fillTriangle(p.x + cx * 3.5, y + cy * 3.5, p.x - cy * 2, y + cx * 2, p.x + cy * 2, y - cx * 2);
        continue;
      }
      const y = p.y - Math.sin(Math.PI * avance) * 34;
      g.fillStyle(CAFE).fillCircle(p.x, y, 2.6);
      g.fillStyle(0xa89e8f).fillCircle(p.x, y, 1.8);
      g.fillStyle(0xffffff, 0.6).fillCircle(p.x - 0.6, y - 0.6, 0.6);
    }
    // Estrellitas girando sobre el jefe aturdido.
    const jefe = run.jefe && run.jefe.aturdido > 0 ? run.enemies.find((e) => e.id === run.jefe!.id) : undefined;
    if (jefe) {
      for (let i = 0; i < 3; i++) {
        const a = this.tiempo * 5 + (i * Math.PI * 2) / 3;
        const x = jefe.x + Math.cos(a) * 16;
        const y = jefe.y - 46 + Math.sin(a) * 5;
        g.fillStyle(CAFE).fillCircle(x, y, 3.2);
        g.fillStyle(0xffd23f).fillCircle(x, y, 2.4);
      }
    }
  }

  private anilloEn(x: number, y: number, tint: number, escala: number): void {
    const anillo = this.add.image(x, y, 'anillo').setTint(tint).setAlpha(0.9).setScale(escala * 0.4).setDepth(D.destello);
    this.tweens.add({ targets: anillo, scale: escala, alpha: 0, duration: 320, ease: 'Quad.out', onComplete: () => anillo.destroy() });
  }

  /** Barra de vida de la muralla (en su cara, a la derecha de la torre): sale cuando hay rojos o ya recibió daño. */
  private dibujarBarraMuro(run: Run): void {
    const g = this.barraMuro.clear();
    const m = run.muro;
    if (run.nivel.rojos <= 0 && m.vida >= m.max) return;
    const x = 56;
    const w = FIELD_W - x - 10;
    const y = this.alto - 11;
    const parte = m.max > 0 ? m.vida / m.max : 0;
    g.fillStyle(CAFE).fillRoundedRect(x - 1.2, y - 1.2, w + 2.4, 7.4, 3.5);
    g.fillStyle(0x5a3a2a).fillRoundedRect(x, y, w, 5, 2.5);
    if (parte > 0) g.fillStyle(parte > 0.5 ? 0x7fd36a : parte > 0.25 ? 0xffd23f : 0xef5a4c).fillRoundedRect(x, y, Math.max(5, w * parte), 5, 2.5);
  }

  /** Un slime aparece: chispa de estrellitas y un anillo blanco que se abre (lo demás lo hace el rebote al nacer). */
  private aparicion(x: number, y: number): void {
    this.emisores.aparece.explode(5, x, y - 6);
    const anillo = this.add.image(x, y - 6, 'anillo').setAlpha(0.85).setScale(0.05).setDepth(D.destello);
    this.tweens.add({ targets: anillo, scale: 0.2, alpha: 0, duration: 260, ease: 'Quad.out', onComplete: () => anillo.destroy() });
  }

  /** Tu disparo: caen flechas del cielo a puntos al azar dentro del círculo. */
  private lluvia(x: number, y: number, r: number, demora: number, tinte: number | null = null): void {
    const n = Phaser.Math.Clamp(Math.round(r / 5), 5, 12);
    const alto = 46;
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const d = Math.sqrt(Math.random()) * r * 0.85;
      const tx = x + Math.cos(a) * d;
      const ty = y + Math.sin(a) * d;
      const img = (this.lluviaLibre.pop() ?? this.add.image(0, 0, 'flecha').setOrigin(0.5, 1).setDepth(D.flecha))
        .setScale(14 / FLECHA_PX)
        .setVisible(true)
        .setAlpha(1)
        .setTint(tinte ?? 0xffffff)
        .setPosition(tx + 6, ty - alto);
      const retraso = Math.random() * demora * 0.35;
      this.tweens.add({
        targets: img,
        x: tx,
        y: ty,
        delay: retraso,
        duration: demora * 1000 - retraso,
        ease: 'Quad.in',
        onComplete: () => {
          // Clavada un momento en el pasto y se va.
          this.tweens.add({ targets: img, alpha: 0, delay: 120, duration: 160, onComplete: () => this.lluviaLibre.push(img.setVisible(false)) });
        },
      });
    }
  }

  /** La bola de fuego del mago vuela en arco hasta el blanco. */
  private bolaDeFuego(x: number, y: number, demora: number): void {
    const desde = { x: this.mago.x + 11, y: this.mago.y - MAGO.alto * 0.88 };
    const bola = this.add.image(desde.x, desde.y, 'bola').setScale(10 / 64).setDepth(D.destello);
    const t = { p: 0 };
    this.tweens.add({
      targets: t,
      p: 1,
      duration: demora * 1000,
      onUpdate: () => {
        const arco = Math.sin(t.p * Math.PI) * 40;
        bola.setPosition(desde.x + (x - desde.x) * t.p, desde.y + (y - desde.y) * t.p - arco).setAngle(t.p * 540);
        if (Math.random() < 0.6) this.emisores.llama.explode(1, bola.x, bola.y);
      },
      onComplete: () => bola.destroy(),
    });
    this.tweens.killTweensOf(this.mago);
    const base = this.juego.run ? wizardSpot(this.juego.run).y : this.mago.y;
    this.mago.setY(base);
    this.tweens.add({ targets: this.mago, y: base - 4, duration: 90, yoyo: true, ease: 'Quad.out' });
  }

  /** La columna de luz del sacerdote: un rayo que baja del cielo sobre el blanco (cae en `demora` s). */
  private columnaDeLuz(x: number, y: number, r: number, demora: number): void {
    const alto = 120;
    const rayo = this.add.image(x, y, 'rectangulo').setOrigin(0.5, 1).setTint(0xfff3a0).setBlendMode(Phaser.BlendModes.ADD).setAlpha(0).setDepth(D.destello);
    rayo.setScale((r * 1.1) / 128, alto / 48);
    this.tweens.add({ targets: rayo, alpha: 0.75, duration: demora * 1000, ease: 'Quad.in', onComplete: () => this.tweens.add({ targets: rayo, alpha: 0, scaleX: rayo.scaleX * 0.3, duration: 220, onComplete: () => rayo.destroy() }) });
    // El sacerdote levanta su bastón.
    const p = this.juego.run ? priestSpot(this.juego.run) : { y: this.sacerdote.y };
    this.tweens.killTweensOf(this.sacerdote);
    this.sacerdote.setY(p.y);
    this.tweens.add({ targets: this.sacerdote, y: p.y - 4, duration: 110, yoyo: true, ease: 'Quad.out' });
    this.emisores.aparece.explode(4, this.sacerdote.x + 10, this.sacerdote.y - SACERDOTE.alto);
  }

  /** El caballero: sigue a su lugar en la partida, mira hacia donde camina, se inclina al dar un tajo y lleva su barra de vida. */
  private dibujarCaballero(run: Run, dt: number): void {
    const c = run.caballero;
    const g = this.barraCaballero.clear();
    if (!c) {
      this.caballero.setVisible(false);
      return;
    }
    if (!this.caballero.visible) this.caballero.setVisible(true).setPosition(c.x, c.y);
    if (c.caido > 0) return;
    const dx = c.x - this.caballero.x;
    if (Math.abs(dx) > 0.4) this.caballero.setFlipX(dx < 0);
    this.caballero.setPosition(c.x, c.y);
    this.tajo = Math.max(0, this.tajo - dt);
    this.caballero.setAngle(this.tajo > 0 ? (this.caballero.flipX ? -1 : 1) * 16 * Math.sin((this.tajo / 0.2) * Math.PI) : 0);
    this.caballero.setDepth(D.slime + 0.5 + c.y / 10000);
    // Su vida, encima de la cabeza (verde, amarilla o roja).
    const parte = c.max > 0 ? c.vida / c.max : 0;
    const w = 24;
    const x = c.x - w / 2;
    const y = c.y - CABALLERO.alto - 5;
    g.fillStyle(CAFE).fillRoundedRect(x - 1, y - 1, w + 2, 5, 2);
    g.fillStyle(0x5a3a2a).fillRoundedRect(x, y, w, 3, 1.5);
    if (parte > 0) g.fillStyle(parte > 0.5 ? 0x7fd36a : parte > 0.25 ? 0xffd23f : 0xef5a4c).fillRoundedRect(x, y, Math.max(3, w * parte), 3, 1.5);
  }

  /** Aterriza un disparo: destello en la forma (círculo amarillo o rectángulo de fuego; la luz del sacerdote, blanca y dorada). */
  private impacto(x: number, y: number, forma: Forma, mago: boolean, luz = false, colorCirculo?: number): void {
    if (forma.tipo === 'circulo') {
      const escala = (forma.r * 2) / 128;
      const color = luz ? 0xfff6c0 : (colorCirculo ?? AMARILLO);
      if (luz) this.emisores.aparece.explode(10, x, y - 4);
      const disco = this.add.image(x, y, 'disco').setTint(color).setAlpha(luz ? 0.6 : 0.45).setScale(escala).setDepth(D.destello);
      const anillo = this.add.image(x, y, 'anillo').setTint(color).setAlpha(0.9).setScale(escala * 0.7).setDepth(D.destello);
      this.tweens.add({ targets: disco, alpha: 0, scale: escala * 1.05, duration: 180, ease: 'Quad.out', onComplete: () => disco.destroy() });
      this.tweens.add({ targets: anillo, alpha: 0, scale: escala * 1.08, duration: 220, ease: 'Quad.out', onComplete: () => anillo.destroy() });
      this.emisores.polvo.explode(6, x, y);
      return;
    }
    const sx = forma.w / 128;
    const sy = forma.h / 128;
    const tint = mago ? FUEGO : AMARILLO;
    const relleno = this.add.image(x, y, 'cuadro').setTint(tint).setAlpha(0.6).setScale(sx, sy).setDepth(D.destello);
    const marco = this.add.image(x, y, 'marco').setTint(0xef5a4c).setAlpha(1).setScale(sx, sy).setDepth(D.destello);
    this.tweens.add({ targets: [relleno, marco], alpha: 0, scaleX: sx * 1.08, scaleY: sy * 1.15, duration: 260, ease: 'Quad.out', onComplete: () => (relleno.destroy(), marco.destroy()) });
    for (let i = 0; i < 14; i++) this.emisores.fuego.explode(1, x + (Math.random() - 0.5) * forma.w, y + (Math.random() - 0.5) * forma.h);
  }

  /**
   * Sacude la cámara, poquito y no seguido: si ya hubo una sacudida hace menos de medio segundo, solo
   * cuenta una más fuerte.
   */
  private ultimaSacudida = { t: -1e9, fuerza: 0 };
  private sacudir(ms: number, fuerza: number): void {
    const ahora = this.time.now;
    if (ahora - this.ultimaSacudida.t < 500 && fuerza <= this.ultimaSacudida.fuerza) return;
    this.ultimaSacudida = { t: ahora, fuerza };
    this.cameras.main.shake(ms, fuerza);
  }

  /** Las flechas de los arqueros en el aire (una raya con punta, hacia su blanco). */
  private dibujarFlechas(run: Run): void {
    const g = this.flechas.clear();
    // Las de hielo: celestes, con punta de hielo y un halito frío.
    const hielo = run.stats.arqueros.hielo > 0;
    for (const a of run.arrows) {
      const cx = Math.cos(a.angulo);
      const cy = Math.sin(a.angulo);
      const largo = 9;
      const x0 = a.x - cx * largo;
      const y0 = a.y - cy * largo;
      if (hielo) g.lineStyle(4, 0x9fe2ff, 0.45).lineBetween(x0, y0, a.x, a.y);
      g.lineStyle(2.2, CAFE, 1).lineBetween(x0, y0, a.x, a.y);
      g.lineStyle(1, hielo ? 0xdff4ff : 0xd9a066, 1).lineBetween(x0, y0, a.x, a.y);
      g.fillStyle(hielo ? 0x6cc8f5 : 0x8d93aa).fillTriangle(a.x + cx * 3, a.y + cy * 3, a.x - cy * 1.8, a.y + cx * 1.8, a.x + cy * 1.8, a.y - cx * 1.8);
      g.fillStyle(0xffffff).fillTriangle(x0, y0, x0 - cx * 3 - cy * 2, y0 - cy * 3 + cx * 2, x0 - cx * 3 + cy * 2, y0 - cy * 3 - cx * 2);
    }
  }

  private mancha(x: number, y: number, tint: number): void {
    const img = this.manchas.length >= MAX_MANCHAS ? this.manchas.shift()! : this.add.image(0, 0, 'mancha').setDepth(D.mancha);
    this.tweens.killTweensOf(img);
    img.setPosition(x, y).setTint(tint).setAlpha(0.55).setScale(Phaser.Math.FloatBetween(0.22, 0.32)).setAngle(Phaser.Math.Between(-20, 20));
    this.tweens.add({ targets: img, alpha: 0, delay: 1800, duration: 1400 });
    this.manchas.push(img);
  }

  private moverFuegos(dt: number): void {
    for (let i = this.fuegos.length - 1; i >= 0; i--) {
      const f = this.fuegos[i]!;
      f.restante -= dt;
      if (f.restante <= 0) {
        f.img.destroy();
        f.borde.destroy();
        this.fuegos.splice(i, 1);
        continue;
      }
      const vida = f.restante / f.total;
      f.img.setAlpha(0.15 + 0.25 * vida);
      f.borde.setAlpha((0.5 + 0.4 * vida) * (0.8 + 0.2 * Math.sin(this.tiempo * 30 + i)));
      // Llamitas por todo el cuadro (más al principio).
      const n = vida > 0.5 ? 2 : 1;
      for (let k = 0; k < n; k++) this.emisores.llama.explode(1, f.x + (Math.random() - 0.5) * f.w, f.y + (Math.random() - 0.5) * f.h);
    }
  }

  // ---- Tu círculo ----

  private dibujarCursor(run: Run, dt: number): void {
    // En guardia tu círculo descansa hasta que tocas (y aparece ahí, sin deslizarse).
    const activo = circleActive(run) && run.cursor.x >= 0;
    if (!activo) {
      this.cursor.setVisible(false);
      this.cursorVisto = false;
      return;
    }
    if (!this.cursorVisto) {
      this.cursorPos.x = run.cursor.x;
      this.cursorPos.y = run.cursor.y;
      this.cursorVisto = true;
    }
    // El círculo se desliza rápido hasta donde tocaste.
    const k = 1 - Math.pow(0.0005, dt);
    this.cursorPos.x += (run.cursor.x - this.cursorPos.x) * k;
    this.cursorPos.y += (run.cursor.y - this.cursorPos.y) * k;
    const r = run.stats.radio;
    // Cuando apunta solo (Autoapuntado), el círculo se pone azul: así se nota que no es tu dedo.
    const auto = autoAiming(run);
    if (r !== this.cursorR || auto !== this.cursorAuto || run.stats.elemento !== this.cursorElemento) {
      this.cursorElemento = run.stats.elemento;
      this.cursorR = r;
      this.cursorAuto = auto;
      const color = auto ? AZUL_AUTO : (COLOR_ELEMENTO[run.stats.elemento] ?? AMARILLO);
      const g = this.cursor.clear();
      g.fillStyle(color, 0.16).fillCircle(0, 0, r);
      g.lineStyle(2.4, CAFE, 0.85).strokeCircle(0, 0, r);
      g.lineStyle(1.2, color, 1).strokeCircle(0, 0, r - 1.6);
      g.lineStyle(1.4, CAFE, 0.7).lineBetween(-4, 0, 4, 0).lineBetween(0, -4, 0, 4);
    }
    // Late un poco al disparar.
    const pulso = 1 + 0.04 * Math.max(0, 1 - (run.stats.intervalo - Math.max(0, run.disparo)) / 0.12);
    this.cursor.setPosition(this.cursorPos.x, this.cursorPos.y).setScale(pulso).setVisible(!run.terminada);
  }

  // ---- Números de daño ----

  private numero(x: number, y: number, valor: number, color: number, tamanio = 8, prefijo = ''): void {
    if (this.numeros.length >= MAX_NUMEROS) return;
    const text = this.numerosLibres.pop() ?? this.add.bitmapText(0, 0, NUMEROS, '', 8).setOrigin(0.5).setDepth(D.numero);
    text.setText(prefijo + formatNum(valor)).setFontSize(tamanio).setTint(color).setAlpha(1).setVisible(true);
    const n = { text, vida: 0.6, x: x + Phaser.Math.FloatBetween(-4, 4), y };
    text.setPosition(n.x, n.y);
    this.numeros.push(n);
  }

  private moverNumeros(dt: number): void {
    for (let i = this.numeros.length - 1; i >= 0; i--) {
      const n = this.numeros[i]!;
      n.vida -= dt;
      if (n.vida <= 0) {
        n.text.setVisible(false);
        this.numerosLibres.push(n.text);
        this.numeros.splice(i, 1);
        continue;
      }
      n.y -= dt * 18;
      n.text.setPosition(n.x, n.y).setAlpha(Math.min(1, n.vida / 0.25));
    }
  }
}
