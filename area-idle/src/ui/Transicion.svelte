<script lang="ts">
  // Entre un nivel y el siguiente (un par de segundos, sin botones): si ganaste, el letrero con el premio y a
  // cuál vas; si perdiste, cuánto faltó (o cuánta vida le quedó al jefe) y que bajas uno para juntar oro.
  import { formatNum } from '../core/format';
  import { t } from '../i18n';
  import { useJuego } from './context';
  import Icon from './Icon.svelte';

  const juego = useJuego();
  const view = juego.view;
  const tr = $derived($view.transicion);
  /** Cuántos faltaron (en un nivel sin jefe). */
  const faltaron = $derived(Math.max(0, $view.total - $view.reventados));
</script>

{#if tr && !$view.aviso.length}
  <div class="transicion" class:perdio={!tr.gano} data-testid="transicion" data-gano={tr.gano} data-siguiente={tr.siguiente}>
    {#if tr.gano}
      <h2>
        {#if tr.jefe}<Icon name="corona" size={30} />{$t('fin.ganoJefe', { nombre: $t(`enemigos.${tr.jefe.kind}.nombre`) })}{:else}{$t('fin.gano', { n: tr.nivel })}{/if}
      </h2>
      {#if tr.premio > 0}
        <p class="premio cifra" data-testid="transicion-premio"><Icon name="botin" size={26} />+{formatNum(tr.premio)}</p>
      {/if}
    {:else}
      <h2>{$t('fin.perdio')}</h2>
      <p class="falto" data-testid="transicion-falto">
        {#if tr.jefe}
          <Icon name="corona" size={22} />{$t(`enemigos.${tr.jefe.kind}.nombre`)} · {$t('fin.leQuedo', { pct: Math.max(1, Math.ceil(tr.jefe.queda * 100)) })}
        {:else}
          {$t('transicion.faltaron', { n: faltaron })}
        {/if}
      </p>
    {/if}
    <p class="sigue">
      {#if !tr.gano && tr.siguiente < tr.nivel}
        {$t('transicion.baja', { n: tr.siguiente })}
      {:else if tr.siguiente === tr.nivel}
        {$t('transicion.repite', { n: tr.siguiente })}
      {:else}
        {$t('transicion.sigue', { n: tr.siguiente })}
      {/if}
    </p>
  </div>
{/if}

<style>
  .transicion {
    position: absolute;
    left: 50%;
    top: 38%;
    translate: -50% -50%;
    display: grid;
    justify-items: center;
    gap: 4px;
    width: min(330px, calc(100% - 32px));
    padding: 12px 16px 14px;
    border: var(--borde);
    border-radius: 22px;
    background: linear-gradient(#fff8ea, #ffe9c2);
    box-shadow: var(--sombra);
    text-align: center;
    pointer-events: none;
    animation: entra 0.28s cubic-bezier(0.2, 1.5, 0.4, 1);
  }
  .transicion.perdio {
    background: linear-gradient(#fff3ee, #ffd9cc);
  }
  @keyframes entra {
    from {
      scale: 0.6;
      opacity: 0;
    }
  }
  h2 {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 0;
    font-size: 24px;
  }
  p {
    margin: 0;
  }
  .premio {
    display: flex;
    align-items: center;
    gap: 4px;
    color: #c07a00;
    font-size: 24px;
    font-weight: 700;
  }
  .falto {
    display: flex;
    align-items: center;
    gap: 4px;
    font-size: 17px;
    font-weight: 700;
  }
  .sigue {
    color: var(--muted);
    font-size: 15px;
  }
</style>
