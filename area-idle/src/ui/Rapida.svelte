<script lang="ts">
  // La barra de mejora rápida (desde 0.25.0): abajo, durante un nivel, tres botones para mejorar sin salir
  // de la pelea. Cada uno se va llenando con el oro que juntas y brilla cuando te alcanza; un toque compra
  // un nivel y, si lo mantienes apretado, sigue comprando (cada vez más rápido). Mientras lo mantienes, los
  // botones no cambian de lugar.
  import { TALENT_BY_ID, TALENTS, type TalentId } from '../core/datos';
  import { formatGold } from '../core/format';
  import { costOf, levelOf, talentState, talentVisible } from '../core/meta';
  import Arbol from './Arbol.svelte';
  import { t } from '../i18n';
  import { useJuego } from './context';
  import { effectValues } from './efectos';
  import Icon from './Icon.svelte';

  const juego = useJuego();
  const view = juego.view;

  const meta = $derived($view.meta);
  const rapida = $derived($view.rapida);
  /** Los botones mientras mantienes uno apretado (para que no se muevan bajo tu dedo). */
  let congelados: TalentId[] | null = $state(null);
  const ids = $derived(congelados ?? rapida?.botones.map((b) => b.id) ?? []);
  const botones = $derived(
    ids.map((id) => {
      const def = TALENT_BY_ID[id];
      const nivel = levelOf(meta, id);
      const maximo = nivel >= def.max;
      const costo = maximo ? Infinity : costOf(def, nivel);
      const ef = maximo ? { a: '', b: '' } : effectValues(id, meta.talentos);
      return { id, def, nivel, maximo, costo, nuevo: nivel === 0, ef, lleno: maximo ? 0 : Math.min(1, meta.oro / costo) };
    }),
  );

  let alto = $state(0);
  $effect(() => juego.setLevelInset(alto));

  /**
   * Punto rojo en Mejorar: hay algo que ya te alcanza y no está en la barra (u otra Reliquia con gemas). Si
   * contara lo de la barra, estaría siempre prendido y no diría nada.
   */
  const hayMejora = $derived(
    TALENTS.some(
      (d) =>
        !ids.includes(d.id) &&
        (d.moneda !== 'gemas' || $view.misiones.abiertas) &&
        talentVisible(meta, d) &&
        talentState(meta, d) === 'disponible' &&
        (d.moneda === 'gemas' ? meta.gemas : meta.oro) >= costOf(d, levelOf(meta, d.id)),
    ),
  );

  let manteniendo: TalentId | null = null;
  let reloj: ReturnType<typeof setTimeout> | undefined;
  /** Un toque compra uno; mantenerlo apretado sigue comprando, primero despacio y luego más rápido. */
  function apretar(e: PointerEvent, id: TalentId) {
    e.preventDefault();
    soltar();
    congelados = [...ids];
    manteniendo = id;
    juego.quickBuy(id);
    let espera = 420;
    const seguir = () => {
      if (manteniendo !== id) return;
      juego.quickBuy(id);
      espera = Math.max(80, espera * 0.78);
      reloj = setTimeout(seguir, espera);
    };
    reloj = setTimeout(seguir, espera);
  }
  function soltar() {
    manteniendo = null;
    congelados = null;
    clearTimeout(reloj);
  }
  $effect(() => soltar);
</script>

<svelte:window onpointerup={soltar} onpointercancel={soltar} onblur={soltar} />

{#if $view.mejorando}
  <!-- El árbol encima del juego (lo pausa), entre la fila de arriba y esta barra. -->
  <div class="capa-arbol" style:bottom="{alto}px">
    <Arbol cerrar={() => juego.toggleTree(false)} />
  </div>
{/if}
{#if rapida}
  <div class="rapida" bind:offsetHeight={alto} data-testid="rapida">
    {#each botones as b, i (b.id)}
      <button
        type="button"
        class="boton"
        class:alcanza={!b.maximo && b.costo <= meta.oro}
        class:nuevo={b.nuevo}
        disabled={b.maximo}
        style:--lleno="{b.lleno * 100}%"
        onpointerdown={(e) => apretar(e, b.id)}
        onclick={(e) => {
          // Con el teclado (Enter o espacio) no hay pointerdown: compra uno.
          if (e.detail === 0) juego.quickBuy(b.id);
        }}
        oncontextmenu={(e) => e.preventDefault()}
        aria-label="{$t(`talentos.${b.id}.nombre`)} · {formatGold(b.costo)}"
        data-testid="rapida-{b.id}"
        data-pos={i}
      >
        <span class="relleno" aria-hidden="true"></span>
        {#if b.nuevo}<span class="cinta">{$t('rapida.nuevo')}</span>{/if}
        <span class="cabeza">
          <span class="icono"><Icon name={b.def.icono} size={26} /></span>
          <span class="nombre">{$t(`talentos.${b.id}.nombre`)}</span>
        </span>
        {#if b.maximo}
          <span class="efecto">{$t('rapida.max')}</span>
        {:else if b.ef.a && !b.nuevo}
          <span class="efecto cifra">{b.ef.a} → {b.ef.b}</span>
        {/if}
        {#if !b.maximo}
          <span class="precio cifra"><Icon name="moneda" size={15} />{formatGold(b.costo)}</span>
        {/if}
      </button>
    {/each}
    {#each { length: Math.max(0, 3 - botones.length) } as _, i (i)}<span class="hueco"></span>{/each}
    <button type="button" class="mejorar" class:abierto={$view.mejorando} aria-pressed={$view.mejorando} onclick={() => juego.toggleTree()} data-testid="mejorar">
      <Icon name="mejorar" size={30} /><small>{$t('principal.mejorar')}</small>
      {#if hayMejora && !$view.mejorando}<span class="punto" data-testid="punto-mejorar"></span>{/if}
    </button>
    {#if rapida.pista}
      <div class="pista" data-testid="pista-rapida"><Icon name="mano" size={28} />{$t('rapida.pista')}</div>
    {/if}
  </div>
{/if}

<style>
  /* Abajo, sobre la franja de tierra bajo la muralla (la escena sube la muralla lo que mide esto). */
  .rapida {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr)) 62px;
    gap: 6px;
    padding: 8px 8px calc(8px + env(safe-area-inset-bottom));
    border-top: var(--borde);
    border-radius: 18px 18px 0 0;
    background: linear-gradient(rgba(42, 74, 50, 0.93), rgba(26, 52, 36, 0.97));
    pointer-events: auto;
    touch-action: none;
    user-select: none;
    -webkit-user-select: none;
  }
  /* Tres líneas: el ícono con el nombre, el efecto ("450 → 470") y el precio. */
  .boton {
    position: relative;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    align-content: center;
    justify-items: start;
    gap: 1px;
    min-height: 66px;
    padding: 4px 6px;
    overflow: hidden;
    border: var(--borde);
    border-radius: 14px;
    background: #d9cfbf;
    box-shadow: 0 3px 0 var(--line);
    color: var(--line);
    text-align: left;
    -webkit-tap-highlight-color: transparent;
    -webkit-touch-callout: none;
  }
  /* Se va llenando con el oro que juntas (de abajo hacia arriba). */
  .relleno {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    height: var(--lleno);
    background: rgba(255, 201, 60, 0.55);
    transition: height 0.2s linear;
    pointer-events: none;
  }
  /* Te alcanza: dorado y con brillo (sin moverse, para que el dedo no falle). */
  .boton.alcanza {
    background: linear-gradient(#ffe27a, #ffc93c 55%, #f5b122);
    animation: brilla 1.1s ease-in-out infinite alternate;
  }
  .boton.alcanza .relleno {
    display: none;
  }
  @keyframes brilla {
    from {
      box-shadow:
        0 3px 0 var(--line),
        0 0 0 0 rgba(255, 236, 140, 0);
    }
    to {
      box-shadow:
        0 3px 0 var(--line),
        0 0 14px 3px rgba(255, 236, 140, 0.9);
    }
  }
  .boton:active {
    translate: 0 2px;
    box-shadow: 0 1px 0 var(--line);
  }
  .boton:disabled {
    opacity: 0.6;
  }
  .cabeza,
  .efecto,
  .precio {
    position: relative;
    max-width: 100%;
    line-height: 1.1;
  }
  .cabeza {
    display: flex;
    align-items: center;
    gap: 3px;
    min-width: 0;
  }
  .icono {
    display: grid;
    flex: none;
    place-items: center;
  }
  .nombre {
    overflow: hidden;
    font-size: 12px;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .efecto {
    overflow: hidden;
    font-size: 13px;
    font-weight: 700;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
  .precio {
    display: flex;
    align-items: center;
    gap: 2px;
    font-size: 13px;
    font-weight: 700;
  }
  .cinta {
    position: absolute;
    top: 0;
    right: 0;
    padding: 0 6px;
    border-bottom-left-radius: 8px;
    background: var(--danger, #e5484d);
    color: #fff;
    font-size: 10px;
    font-weight: 700;
  }
  /* Debajo de la fila del menú (que sigue a la mano) y encima de esta barra. */
  .capa-arbol {
    position: absolute;
    top: calc(140px + env(safe-area-inset-top));
    left: 0;
    right: 0;
  }
  .mejorar {
    position: relative;
    display: grid;
    place-items: center;
    align-content: center;
    gap: 0;
    min-height: 66px;
    padding: 2px;
    border: var(--borde);
    border-radius: 14px;
    background: linear-gradient(#e2f4ff, #9fd6f5);
    box-shadow: 0 3px 0 var(--line);
    color: var(--line);
    font-size: 11px;
  }
  .mejorar.abierto {
    background: linear-gradient(#ffe27a, #f5b122);
  }
  .mejorar .punto {
    position: absolute;
    top: -6px;
    right: -6px;
    width: 16px;
    height: 16px;
    border: 2px solid var(--line);
    border-radius: 999px;
    background: var(--danger, #e5484d);
  }
  .pista {
    position: absolute;
    bottom: calc(100% + 6px);
    left: 8px;
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 4px 10px 4px 4px;
    border: var(--borde);
    border-radius: 999px;
    background: var(--panel);
    box-shadow: var(--sombra);
    font-size: 15px;
    pointer-events: none;
  }
</style>
