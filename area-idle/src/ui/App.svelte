<script lang="ts">
  // La pantalla: el campo (Phaser) ocupa todo; encima, el juego (los niveles se encadenan solos: reloj, oro,
  // menú y la barra de mejora rápida) o el resultado de la Supervivencia.
  import { onMount } from 'svelte';
  import { mountScene } from '../game/boot';
  import Bienvenida from './Bienvenida.svelte';
  import Fin from './Fin.svelte';
  import Hud from './Hud.svelte';

  import { useJuego } from './context';

  const juego = useJuego();
  const view = juego.view;
  let host: HTMLDivElement;
  onMount(() => mountScene(host, juego));
</script>

<main>
  <div class="campo" bind:this={host} data-testid="campo"></div>
  {#if $view.fase === 'jugando'}
    <Hud />
  {:else}
    <Fin />
  {/if}
  <Bienvenida />
</main>

<style>
  main {
    position: fixed;
    inset: 0;
    overflow: hidden;
    /* Que ni un scrollIntoView la corra de lado. */
    overflow: clip;
  }
  .campo {
    position: absolute;
    inset: 0;
    touch-action: none;
  }
</style>
