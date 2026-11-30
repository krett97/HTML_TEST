<script lang="ts">
  // Diario de pruebas (solo en la versión de prueba): cada diez minutos de juego, una pregunta pequeña que no
  // pausa nada: ¿cómo te está pareciendo? Un toque basta; si quieres, una frase.
  import type { Animo } from '../core/diario';
  import { t } from '../i18n';
  import { useJuego } from './context';

  const juego = useJuego();
  const view = juego.view;
  let escribir = $state(false);
  let texto = $state('');
  let elegido: Animo | null = $state(null);

  function elegir(v: Animo) {
    if (escribir) {
      elegido = v;
      return;
    }
    juego.answerMood(v);
  }
  function enviar() {
    juego.answerMood(elegido ?? 2, texto);
    texto = '';
    escribir = false;
    elegido = null;
  }
</script>

{#if $view.diario?.pregunta}
  <div class="animo" data-testid="animo">
    <p>{$t('diario.pregunta')}</p>
    <div class="caras">
      {#each [[3, '😀'], [2, '😐'], [1, '🙁']] as [v, cara] (v)}
        <button type="button" class="cara" class:elegido={elegido === v} onclick={() => elegir(v as Animo)} data-testid="animo-{v}">{cara}</button>
      {/each}
    </div>
    {#if escribir}
      <textarea bind:value={texto} rows="2" maxlength="300" placeholder={$t('diario.notaPlaceholder')} data-testid="animo-texto"></textarea>
      <button type="button" class="btn btn--accent" onclick={enviar} data-testid="animo-enviar">{$t('diario.enviar')}</button>
    {:else}
      <div class="pie">
        <button type="button" class="link" onclick={() => (escribir = true)} data-testid="animo-escribir">{$t('diario.escribir')}</button>
        <button type="button" class="link" onclick={() => juego.answerMood(null)} data-testid="animo-no">{$t('diario.ahoraNo')}</button>
      </div>
    {/if}
  </div>
{/if}

<style>
  .animo {
    position: absolute;
    z-index: 7;
    top: calc(150px + env(safe-area-inset-top));
    left: 50%;
    translate: -50% 0;
    display: grid;
    gap: 6px;
    width: min(300px, calc(100% - 24px));
    padding: 10px 12px;
    border: var(--borde);
    border-radius: 18px;
    background: var(--panel);
    box-shadow: var(--sombra);
    pointer-events: auto;
    animation: entra 0.25s ease-out;
  }
  @keyframes entra {
    from {
      translate: -50% -10px;
      opacity: 0;
    }
  }
  p {
    margin: 0;
    font-size: 15px;
    text-align: center;
  }
  .caras {
    display: flex;
    justify-content: center;
    gap: 10px;
  }
  .cara {
    width: 52px;
    height: 52px;
    border: var(--borde);
    border-radius: 14px;
    background: #fff;
    font-size: 30px;
    line-height: 1;
  }
  .cara.elegido {
    background: #ffe27a;
  }
  .pie {
    display: flex;
    justify-content: space-between;
  }
  .link {
    border: none;
    background: none;
    color: var(--muted);
    font-size: 13px;
    text-decoration: underline;
  }
  textarea {
    width: 100%;
    border: 2px solid var(--line);
    border-radius: 10px;
    padding: 6px;
    font: inherit;
    font-size: 14px;
  }
</style>
