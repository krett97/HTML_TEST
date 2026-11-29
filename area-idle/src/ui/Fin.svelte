<script lang="ts">
  // El resultado de la Supervivencia (los niveles ya no tienen fin: se encadenan solos, con un letrero entre
  // uno y otro). Desde aquí se vuelve a los niveles, o al árbol.
  import { formatNum, formatGold } from '../core/format';
  import { t } from '../i18n';
  import { useJuego } from './context';
  import Icon from './Icon.svelte';

  const juego = useJuego();
  const view = juego.view;
</script>

<div class="fondo" data-testid="fin">
  {#if $view.finOleadas}
    {@const f = $view.finOleadas}
    <!-- Terminó la Supervivencia: oleadas aguantadas, Runas y oro. -->
    <div class="tarjeta" data-testid="fin-oleadas">
      <h2>{$t('oleadas.aguantaste', { n: f.olas })}</h2>
      {#if f.record}<p class="record" data-testid="record-oleadas">{$t('oleadas.record')}</p>{/if}
      <div class="fila"><Icon name="runa" size={34} /><span>{$t('oleadas.runas')}</span><strong class="cifra runas" data-testid="fin-runas">+{formatNum(f.runas)}</strong></div>
      <div class="fila"><Icon name="moneda" size={34} /><span>{$t('fin.oro')}</span><strong class="cifra oro">+{formatGold(f.oro)}</strong></div>
      <div class="botones">
        <button type="button" class="btn" onclick={() => (juego.restartLevel(), juego.toggleTree(true))} data-testid="mejorar"><Icon name="mejorar" size={28} /> {$t('fin.mejorar')}</button>
        <button type="button" class="btn btn--accent" onclick={() => juego.restartLevel()} data-testid="seguir"><Icon name="jugar" size={22} /> {$t('fin.seguir')}</button>
      </div>
    </div>
  {/if}
</div>

<style>
  .record {
    margin: -4px 0 2px;
    color: #c07a00;
    font-weight: 700;
    text-align: center;
  }
  .runas {
    color: #3a78c8;
  }
  .fondo {
    position: absolute;
    inset: 0;
    display: grid;
    place-items: center;
    padding: 16px;
    background: rgba(30, 50, 30, 0.45);
    animation: aparece 0.25s ease-out;
  }
  @keyframes aparece {
    from {
      opacity: 0;
    }
  }
  .tarjeta {
    display: grid;
    gap: 10px;
    width: min(340px, 100%);
    padding: 18px;
    border: var(--borde);
    border-radius: 22px;
    background: var(--panel);
    box-shadow: var(--sombra);
    animation: salta 0.35s cubic-bezier(0.3, 1.6, 0.5, 1);
  }
  @keyframes salta {
    from {
      scale: 0.7;
    }
  }
  h2 {
    margin: 0;
    text-align: center;
    font-size: 30px;
    line-height: 1.1;
    color: #7fd36a;
    -webkit-text-stroke: 1.5px var(--line);
    paint-order: stroke fill;
  }
  .fila {
    display: grid;
    grid-template-columns: auto 1fr auto;
    align-items: center;
    gap: 10px;
    font-size: 18px;
  }
  .fila strong {
    font-size: 24px;
  }
  .oro {
    color: var(--gold);
  }
  @keyframes late {
    50% {
      scale: 1.04;
    }
  }
  .botones {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
    margin-top: 6px;
  }
</style>
