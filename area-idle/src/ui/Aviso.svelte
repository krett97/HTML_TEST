<script lang="ts">
  // Lo que se acaba de abrir (el Caballero, el PvP, las misiones…): una tarjeta que pausa el juego hasta que
  // la cierras. Son los momentos grandes; lo demás no detiene nada.
  import { t } from '../i18n';
  import type { Aviso } from '../app/juego';
  import { useJuego } from './context';
  import Icon from './Icon.svelte';

  const juego = useJuego();
  const view = juego.view;

  const ICONO: Record<Aviso, string> = {
    caballero: 'caballero',
    sacerdote: 'sacerdote',
    bruja: 'bruja',
    elemento: 'tipo_muerte',
    supervivencia: 'oleadas',
    pvp: 'pvp',
    ranking: 'trofeo',
    misiones: 'gema',
    inactivo: 'inactivo',
  };
  const TEXTO: Record<Aviso, string> = {
    caballero: 'fin.nuevoCaballero',
    sacerdote: 'fin.nuevoSacerdote',
    bruja: 'fin.nuevoBruja',
    elemento: 'fin.nuevoElemento',
    supervivencia: 'oleadas.nuevo',
    pvp: 'pvp.nuevo',
    ranking: 'ranking.nuevo',
    misiones: 'misiones.nuevo',
    inactivo: 'inactivo.nuevo',
  };
</script>

{#if $view.aviso.length}
  <div class="fondo">
    <div class="tarjeta" role="dialog" aria-modal="true" aria-label={$t('aviso.titulo')} data-testid="aviso">
      <h2>{$t('aviso.titulo')}</h2>
      {#each $view.aviso as a (a)}
        <div class="nuevo" data-testid="nuevo-{a}"><Icon name={ICONO[a]} size={40} /><span>{$t(TEXTO[a])}</span></div>
      {/each}
      <button type="button" class="btn btn--accent" onclick={() => juego.dismissNotice()} data-testid="aviso-ok">{$t('aviso.ok')}</button>
    </div>
  </div>
{/if}

<style>
  .fondo {
    position: absolute;
    inset: 0;
    z-index: 30;
    display: grid;
    place-items: center;
    padding: 16px;
    background: rgba(30, 50, 30, 0.5);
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
    padding: 16px;
    border: var(--borde);
    border-radius: 22px;
    background: var(--panel);
    box-shadow: var(--sombra);
    animation: entra 0.3s cubic-bezier(0.2, 1.5, 0.4, 1);
  }
  @keyframes entra {
    from {
      scale: 0.7;
    }
  }
  h2 {
    margin: 0;
    font-size: 24px;
    text-align: center;
  }
  .nuevo {
    display: grid;
    grid-template-columns: auto minmax(0, 1fr);
    align-items: center;
    gap: 10px;
    padding: 8px 10px;
    border: 2px solid var(--line);
    border-radius: 14px;
    background: #fff3c4;
    font-size: 15px;
  }
</style>
