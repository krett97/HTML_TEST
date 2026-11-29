<script lang="ts">
  // Lo que antes estaba en la pantalla principal, ahora encima del juego (desde 0.26.0, una sola pantalla):
  // a la izquierda los anuncios (oro y autoapuntado); a la derecha las misiones, la Supervivencia, el PvP y
  // "⋯" (ranking, glosario, ajustes y Avanzar al ganar). Cualquier ventana abierta pausa el juego.
  import { formatClock, formatNum } from '../core/format';
  import { INTENTOS_MAX } from '../core/pvp';
  import { t } from '../i18n';
  import Ajustes from './Ajustes.svelte';
  import { useJuego } from './context';
  import Glosario from './Glosario.svelte';
  import Icon from './Icon.svelte';
  import Misiones from './Misiones.svelte';
  import Pvp from './Pvp.svelte';
  import Ranking from './Ranking.svelte';
  import Supervivencia from './Supervivencia.svelte';

  const juego = useJuego();
  const view = juego.view;

  let ajustes = $state(false);
  let glosario = $state(false);
  let misiones = $state(false);
  let ranking = $state(false);
  let pvp = $state(false);
  let oleadas = $state(false);
  let mas = $state(false);
  $effect(() => {
    juego.setPanel('menu', ajustes || glosario || misiones || ranking || pvp || oleadas || mas);
    return () => juego.setPanel('menu', false);
  });

  const meta = $derived($view.meta);
  const anuncio = $derived($view.anuncio);
  /** Lo que dio el último anuncio (sale "+45K de oro" un momento). */
  let ganado = $state(0);
  let ganadoHasta = 0;
  async function verAnuncio() {
    const oro = await juego.watchAdGold();
    if (oro <= 0) return;
    ganado = oro;
    const hasta = (ganadoHasta = Date.now() + 2200);
    setTimeout(() => {
      if (ganadoHasta === hasta) ganado = 0;
    }, 2200);
  }
  function abrir(cual: 'ajustes' | 'glosario' | 'ranking') {
    mas = false;
    if (cual === 'ajustes') ajustes = true;
    else if (cual === 'glosario') glosario = true;
    else ranking = true;
  }
</script>

<div class="menu">
  <div class="anuncios">
    {#if anuncio.abierto && anuncio.quedan > 0}
      <!-- Ver un anuncio para ganar oro: lo que ganas en unos minutos jugando. Uno cada 10 min, 6 al día. -->
      <button type="button" class="anuncio" class:espera={anuncio.espera > 0} disabled={anuncio.espera > 0 || anuncio.viendo} title={$t('anuncio.titulo')} onclick={verAnuncio} data-testid="anuncio-oro">
        <Icon name="anuncio" size={26} />
        <span class="anuncio-txt">
          {#if anuncio.espera > 0}
            <span class="cifra" data-testid="anuncio-espera">{$t('anuncio.espera', { t: formatClock(anuncio.espera / 1000) })}</span>
          {:else}
            <span class="cifra oro-anuncio"><Icon name="moneda" size={14} />+{formatNum(anuncio.oro)}</span>
          {/if}
          <small class="cifra">{$t('anuncio.quedan', { n: anuncio.quedan })}</small>
        </span>
      </button>
    {/if}
    {#if $view.auto.abierto}
      <!-- Media hora de autoapuntado rápido por un anuncio (si ya anda, se ve lo que le queda y se puede renovar). -->
      <button type="button" class="anuncio auto" class:activo={$view.auto.restante > 0} disabled={anuncio.viendo} title={$t('auto.titulo')} onclick={() => juego.watchAdAuto()} data-testid="anuncio-auto">
        <Icon name="autoapuntar" size={24} />
        <span class="anuncio-txt">
          {#if $view.auto.restante > 0}
            <span class="cifra" data-testid="auto-restante">{$t('auto.activo', { t: formatClock($view.auto.restante / 1000) })}</span>
          {:else}
            <span class="cifra auto-txt">{$t('auto.boton')}</span>
            <small class="con-anuncio"><Icon name="anuncio" size={12} />{$t('auto.gratis')}</small>
          {/if}
        </span>
      </button>
    {/if}
  </div>
  <div class="acciones">
    {#if $view.misiones.abiertas}
      <button type="button" class="redondo con-punto" aria-label={$t('misiones.titulo')} onclick={() => (misiones = true)} data-testid="abrir-misiones">
        <Icon name="misiones" size={24} />{#if $view.misiones.listas > 0}<span class="punto-rojo cifra">{$view.misiones.listas}</span>{/if}
      </button>
    {/if}
    {#if $view.supervivencia.abierto}
      <button type="button" class="redondo con-punto" aria-label={$t('oleadas.titulo')} onclick={() => (oleadas = true)} data-testid="abrir-supervivencia">
        <Icon name="oleadas" size={24} /><span class="cuenta cifra">{$view.supervivencia.entradas}/{$view.supervivencia.max}</span>
      </button>
    {/if}
    {#if $view.pvp.abierto}
      <button type="button" class="redondo con-punto" aria-label={$t('pvp.titulo')} onclick={() => (pvp = true)} data-testid="abrir-pvp">
        <Icon name="pvp" size={24} /><span class="cuenta cifra">{meta.pvp.intentos}/{INTENTOS_MAX}</span>
      </button>
    {/if}
    <button type="button" class="redondo mas" aria-label={$t('menu.mas')} aria-expanded={mas} onclick={() => (mas = !mas)} data-testid="abrir-mas">⋯</button>
  </div>
  {#if mas}
    <div class="backdrop" role="presentation" onclick={() => (mas = false)}></div>
    <div class="desplegable" data-testid="menu-mas">
      {#if $view.ranking.abierto}
        <button type="button" class="opcion" onclick={() => abrir('ranking')} data-testid="abrir-ranking"><Icon name="trofeo" size={26} />{$t('ranking.titulo')}</button>
      {/if}
      <button type="button" class="opcion" onclick={() => abrir('glosario')} data-testid="abrir-glosario"><Icon name="glosario" size={26} />{$t('glosario.titulo')}</button>
      <button type="button" class="opcion" onclick={() => abrir('ajustes')} data-testid="abrir-ajustes"><Icon name="ajustes" size={24} />{$t('ajustes.titulo')}</button>
      {#if $view.ritmoInactivo}
        <!-- Lo que se junta con la app cerrada (desde el nivel 3). -->
        <p class="inactivo cifra" data-testid="ritmo-inactivo" title={$t('inactivo.explica', { h: $view.ritmoInactivo.horas })}>
          <Icon name="inactivo" size={22} />{$t('inactivo.ritmo', { n: formatNum($view.ritmoInactivo.porMinuto) })} · {$t('menu.cerrada')}
        </p>
      {/if}
      <!-- Al ganar: subir al siguiente, o quedarse repitiendo este para juntar oro. -->
      <button type="button" class="opcion avanzar" role="switch" aria-checked={$view.avanzar} onclick={() => juego.toggleAdvance()} data-testid="avanzar">
        <span class="interruptor" class:prendido={$view.avanzar}></span>{$t('menu.avanzar')}
      </button>
    </div>
  {/if}
</div>
{#if ganado > 0}
  <p class="ganado cifra" data-testid="anuncio-ganado"><Icon name="moneda" size={26} />{$t('anuncio.gano', { n: formatNum(ganado) })}</p>
{/if}

<!-- Las ventanas reciben toques (la cabecera donde vive este menú deja pasar los toques al campo). -->
<div class="ventanas">
{#if ajustes}
  <Ajustes cerrar={() => (ajustes = false)} />
{/if}
{#if oleadas}
  <Supervivencia cerrar={() => (oleadas = false)} />
{/if}
{#if pvp}
  <Pvp cerrar={() => (pvp = false)} />
{/if}
{#if ranking}
  <Ranking cerrar={() => (ranking = false)} />
{/if}
{#if misiones}
  <Misiones cerrar={() => (misiones = false)} />
{/if}
{#if glosario}
  <Glosario cerrar={() => (glosario = false)} />
{/if}
</div>

<style>
  /* Debajo de la fila del reloj: anuncios a la izquierda, íconos a la derecha. Lo demás deja pasar los toques al campo. */
  .menu {
    position: relative;
    display: flex;
    flex-wrap: wrap;
    justify-content: space-between;
    align-items: flex-start;
    gap: 6px;
    pointer-events: none;
  }
  .menu :global(button) {
    pointer-events: auto;
  }
  .ventanas {
    pointer-events: auto;
  }
  .anuncios,
  .acciones {
    display: flex;
    gap: 6px;
  }
  .acciones {
    margin-left: auto;
  }
  .redondo {
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    border: var(--borde);
    border-radius: 13px;
    background: var(--panel);
    box-shadow: 0 3px 0 var(--line);
    font-size: 22px;
    font-weight: 700;
    line-height: 1;
  }
  .con-punto {
    position: relative;
  }
  .punto-rojo {
    position: absolute;
    top: -7px;
    right: -7px;
    min-width: 20px;
    padding: 0 5px;
    border: 2px solid var(--line);
    border-radius: 999px;
    background: var(--danger);
    color: #fff;
    font-size: 12px;
  }
  .cuenta {
    position: absolute;
    bottom: -7px;
    left: 50%;
    translate: -50% 0;
    padding: 0 4px;
    border: 2px solid var(--line);
    border-radius: 999px;
    background: var(--panel);
    font-size: 10px;
    white-space: nowrap;
  }
  .anuncio {
    display: flex;
    align-items: center;
    gap: 4px;
    min-height: 40px;
    padding: 2px 10px 2px 4px;
    border: var(--borde);
    border-radius: 14px;
    background: linear-gradient(#b8f0a0, #6fd16a);
    box-shadow: 0 3px 0 var(--line);
    animation: llama 2.4s ease-in-out infinite;
  }
  .anuncio.auto {
    background: linear-gradient(#e2f4ff, #9fd6f5);
    animation: none;
  }
  .anuncio.auto.activo {
    background: linear-gradient(#bfe6ff, #5cb8ef);
  }
  .anuncio.espera,
  .anuncio:disabled {
    background: #e6dccb;
    animation: none;
    opacity: 0.92;
  }
  .anuncio:active:not(:disabled) {
    translate: 0 2px;
    box-shadow: 0 1px 0 var(--line);
  }
  /* Brilla (sin cambiar de tamaño) para que se note que está listo. */
  @keyframes llama {
    50% {
      box-shadow:
        0 3px 0 var(--line),
        0 0 14px 4px rgba(160, 255, 130, 0.85);
    }
  }
  .anuncio-txt {
    display: grid;
    justify-items: start;
    line-height: 1.05;
  }
  .oro-anuncio {
    display: flex;
    align-items: center;
    gap: 2px;
    font-size: 14px;
  }
  .auto-txt {
    font-size: 13px;
  }
  .anuncio small {
    color: #2c5a26;
    font-size: 10px;
  }
  .anuncio.auto small {
    color: #1f5a86;
  }
  .con-anuncio {
    display: flex;
    align-items: center;
    gap: 2px;
  }
  .backdrop {
    position: fixed;
    inset: 0;
    z-index: 19;
    pointer-events: auto;
  }
  .desplegable {
    position: absolute;
    top: calc(100% + 8px);
    right: 0;
    z-index: 20;
    display: grid;
    gap: 4px;
    min-width: 210px;
    padding: 8px;
    border: var(--borde);
    border-radius: 16px;
    background: var(--panel);
    box-shadow: var(--sombra);
    pointer-events: auto;
  }
  .opcion {
    display: flex;
    align-items: center;
    gap: 8px;
    min-height: 44px;
    padding: 4px 10px;
    border: 2px solid var(--line);
    border-radius: 12px;
    background: #fff;
    font-size: 16px;
    text-align: left;
  }
  .inactivo {
    display: flex;
    align-items: center;
    gap: 4px;
    margin: 0;
    padding: 2px 6px;
    color: #6a4bb0;
    font-size: 13px;
  }
  .interruptor {
    position: relative;
    flex: none;
    width: 38px;
    height: 22px;
    border: 2px solid var(--line);
    border-radius: 999px;
    background: #d9cfbf;
  }
  .interruptor::after {
    content: '';
    position: absolute;
    top: 2px;
    left: 2px;
    width: 14px;
    height: 14px;
    border-radius: 999px;
    background: #fff;
    border: 2px solid var(--line);
    transition: left 0.15s;
  }
  .interruptor.prendido {
    background: #7fd36a;
  }
  .interruptor.prendido::after {
    left: 18px;
  }
  /* "+45K de oro" al cobrar el anuncio. */
  .ganado {
    position: absolute;
    top: 160px;
    left: 50%;
    translate: -50% 0;
    display: flex;
    align-items: center;
    gap: 4px;
    margin: 0;
    color: #fff;
    font-size: 22px;
    -webkit-text-stroke: 1px var(--line);
    paint-order: stroke fill;
    pointer-events: none;
    animation: sube-oro 2.2s ease-out forwards;
  }
  @keyframes sube-oro {
    0% {
      translate: -50% 10px;
      opacity: 0;
    }
    15% {
      translate: -50% 0;
      opacity: 1;
    }
    80% {
      opacity: 1;
    }
    100% {
      translate: -50% -16px;
      opacity: 0;
    }
  }
</style>
