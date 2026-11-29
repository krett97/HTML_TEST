<script lang="ts">
  // Durante la partida, arriba de todo: la barra de progreso del nivel (cuántos llevas de cuántos) y,
  // debajo, el tiempo que queda (con su barrita), la zona y el nivel, y el oro que llevas.
  import { formatClock, formatNum, formatGold } from '../core/format';
  import { t } from '../i18n';
  import { useJuego } from './context';
  import Icon from './Icon.svelte';
  import Aviso from './Aviso.svelte';
  import Menu from './Menu.svelte';
  import Rapida from './Rapida.svelte';
  import Transicion from './Transicion.svelte';

  const juego = useJuego();
  const view = juego.view;
  // En la Supervivencia el reloj y la barra son los de la oleada.
  const ol = $derived($view.oleada);
  const restante = $derived(ol ? ol.restante : $view.restante);
  const duracion = $derived(ol ? ol.duracion : $view.duracion);
  const prisa = $derived(restante <= 5 && !ol?.pausa);
  const avance = $derived(ol ? (ol.total ? Math.min(1, ol.muertos / ol.total) : 0) : $view.total ? Math.min(1, $view.reventados / $view.total) : 0);
  /** En un nivel de jefe la barra de arriba es su vida. */
  const vidaJefe = $derived($view.jefe ? Math.max(0, $view.jefe.vida / $view.jefe.max) : 0);
  /** El letrero "¡Jefe!" en los primeros segundos. */
  const presenta = $derived(!!$view.jefe && $view.duracion - $view.restante < 2.4);
</script>

<div class="cabecera">
  {#if ol}
    <div class="progreso oleada" data-testid="progreso-oleada">
      <span class="hecho" style:width="{avance * 100}%"></span>
      <span class="texto cifra">{$t('oleadas.ola', { n: ol.ola })} · {ol.muertos}/{ol.total}{#if ol.jefes} · <Icon name="corona" size={16} />×{ol.jefes}{/if}</span>
    </div>
  {:else if $view.jefe}
    <div class="progreso jefe" data-testid="vida-jefe" aria-label={$t(`enemigos.${$view.jefe.kind}.nombre`)}>
      <span class="hecho" style:width="{vidaJefe * 100}%"></span>
      <span class="texto cifra"><Icon name="corona" size={18} /> {$t(`enemigos.${$view.jefe.kind}.nombre`)} · {Math.ceil(vidaJefe * 100)}%</span>
    </div>
  {:else}
    <div class="progreso" data-testid="progreso" aria-label={$t('hud.progreso')}>
      <span class="hecho" style:width="{avance * 100}%"></span>
      <span class="texto cifra" data-testid="avance">{$view.reventados}/{$view.total} · {Math.floor(avance * 100)}%</span>
    </div>
  {/if}
  <div class="fila">
    {#if $view.auto.restante > 0 && ol}
      <!-- El autoapuntado del anuncio: cuánto le queda (en un nivel lo dice su botón, en el menú). -->
      <div class="auto-hud cifra" data-testid="hud-auto"><Icon name="autoapuntar" size={18} />{formatClock($view.auto.restante / 1000)}</div>
    {/if}
    <div class="pill reloj" class:prisa data-testid="reloj">
      <Icon name="reloj" size={24} />
      <span class="cifra">{formatClock(restante)}</span>
      <span class="barra"><span class="lleno" style:width="{(100 * restante) / duracion}%"></span></span>
    </div>
    {#if ol}
      <div class="zona" data-testid="nivel-partida">
        <small>{$t('oleadas.titulo')}</small>
        <strong data-testid="oleada-actual">{$t('oleadas.ola', { n: ol.ola })}</strong>
      </div>
      <div class="pill oro runas" data-testid="bote-runas">
        <Icon name="runa" size={24} />
        <span class="cifra">{formatNum(ol.bote)}</span>
      </div>
    {:else}
      <div class="zona" data-testid="nivel-partida">
        <small>{$t(`zonas.${$view.zona}`)}{#if $view.jefe}<span class="es-jefe">&nbsp;· {$t('hud.jefe')}</span>{/if}</small>
        <strong>{$t('hud.nivel', { n: $view.nivel })}</strong>
        {#if !$view.avanzar}<small class="repite" data-testid="repitiendo">{$t('hud.repitiendo')}</small>{/if}
      </div>
      <!-- Tu bolsa: cada baja paga al momento (para la barra de mejora rápida); debajo, las gemas. -->
      <div class="pill oro" data-testid="oro-partida">
        <Icon name="moneda" size={24} />
        <span class="cifras">
          <span class="cifra" data-testid="oro-total">{formatGold($view.meta.oro)}</span>
          {#if $view.misiones.abiertas}<span class="gemas cifra" data-testid="gemas"><Icon name="gema" size={13} />{formatNum($view.meta.gemas)}</span>{/if}
        </span>
      </div>
    {/if}
  </div>
  {#if !ol}<Menu />{/if}
</div>
<div class="avisos" class:oculto={!!$view.transicion}>
  {#if $view.muro?.caido}
    <div class="aviso caida" data-testid="muralla-caida">{$t('hud.murallaCaida')}</div>
  {/if}
  {#if $view.jefe?.aturdido}
    <div class="aviso aturdido" data-testid="jefe-aturdido">{$t('hud.aturdido')}</div>
  {/if}
  {#if $view.jefe?.furia}
    <div class="aviso furia" data-testid="jefe-furia">{$t('hud.furia')}</div>
  {/if}
</div>
{#if presenta && $view.jefe}
  <div class="presenta" data-testid="presenta-jefe">
    <small>{$t('hud.jefe')}</small>
    <strong>{$t(`enemigos.${$view.jefe.kind}.nombre`)}</strong>
  </div>
{/if}
{#if ol?.pausa}
  <div class="presenta" data-testid="entre-oleadas">
    <small>{$t('oleadas.siguiente')}</small>
    <strong>{$t('oleadas.ola', { n: ol.ola + 1 })}</strong>
  </div>
{/if}
{#if !$view.toco && $view.meta.partidas < 3 && !$view.auto.restante}
  <div class="pista" data-testid="pista"><Icon name="mano" size={30} /> {$t('hud.pista')}</div>
{:else if $view.descansa}
  <!-- No tocas hace rato: tu círculo descansa (tus tropas siguen). -->
  <div class="pista" data-testid="pista-descansa"><Icon name="mano" size={30} /> {$t('hud.descansa')}</div>
{/if}
<Transicion />
<Rapida />
<Aviso />
{#if __PRUEBAS__}
  <button type="button" class="terminar" onclick={() => juego.endNow()} data-testid="terminar">⏭</button>
{/if}

<style>
  .auto-hud {
    position: absolute;
    top: calc(100% + 6px);
    left: 12px;
    display: flex;
    align-items: center;
    gap: 3px;
    padding: 1px 8px 1px 4px;
    border: 2px solid var(--line);
    border-radius: 999px;
    background: #bfe6ff;
    font-size: 13px;
    pointer-events: none;
  }
  .cifras {
    display: grid;
    line-height: 1;
  }
  .gemas {
    display: flex;
    align-items: center;
    gap: 2px;
    color: #6a4bb0;
    font-size: 13px;
  }
  .repite {
    color: #b0611a;
    font-weight: 700;
  }
  .progreso.oleada .hecho {
    background: linear-gradient(#9ad0ff, #4a90e2);
  }
  .pill.runas {
    background: #dcecff;
  }
  /* Encima del árbol (que empieza debajo del menú): así el menú y sus ventanas quedan por encima. */
  .cabecera {
    position: absolute;
    z-index: 5;
    top: calc(8px + env(safe-area-inset-top));
    left: 8px;
    right: 8px;
    display: grid;
    gap: 6px;
    pointer-events: none;
  }
  /* La barra del nivel, a todo lo ancho. */
  .progreso {
    position: relative;
    height: 24px;
    border: var(--borde);
    border-radius: 999px;
    background: #3a2518cc;
    box-shadow: 0 3px 0 var(--line);
    overflow: hidden;
  }
  .hecho {
    position: absolute;
    inset: 0 auto 0 0;
    background: linear-gradient(#b6f08a, #57b84a);
    transition: width 0.15s;
  }
  .texto {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    color: #fff;
    font-size: 14px;
    -webkit-text-stroke: 3px var(--line);
    paint-order: stroke fill;
  }
  .fila {
    display: grid;
    grid-template-columns: 1fr auto 1fr;
    align-items: start;
    gap: 6px;
  }
  .pill {
    display: flex;
    align-items: center;
    gap: 5px;
    padding: 2px 10px 2px 4px;
    border: var(--borde);
    border-radius: 999px;
    background: var(--panel);
    box-shadow: 0 3px 0 var(--line);
    font-size: 20px;
  }
  .reloj {
    position: relative;
    justify-self: start;
    padding-bottom: 7px;
  }
  .reloj.prisa {
    background: #ffd9cc;
  }
  .reloj.prisa .cifra {
    color: var(--danger);
  }
  .barra {
    position: absolute;
    left: 12px;
    right: 12px;
    bottom: 3px;
    height: 4px;
    border-radius: 999px;
    background: #e6d7bd;
    overflow: hidden;
  }
  .lleno {
    display: block;
    height: 100%;
    background: var(--accent);
    transition: width 0.1s linear;
  }
  .oro {
    justify-self: end;
  }
  .zona {
    display: grid;
    justify-items: center;
    padding: 1px 12px 3px;
    border: var(--borde);
    border-radius: 14px;
    background: var(--panel);
    box-shadow: 0 3px 0 var(--line);
    line-height: 1.05;
    white-space: nowrap;
  }
  .zona small {
    color: #3a8f53;
    font-size: 12px;
  }
  .zona strong {
    font-size: 18px;
  }
  @media (max-width: 360px) {
    .pill {
      font-size: 17px;
      padding-right: 7px;
    }
    .zona strong {
      font-size: 16px;
    }
  }
  .progreso.jefe {
    height: 28px;
    background: #5a1a16cc;
  }
  .progreso.jefe .hecho {
    background: linear-gradient(#ffb36b, #e4572e);
  }
  .progreso.jefe .texto {
    display: flex;
    justify-content: center;
    align-items: center;
    gap: 4px;
  }
  .es-jefe {
    color: var(--danger);
  }
  .avisos.oculto {
    display: none;
  }
  .avisos {
    position: absolute;
    top: calc(150px + env(safe-area-inset-top));
    left: 16px;
    right: 16px;
    display: grid;
    justify-items: center;
    gap: 6px;
    pointer-events: none;
  }
  .aviso {
    max-width: 100%;
    padding: 4px 12px;
    border: var(--borde);
    border-radius: 14px;
    color: #fff;
    font-size: 14px;
    text-align: center;
    animation: entra 0.3s cubic-bezier(0.3, 1.6, 0.5, 1);
  }
  .caida {
    background: var(--danger);
  }
  .aturdido {
    background: #ffc93c;
    color: var(--text);
  }
  .furia {
    background: #c8323f;
  }
  .presenta {
    position: absolute;
    top: 34%;
    left: 50%;
    translate: -50% -50%;
    display: grid;
    justify-items: center;
    padding: 10px 26px 14px;
    border: var(--borde);
    border-radius: 20px;
    background: var(--panel);
    box-shadow: var(--sombra);
    pointer-events: none;
    animation: presenta 2.4s ease-in-out both;
  }
  .presenta small {
    color: var(--danger);
    font-size: 16px;
    letter-spacing: 2px;
  }
  .presenta strong {
    white-space: nowrap;
    font-size: 32px;
    color: #ffa53a;
    -webkit-text-stroke: 1.5px var(--line);
    paint-order: stroke fill;
  }
  @keyframes presenta {
    0% {
      scale: 0.4;
      opacity: 0;
    }
    15% {
      scale: 1.08;
      opacity: 1;
    }
    25%,
    80% {
      scale: 1;
      opacity: 1;
    }
    100% {
      scale: 0.9;
      opacity: 0;
    }
  }
  @keyframes entra {
    from {
      scale: 0.6;
    }
  }
  .pista {
    position: absolute;
    left: 50%;
    bottom: calc(112px + env(safe-area-inset-bottom));
    translate: -50% 0;
    display: flex;
    align-items: center;
    gap: 8px;
    width: max-content;
    max-width: calc(100% - 32px);
    padding: 8px 14px;
    border: var(--borde);
    border-radius: 16px;
    background: var(--panel);
    box-shadow: 0 3px 0 var(--line);
    text-align: center;
    line-height: 1.2;
    pointer-events: none;
    animation: late 1.2s ease-in-out infinite;
  }
  @keyframes late {
    50% {
      scale: 1.05;
    }
  }
  /* Modo pruebas: debajo del menú, a la derecha (no tapa nada del juego). */
  .terminar {
    position: absolute;
    z-index: 6;
    top: calc(206px + env(safe-area-inset-top));
    right: 10px;
    width: 36px;
    height: 32px;
    border: var(--borde);
    border-radius: 10px;
    background: var(--panel);
    font-size: 14px;
    opacity: 0.7;
  }
</style>
