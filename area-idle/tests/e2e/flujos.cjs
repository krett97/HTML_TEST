// Pruebas de punta a punta: el juego real en Chromium (Playwright). Uso: npm run e2e (o SOLO=niveles
// node tests/e2e/flujos.cjs para uno solo, sobre lo ya construido)
// (levanta `vite preview` en el puerto 4174 si no está corriendo). Sale con código 1 si algo falla.
const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const { chromium } = require('playwright');

const URL = 'http://localhost:4174/';
const results = [];

const reachable = () => new Promise((resolve) => http.get(URL, (res) => { res.resume(); resolve(true); }).on('error', () => resolve(false)));

async function server() {
  if (await reachable()) return null;
  const proc = spawn('npx', ['vite', 'preview', '--port', '4174', '--strictPort'], { cwd: path.resolve(__dirname, '../..'), stdio: 'ignore' });
  for (let i = 0; i < 40 && !(await reachable()); i++) await new Promise((r) => setTimeout(r, 250));
  return proc;
}

function check(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function fresh(browser, opts = {}) {
  const { init, ...ctx } = opts;
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: 'es-MX', ...ctx });
  const page = await context.newPage();
  page.errors = [];
  page.on('pageerror', (e) => page.errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') page.errors.push(m.text()); });
  // Un punto del campo (en unidades) como fracción de la pantalla: en un nivel la cámara sube lo que mide la
  // barra de mejora rápida.
  await context.addInitScript(() => {
    window.__aPantalla = (x, y) => {
      const r = window.juego.run;
      const px = document.querySelector('[data-testid=campo] canvas').getBoundingClientRect().width / 360;
      const lev = window.juego.fase === 'jugando' && r && !r.oleadas && !r.guardia ? Math.min(r.h / 4, window.juego.abajoNivel / px) : 0;
      return { x: x / 360, y: (y - lev) / r.h };
    };
  });
  if (init) await context.addInitScript(init);
  await page.goto(opts.url ?? URL);
  await page.waitForTimeout(1200);
  page.tap = async (x = 0.5, y = 0.45) => { const box = await page.getByTestId('campo').boundingBox(); await page.mouse.click(box.x + box.width * x, box.y + box.height * y); };
  // Desde 0.26.0 hay una sola pantalla: los ajustes están en "⋯", el árbol se abre con Mejorar (abajo) y
  // "jugar" vuelve a empezar el nivel que toca (como al volver de la Supervivencia).
  page.ajustes = async () => { await page.getByTestId('abrir-mas').click(); await page.getByTestId('abrir-ajustes').click(); };
  // Termina el nivel ya (antes había un botón de pruebas; desde 0.26.1, no).
  page.terminar = async () => { await page.evaluate(() => window.juego.endNow()); await page.waitForTimeout(50); };
  page.jugar = async () => { await page.evaluate(() => window.juego.restartLevel()); await page.waitForTimeout(200); };
  page.arbol = async () => { if (!(await page.getByTestId('arbol').count())) await page.getByTestId('mejorar').click(); };
  page.oro = async (n) => { await page.ajustes(); await page.getByTestId(`oro-${n}`).click(); await page.mouse.click(4, 4); await page.waitForTimeout(150); };
  page.comprar = async (id, veces = 1) => {
    await page.arbol();
    const seccion = await page.evaluate((id) => ({ flechaHielo: 'arqueros', arcoRapido: 'arqueros', danio: 'jugador', radio: 'jugador', cadencia: 'jugador', botin: 'jugador', tiempo: 'jugador', oro: 'jugador', inactivo: 'jugador', autoapuntar: 'jugador', mago: 'mago', arqueros: 'arqueros', multiflecha: 'arqueros', masArqueros: 'arqueros', poder: 'reliquias', critico: 'reliquias', carcaj: 'reliquias', albanil: 'reliquias' })[id], id);
    await page.getByTestId(`seccion-${seccion}`).click();
    await page.getByTestId(`talento-${id}`).click();
    for (let i = 0; i < veces; i++) await page.getByTestId('comprar').click();
  };
  return page;
}

async function flow(name, browser, fn, opts) {
  // SOLO=texto npm run e2e: solo los flujos cuyo nombre lo contenga.
  if (process.env.SOLO && !name.includes(process.env.SOLO)) return;
  const page = await fresh(browser, opts);
  try {
    await fn(page);
    check(page.errors.length === 0, `errores en la consola: ${page.errors.join(' | ')}`);
    results.push([name, true]);
  } catch (e) {
    const where = (e.stack || '').split('\n').find((l) => l.includes('flujos.cjs'))?.match(/:(\d+):\d+\)?$/)?.[1];
    results.push([name, false, `${e.message.split('\n')[0]}${where ? ` (línea ${where})` : ''}`]);
  } finally {
    await page.context().close();
  }
}

(async () => {
  const proc = await server();
  const browser = await chromium.launch();

  await flow('primera partida: se juega directo, se toca, se acaba el tiempo, letrero y sigue solo; Mejorar abre el árbol', browser, async (page) => {
    check(await page.getByTestId('reloj').count(), 'no empezó la partida');
    check(await page.getByTestId('pista').count(), 'no sale la pista de tocar');
    // Toca donde hay un slime (como lo haría alguien que juega).
    // Uno lejos del reloj y de la pista (si no, el toque cae sobre ellos).
    const blanco = await page.evaluate(() => { const r = window.juego.run; const e = r.enemies.find((x) => x.y / r.h > 0.3 && x.y / r.h < 0.75 && x.x > 30 && x.x < 330) ?? r.enemies[0]; return window.__aPantalla(e.x, e.y); });
    await page.tap(blanco.x, blanco.y);
    await page.waitForTimeout(300);
    check(!(await page.getByTestId('pista').count()), 'la pista no se fue al tocar');
    const cursor = await page.evaluate(() => window.juego.run.cursor);
    check(Math.abs(cursor.x - blanco.x * 360) < 3, `el círculo no fue a donde se tocó (${cursor.x})`);
    await page.waitForTimeout(2500);
    const reventados = await page.evaluate(() => window.juego.run.reventados);
    check(reventados > 0, 'en 2.5 s no reventó ningún slime');
    await page.terminar();
    await page.waitForTimeout(300);
    const tr = page.getByTestId('transicion');
    check((await tr.count()) && (await tr.getAttribute('data-gano')) === 'false', 'no salió el letrero de "se acabó el tiempo"');
    const quedaron = await page.evaluate(() => window.juego.run.nivel.total - window.juego.run.reventados);
    check((await page.getByTestId('transicion-falto').textContent()).includes(String(quedaron)), 'el letrero no dice cuántos faltaron');
    check((await tr.textContent()).includes('Otra vez el nivel 1'), 'en el nivel 1 debe repetir el 1');
    // El siguiente empieza solo, sin tocar nada.
    await page.waitForFunction(() => window.juego.run && !window.juego.run.terminada && !window.juego.transicion, null, { timeout: 10000 });
    check(!(await page.getByTestId('transicion').count()), 'el letrero no se fue');
    await page.getByTestId('mejorar').click();
    check(await page.evaluate(() => window.juego.pausado), 'con el árbol abierto el juego no se pausa');
    check(await page.getByTestId('arbol').count(), 'no abrió el árbol');
    check(await page.getByTestId('talento-danio').count(), 'no se ve Daño');
    check(!(await page.getByTestId('talento-radio').count()), 'Área se ve antes de tiempo');
    await page.getByTestId('seccion-mago').click();
    check(await page.getByTestId('talento-mago').count(), 'no se ve el mago (con candado)');
  });

  await flow('barra de mejora rápida: el oro llega al momento, un toque compra y la partida lo usa', browser, async (page) => {
    check(await page.getByTestId('rapida').count(), 'no está la barra de mejora rápida');
    check(await page.getByTestId('rapida-danio').count(), 'no está Daño en la barra');
    // Revienta slimes (apuntando con el juego) hasta juntar para Daño, sin salir del nivel.
    for (let i = 0; i < 150 && (await page.evaluate(() => window.juego.meta.oro)) < 4; i++) {
      await page.evaluate(() => { const r = window.juego.run; const e = r && r.enemies[0]; if (e) window.juego.tap(e.x, e.y); });
      await page.waitForTimeout(100);
    }
    check((await page.evaluate(() => window.juego.fase)) === 'jugando', 'el nivel terminó antes de juntar para Daño');
    check((await page.evaluate(() => window.juego.meta.oro)) >= 4, 'el oro de las bajas no llega a la bolsa al momento');
    await page.getByTestId('pista-rapida').waitFor({ timeout: 3000 });
    check((await page.getByTestId('oro-partida').textContent()).trim() !== '0', 'arriba no se ve el oro de la bolsa');
    await page.getByTestId('rapida-danio').click();
    await page.waitForTimeout(200);
    const r = await page.evaluate(() => ({ nivel: window.juego.meta.talentos.danio, golpe: window.juego.run.stats.danio, fase: window.juego.fase }));
    check(r.nivel === 1 && r.golpe === 4 && r.fase === 'jugando', `comprar en la barra no cambió la partida (${JSON.stringify(r)})`);
    check(!(await page.getByTestId('pista-rapida').count()), 'la pista sigue después de comprar');
    // Mantenerlo apretado sigue comprando.
    await page.evaluate(() => { window.juego.meta.oro = 1e6; });
    const antes = await page.evaluate(() => window.juego.meta.talentos.danio);
    const box = await page.getByTestId('rapida-danio').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.waitForTimeout(1600);
    await page.mouse.up();
    const despues = await page.evaluate(() => window.juego.meta.talentos.danio);
    check(despues - antes >= 4, `mantenerlo apretado no siguió comprando (${antes} → ${despues})`);
    // Al terminar no se vuelve a cobrar lo del nivel (ya estaba en la bolsa). Si ya lo ganó, espera al siguiente.
    await page.waitForFunction(() => !window.juego.transicion && window.juego.run && !window.juego.run.terminada, null, { timeout: 10000 });
    const previo = await page.evaluate(() => ({ bolsa: window.juego.meta.oro, nivel: window.juego.run.oro }));
    await page.terminar();
    await page.waitForTimeout(300);
    const fin = await page.evaluate(() => ({ bolsa: window.juego.meta.oro, nivel: window.juego.run.oro }));
    check(await page.getByTestId('transicion').count(), 'no terminó el nivel');
    check(Math.abs(fin.bolsa - (previo.bolsa + fin.nivel - previo.nivel)) < 1e-6, `al terminar se cobró de más (${JSON.stringify({ previo, fin })})`);
  });

  await flow('árbol: comprar abre lo siguiente y la partida usa lo comprado', browser, async (page) => {
    await page.terminar();
    await page.getByTestId('mejorar').click();
    await page.oro(100);
    await page.comprar('danio', 2);
    check((await page.getByTestId('efecto').textContent()).includes('6 → 8'), 'el efecto de Daño no dice 6 → 8 (tu círculo pega el doble de la base)');
    check(await page.getByTestId('talento-radio').count(), 'no se abrió Área');
    await page.jugar();
    await page.waitForTimeout(300);
    const danio = await page.evaluate(() => window.juego.run.stats.danio);
    check(danio === 6, `la partida no usa el daño comprado (${danio}; 3 × 2 de tu círculo)`);
    check((await page.getByTestId('reloj').textContent()).includes('00:3'), 'el reloj no arrancó en 30 s (20 y 10 de más por el arranque suave)');

  });

  await flow('tres secciones: mago con explosiones cuadradas y un arquero que tira a varios y rebota', browser, async (page) => {
    await page.terminar();
    await page.getByTestId('mejorar').click();
    await page.oro(1000000);
    await page.comprar('danio', 3);
    await page.comprar('cadencia', 3);
    await page.comprar('mago');
    await page.comprar('arqueros');
    await page.comprar('masArqueros');
    await page.comprar('multiflecha');
    await page.jugar();
    await page.waitForTimeout(400);
    const stats = await page.evaluate(() => window.juego.run.stats);
    check(stats.mago.activo, 'el mago no está en la partida');
    check(stats.arqueros.cantidad === 1 && stats.arqueros.objetivos === 2 && stats.arqueros.rebotes === 1, 'el arquero está mal configurado');
    let flechas = 0;
    let magia = 0;
    await page.evaluate(() => { window.__magia = 0; window.juego.onEvents((evs) => { for (const e of evs) if (e.type === 'impact' && e.fuente === 'mago' && e.forma.tipo === 'rect') window.__magia++; }); });
    for (let i = 0; i < 30; i++) {
      flechas = Math.max(flechas, await page.evaluate(() => window.juego.run.arrows.length));
      await page.waitForTimeout(100);
    }
    magia = await page.evaluate(() => window.__magia);
    check(flechas > 0, 'los arqueros no tiraron flechas');
    check(magia > 0, 'el mago no reventó ningún cuadrado');
  });

  await flow('niveles en ciclo: ganar sube solo al siguiente; perder baja uno; "Avanzar" apagado repite', browser, async (page) => {
    check((await page.getByTestId('nivel-partida').textContent()).includes('Nivel 1'), 'no dice Nivel 1');
    await page.terminar();
    await page.getByTestId('mejorar').click();
    await page.oro(1000000);
    for (const [id, n] of [['danio', 5], ['radio', 3], ['cadencia', 4], ['tiempo', 3], ['arqueros', 1], ['multiflecha', 2]]) await page.comprar(id, n);
    await page.jugar();
    // Hasta 60 s (en una máquina cargada el reloj del nivel puede ir por delante de los toques).
    for (let i = 0; i < 120 && !(await page.getByTestId('transicion').count()); i++) {
      // Toca donde haya un slime, como alguien que juega.
      const b = await page.evaluate(() => { const r = window.juego.run; const e = r && r.enemies[0]; return e ? window.__aPantalla(e.x, e.y) : null; });
      if (b) await page.tap(b.x, b.y);
      await page.waitForTimeout(500);
    }
    const tr = page.getByTestId('transicion');
    check((await tr.getAttribute('data-gano')) === 'true', 'no ganó el nivel 1 con todo comprado');
    check(Number((await page.getByTestId('transicion-premio').textContent()).replace(/\D/g, '')) > 0, 'sin premio');
    check((await tr.getAttribute('data-siguiente')) === '2', 'no va al nivel 2');
    await page.waitForFunction(() => window.juego.run?.nivel.nivel === 2 && !window.juego.transicion, null, { timeout: 10000 });
    check((await page.getByTestId('nivel-partida').textContent()).includes('Nivel 2'), 'no pasó solo al nivel 2');
    // Perder el 2: baja al 1 para juntar oro.
    await page.terminar();
    await page.waitForTimeout(300);
    check((await page.getByTestId('transicion').getAttribute('data-gano')) === 'false', 'terminar antes de tiempo debe perder');
    check((await page.getByTestId('transicion').textContent()).includes('Bajas al nivel 1'), 'no dice que baja al 1');
    await page.waitForFunction(() => window.juego.run?.nivel.nivel === 1 && !window.juego.transicion, null, { timeout: 10000 });
    // Con "Avanzar" apagado, al ganar repite el mismo.
    await page.getByTestId('abrir-mas').click();
    await page.getByTestId('avanzar').click();
    await page.mouse.click(4, 4);
    check(await page.getByTestId('repitiendo').count(), 'arriba no dice que repite');
    check(!(await page.evaluate(() => window.juego.meta.avanzar)), 'no se apagó Avanzar');
    // Gana el 1 (como si los reventara a todos): con Avanzar apagado, sigue el 1 otra vez.
    await page.evaluate(() => { const r = window.juego.run; r.reventados = r.nivel.total; r.enemies = []; });
    await page.waitForFunction(() => !!window.juego.transicion, null, { timeout: 10000 });
    check((await page.getByTestId('transicion').getAttribute('data-gano')) === 'true', 'no ganó');
    check((await page.getByTestId('transicion').getAttribute('data-siguiente')) === '1', 'con Avanzar apagado no repite el nivel');
    check((await page.evaluate(() => window.juego.meta.jugando)) === 1, 'con Avanzar apagado no repitió el nivel');
  });

  await flow('oro mientras no juegas: se abre en el nivel 3 y se cobra al volver', browser, async (page) => {
    await page.terminar();
    await page.getByTestId('mejorar').click();
    await page.getByTestId('abrir-mas').click();
    check(!(await page.getByTestId('ritmo-inactivo').count()), 'el oro inactivo se ve antes del nivel 3');
    await page.mouse.click(4, 4);
    await page.ajustes();
    for (let i = 0; i < 2; i++) await page.getByTestId('mas-nivel').click();
    await page.mouse.click(4, 4);
    await page.getByTestId('abrir-mas').click();
    check(await page.getByTestId('ritmo-inactivo').count(), 'no se ve el oro por minuto en el nivel 3 (en "⋯")');
    await page.mouse.click(4, 4);
    const antes = await page.evaluate(() => window.juego.meta.oro);
    await page.ajustes();
    await page.getByTestId('simular-hora').click();
    await page.waitForTimeout(300);
    check(await page.getByTestId('bienvenida').count(), 'no salió "Mientras no estabas"');
    check((await page.getByTestId('tiempo-fuera').textContent()).includes('1 h'), 'no dice 1 h fuera');
    const oro = await page.evaluate(() => window.juego.view && 0);
    void oro;
    await page.getByTestId('cobrar').click();
    await page.waitForTimeout(200);
    check(!(await page.getByTestId('bienvenida').count()), 'la ventana no se cerró');
    const despues = await page.evaluate(() => window.juego.meta.oro);
    check(despues > antes, `no se cobró el oro (${antes} → ${despues})`);
    // Los talentos: Oro inactivo sale de Ganancia de oro.
    await page.oro(1000000);
    await page.comprar('danio', 1);
    await page.comprar('oro', 1);
    await page.getByTestId('talento-inactivo').click();
    await page.getByTestId('comprar').click();
    check((await page.getByTestId('detalle').textContent()).includes('1/5'), 'no se compró Oro inactivo');
    check(await page.getByTestId('talento-bolsa').count(), 'no apareció Bolsa grande');
  });

  await flow('anuncio de oro: desde el nivel 3, da unos minutos de oro, luego espera; al volver, ×2 con anuncio', browser, async (page) => {
    await page.terminar();
    await page.getByTestId('mejorar').click();
    await page.getByTestId('cerrar-arbol').click();
    check(!(await page.getByTestId('anuncio-oro').count()), 'el anuncio sale antes del nivel 3');
    await page.ajustes();
    for (let i = 0; i < 2; i++) await page.getByTestId('mas-nivel').click();
    await page.mouse.click(4, 4);
    await page.waitForTimeout(300);
    check(await page.getByTestId('anuncio-oro').isEnabled(), 'no sale el botón del anuncio en el nivel 3');
    const premio = await page.evaluate(() => { let v; window.juego.view.subscribe((x) => (v = x))(); return v.anuncio.oro; });
    // Cerrarlo antes de tiempo no da nada (y se puede volver a intentar).
    const antes = await page.evaluate(() => window.juego.meta.oro);
    await page.getByTestId('anuncio-oro').click();
    check(await page.getByTestId('anuncio-prueba').count(), 'no salió el anuncio');
    await page.getByTestId('cerrar-anuncio').click();
    await page.waitForTimeout(200);
    check((await page.evaluate(() => window.juego.meta.oro)) === antes, 'cerrar el anuncio antes de tiempo dio oro');
    check(await page.getByTestId('anuncio-oro').isEnabled(), 'tras cerrarlo antes de tiempo ya no se puede ver');
    // Visto completo: da el oro, sale "+N de oro" y empieza la espera.
    await page.getByTestId('anuncio-oro').click();
    await page.waitForTimeout(3300);
    await page.getByTestId('cerrar-anuncio').click();
    await page.waitForTimeout(300);
    const despues = await page.evaluate(() => window.juego.meta.oro);
    check(despues - antes >= premio, `el anuncio no dio su oro (${antes} → ${despues}, premio ${premio})`);
    check(await page.getByTestId('anuncio-ganado').count(), 'no sale "+N de oro"');
    check(await page.getByTestId('anuncio-espera').count() && !(await page.getByTestId('anuncio-oro').isEnabled()), 'no empezó la espera para el siguiente');
    check((await page.getByTestId('anuncio-oro').textContent()).includes(`${11} hoy`), 'no cuenta los que quedan hoy (12 al día)');
    await page.ajustes();
    await page.getByTestId('anuncios-recargar').click();
    await page.mouse.click(4, 4);
    await page.waitForTimeout(300);
    check(await page.getByTestId('anuncio-oro').isEnabled(), '"Anuncios: sin espera" no quita la espera');
    // Al volver: cobrar el doble viendo un anuncio.
    await page.ajustes();
    await page.getByTestId('simular-hora').click();
    await page.waitForTimeout(300);
    const inactivo = Number((await page.getByTestId('oro-inactivo').textContent()).replace(/\D/g, ''));
    const sinCobrar = await page.evaluate(() => window.juego.meta.oro);
    await page.getByTestId('cobrar-doble').click();
    await page.waitForTimeout(3300);
    await page.getByTestId('cerrar-anuncio').click();
    await page.waitForTimeout(300);
    check(!(await page.getByTestId('bienvenida').count()), 'la ventana no se cerró tras el anuncio');
    const cobrado = (await page.evaluate(() => window.juego.meta.oro)) - sinCobrar;
    check(inactivo > 0 && cobrado >= 2 * inactivo - 2, `no cobró el doble (${inactivo} → ${cobrado})`);
  });

  await flow('autoapuntado por anuncio: media hora con el círculo apuntando solo (también en un nivel)', browser, async (page) => {
    await page.terminar();
    await page.getByTestId('mejorar').click();
    await page.getByTestId('cerrar-arbol').click();
    check(!(await page.getByTestId('anuncio-auto').count()), 'el autoapuntado por anuncio sale antes del nivel 3');
    await page.ajustes();
    for (let i = 0; i < 2; i++) await page.getByTestId('mas-nivel').click();
    await page.mouse.click(4, 4);
    await page.waitForTimeout(200);
    await page.getByTestId('anuncio-auto').click();
    check(await page.getByTestId('anuncio-prueba').count(), 'no pide el anuncio');
    await page.waitForTimeout(3300);
    await page.getByTestId('cerrar-anuncio').click();
    await page.waitForTimeout(300);
    const resta = await page.getByTestId('auto-restante').textContent();
    check(/(29|30):\d\d/.test(resta), `no dice la media hora (${resta})`);
    await page.jugar();
    await page.waitForTimeout(600);
    check(await page.getByTestId('auto-restante').count(), 'en el nivel no se ve lo que le queda');
    // Sin tocar: el círculo se va solo, rápido, a donde están los slimes.
    // Unos enemigos quietos arriba a la derecha (bajo la franja de arriba, que en un nivel baja con la barra de abajo).
    const inicio = await page.evaluate(() => { const r = window.juego.run; window.__yBlanco = r.arriba + 40; r.salieron = r.nivel.total; r.enemies = r.enemies.slice(0, 4); for (const e of r.enemies) { e.x = 310; e.y = window.__yBlanco; e.vx = 0; e.vy = 0; e.giro = 99; e.vida = e.vidaMax = 1e12; } r.cursor = { x: 60, y: 400 }; r.manual = 99; r.auto.falta = 0; return { ...r.cursor }; });
    await page.waitForTimeout(1500);
    const luego = await page.evaluate(() => ({ ...window.juego.run.cursor }));
    const yBlanco = await page.evaluate(() => window.__yBlanco);
    check(Math.hypot(luego.x - 310, luego.y - yBlanco) < 40 && Math.hypot(luego.x - inicio.x, luego.y - inicio.y) > 80, `el círculo no fue solo y rápido (${JSON.stringify(luego)})`);
  });

  await flow('flechas de hielo (nivel 12): frenan, son de hielo y se pueden apagar', browser, async (page) => {
    await page.terminar();
    await page.getByTestId('mejorar').click();
    await page.ajustes();
    for (let i = 0; i < 11; i++) await page.getByTestId('mas-nivel').click();
    await page.mouse.click(4, 4);
    await page.oro(1000000);
    await page.comprar('danio', 3);
    await page.comprar('arqueros', 1);
    await page.comprar('arcoRapido', 2);
    await page.comprar('flechaHielo', 1);
    check((await page.getByTestId('detalle').textContent()).includes('1/5'), 'no se compró Flechas de hielo');
    check((await page.getByTestId('flechas-modo').textContent()).includes('hielo'), 'no dice que son de hielo');
    check(await page.evaluate(() => window.juego.run.stats.arqueros.hielo > 0), 'las tropas de la pantalla principal no las usan');
    // En un nivel: frenan a quien le pegan.
    await page.jugar();
    await page.waitForTimeout(400);
    await page.evaluate(() => { const r = window.juego.run; r.salieron = r.nivel.total; r.enemies = r.enemies.slice(0, 1); const e = r.enemies[0]; Object.assign(e, { x: 180, y: 250, vida: 1e12, vidaMax: 1e12 }); r.cursor = { x: -999, y: -999 }; });
    await page.waitForTimeout(2500);
    check(await page.evaluate(() => { const r = window.juego.run; const e = r.enemies[0]; return !!e.lento && e.lento.hasta > r.t; }), 'la flecha de hielo no lo frenó');
    await page.terminar();
    await page.getByTestId('mejorar').click();
    await page.getByTestId('seccion-arqueros').click();
    await page.getByTestId('flechas-modo').click();
    check((await page.getByTestId('flechas-modo').textContent()).includes('normales'), 'no se apagan');
    check(await page.evaluate(() => window.juego.run.stats.arqueros.hielo === 0 && window.juego.meta.flechasHielo === false), 'apagarlas no vuelve a las de siempre');
  });

  await flow('glosario: tipos de daño y enemigos (el azul, oculto hasta abrirlo)', browser, async (page) => {
    await page.terminar();
    await page.getByTestId('mejorar').click();
    await page.getByTestId('abrir-mas').click(); await page.getByTestId('abrir-glosario').click();
    for (const tipo of ['fisico', 'fuego', 'hielo', 'energia', 'muerte', 'luz']) check(await page.getByTestId(`tipo-${tipo}`).count(), `falta el tipo ${tipo}`);
    const verde = await page.getByTestId('enemigo-verde').textContent();
    check(verde.includes('Slime verde') && verde.includes('No ataca') && verde.includes('×1.5'), `el verde no muestra sus datos: ${verde}`);
    check((await page.getByTestId('enemigo-azul').textContent()).includes('???'), 'el azul se ve antes de abrirlo');
    await page.mouse.click(4, 4);
    // Los azules salen desde el nivel 4.
    await page.ajustes();
    for (let i = 0; i < 3; i++) await page.getByTestId('mas-nivel').click();
    await page.mouse.click(4, 4);
    await page.getByTestId('abrir-mas').click(); await page.getByTestId('abrir-glosario').click();
    const azul = await page.getByTestId('enemigo-azul').textContent();
    check(azul.includes('Slime azul') && azul.includes('×0.5'), `el azul no se reveló: ${azul}`);
  });

  await flow('slime rojo: desde el nivel 7 le tira piedras a la muralla; si cae, los aliados no atacan', browser, async (page) => {
    await page.terminar();
    await page.getByTestId('mejorar').click();
    await page.oro(1000000);
    await page.comprar('danio', 3);
    await page.comprar('arqueros', 1);
    await page.ajustes();
    // Nivel 9: los rojos son el 10 % de 79 (en el 5 son el 6 % de 47 y a veces, por azar, no sale ninguno).
    for (let i = 0; i < 8; i++) await page.getByTestId('mas-nivel').click();
    await page.mouse.click(4, 4);
    check((await page.getByTestId('nivel-partida').textContent()).includes('Nivel 9'), 'no está en el nivel 9');
    await page.jugar();
    // Lejos de todo: nadie revienta a los rojos y la muralla recibe piedras.
    // (Desde 0.15.0 las piedras pegan menos al principio: con 1 de vida cae con el primer golpe.)
    await page.evaluate(() => { window.juego.run.cursor = { x: -999, y: -999 }; window.juego.run.muro.vida = 1; });
    let rojos = 0;
    for (let i = 0; i < 60 && !(await page.getByTestId('muralla-caida').count()); i++) {
      rojos = Math.max(rojos, await page.evaluate(() => window.juego.run.enemies.filter((e) => e.kind === 'rojo').length));
      await page.waitForTimeout(250);
    }
    check(rojos > 0, 'no salieron slimes rojos en el nivel 9');
    check(await page.getByTestId('muralla-caida').count(), 'la muralla no cayó o no se avisa');
    const flechas = await page.evaluate(() => window.juego.run.arrows.length);
    await page.waitForTimeout(1600);
    const despues = await page.evaluate(() => window.juego.run.arrows.length);
    check(despues === 0 || despues < flechas, 'los arqueros siguen tirando con la muralla caída');
    await page.terminar();
    await page.getByTestId('mejorar').click();
    await page.getByTestId('abrir-mas').click(); await page.getByTestId('abrir-glosario').click();
    const ficha = await page.getByTestId('enemigo-rojo').textContent();
    check(ficha.includes('Slime rojo') && ficha.includes('a la muralla'), `el glosario no muestra al rojo: ${ficha}`);
  });

  await flow('jefe del nivel 10: el Rey Slime con su barra de vida, se le vence y sale en el glosario', browser, async (page) => {
    await page.terminar();
    await page.getByTestId('mejorar').click();
    await page.ajustes();
    for (let i = 0; i < 9; i++) await page.getByTestId('mas-nivel').click();
    await page.mouse.click(4, 4);
    check((await page.getByTestId('nivel-partida').textContent()).includes('Nivel 10'), 'no está en el nivel 10');
    check((await page.getByTestId('nivel-partida').textContent()).includes('JEFE'), 'el selector no marca el jefe');
    await page.jugar();
    await page.waitForTimeout(400);
    check(await page.getByTestId('presenta-jefe').count(), 'no sale el letrero del jefe');
    check((await page.getByTestId('vida-jefe').textContent()).includes('Rey Slime'), 'no está la barra del jefe');
    check((await page.getByTestId('reloj').textContent()).includes('00:3'), 'el nivel de jefe no da 30 s');
    // Lo dejamos casi sin vida y le tocamos encima.
    await page.evaluate(() => { const r = window.juego.run; const b = r.enemies.find((e) => e.kind === 'rey'); b.vida = 0.5; });
    for (let i = 0; i < 20 && !(await page.getByTestId('transicion').count()) && !(await page.getByTestId('aviso').count()); i++) {
      const p = await page.evaluate(() => { const r = window.juego.run; const b = r.enemies.find((e) => e.kind === 'rey'); return b ? window.__aPantalla(b.x, b.y) : null; });
      if (p) await page.tap(p.x, p.y);
      await page.waitForTimeout(250);
    }
    // Al pasar el 10 se abren las misiones: primero su tarjeta (pausa), luego el letrero.
    if (await page.getByTestId('aviso').count()) {
      check(await page.getByTestId('nuevo-misiones').count(), 'la tarjeta no dice que se abrieron las misiones');
      await page.getByTestId('aviso-ok').click();
      await page.waitForTimeout(150);
    }
    check((await page.getByTestId('transicion').getAttribute('data-gano')) === 'true', 'no se venció al jefe');
    check((await page.getByTestId('transicion').textContent()).includes('Rey Slime'), 'el letrero no dice que venciste al Rey Slime');
    await page.getByTestId('mejorar').click();
    await page.getByTestId('abrir-mas').click(); await page.getByTestId('abrir-glosario').click();
    const ficha = await page.getByTestId('enemigo-rey').textContent();
    check(ficha.includes('Rey Slime') && ficha.includes('aturdido'), `el glosario no muestra al jefe: ${ficha}`);
  });

  await flow('segunda zona: campo de batalla con goblins y lobos; el Lobo Blanco en el nivel 20', browser, async (page) => {
    await page.terminar();
    await page.getByTestId('mejorar').click();
    await page.ajustes();
    for (let i = 0; i < 10; i++) await page.getByTestId('mas-nivel').click();
    await page.mouse.click(4, 4);
    check((await page.getByTestId('nivel-partida').textContent()).includes('Campo de batalla'), 'el nivel 11 no dice Campo de batalla');
    await page.jugar();
    await page.waitForTimeout(500);
    check((await page.getByTestId('nivel-partida').textContent()).includes('Campo de batalla'), 'la partida no dice Campo de batalla');
    const tipos = await page.evaluate(() => [...new Set(window.juego.run.enemies.map((e) => e.kind))]);
    check(tipos.every((k) => ['goblin', 'lobo'].includes(k)), `en el nivel 11 salieron: ${tipos.join(', ')}`);
    await page.terminar();
    await page.getByTestId('mejorar').click();
    await page.ajustes();
    for (let i = 0; i < 9; i++) await page.getByTestId('mas-nivel').click();
    await page.mouse.click(4, 4);
    await page.jugar();
    await page.waitForTimeout(500);
    check((await page.getByTestId('vida-jefe').textContent()).includes('Lobo Blanco'), 'el jefe del 20 no es el Lobo Blanco');
    await page.terminar();
    await page.getByTestId('mejorar').click();
    await page.getByTestId('abrir-mas').click(); await page.getByTestId('abrir-glosario').click();
    for (const k of ['goblin', 'lobo', 'orco', 'orcoArquero', 'loboBlanco']) check(!(await page.getByTestId(`enemigo-${k}`).textContent()).includes('???'), `el glosario esconde a ${k}`);
  });

  await flow('tercera zona: Pradera amarilla con arañas y lobos negros; esqueletos y bandidos después', browser, async (page) => {
    await page.terminar();
    await page.getByTestId('mejorar').click();
    await page.ajustes();
    for (let i = 0; i < 20; i++) await page.getByTestId('mas-nivel').click();
    await page.mouse.click(4, 4);
    check((await page.getByTestId('nivel-partida').textContent()).includes('Pradera amarilla'), 'el nivel 21 no dice Pradera amarilla');
    await page.jugar();
    await page.waitForTimeout(500);
    check((await page.getByTestId('nivel-partida').textContent()).includes('Pradera amarilla'), 'la partida no dice Pradera amarilla');
    const tipos = await page.evaluate(() => [...new Set(window.juego.run.enemies.map((e) => e.kind))]);
    check(tipos.every((k) => ['arana', 'loboNegro'].includes(k)), `en el nivel 21 salieron: ${tipos.join(', ')}`);
    await page.terminar();
    await page.getByTestId('mejorar').click();
    await page.ajustes();
    for (let i = 0; i < 4; i++) await page.getByTestId('mas-nivel').click();
    await page.mouse.click(4, 4);
    await page.getByTestId('abrir-mas').click(); await page.getByTestId('abrir-glosario').click();
    for (const k of ['arana', 'esqueleto', 'loboNegro', 'bandido']) check(!(await page.getByTestId(`enemigo-${k}`).textContent()).includes('???'), `el glosario esconde a ${k}`);
  });

  await flow('Esqueleto Mago en el 30, Desierto del 31 al 40 y el Líder de los bandidos en el 40', browser, async (page) => {
    await page.terminar();
    await page.getByTestId('mejorar').click();
    await page.ajustes();
    for (let i = 0; i < 29; i++) await page.getByTestId('mas-nivel').click();
    await page.mouse.click(4, 4);
    await page.jugar();
    await page.waitForTimeout(500);
    check((await page.getByTestId('vida-jefe').textContent()).includes('Esqueleto Mago'), 'el jefe del 30 no es el Esqueleto Mago');
    await page.terminar();
    await page.getByTestId('mejorar').click();
    await page.ajustes();
    await page.getByTestId('mas-nivel').click();
    await page.mouse.click(4, 4);
    check((await page.getByTestId('nivel-partida').textContent()).includes('Desierto'), 'el nivel 31 no dice Desierto');
    await page.jugar();
    await page.waitForTimeout(500);
    const tipos = await page.evaluate(() => [...new Set(window.juego.run.enemies.map((e) => e.kind))]);
    check(tipos.every((k) => ['escorpion', 'bandidoDesierto'].includes(k)), `en el nivel 31 salieron: ${tipos.join(', ')}`);
    await page.terminar();
    await page.getByTestId('mejorar').click();
    await page.ajustes();
    for (let i = 0; i < 9; i++) await page.getByTestId('mas-nivel').click();
    await page.mouse.click(4, 4);
    await page.jugar();
    await page.waitForTimeout(500);
    check((await page.getByTestId('vida-jefe').textContent()).includes('Líder de los bandidos'), 'el jefe del 40 no es el Líder de los bandidos');
    await page.terminar();
    await page.getByTestId('mejorar').click();
    await page.getByTestId('abrir-mas').click(); await page.getByTestId('abrir-glosario').click();
    for (const k of ['escorpion', 'bandidoDesierto', 'minotauro', 'ciclope', 'esqueletoMago', 'liderBandido']) check(!(await page.getByTestId(`enemigo-${k}`).textContent()).includes('???'), `el glosario esconde a ${k}`);
  });

  await flow('Montaña de piedra del 41 al 50 y el Dragón de acero en el 50', browser, async (page) => {
    await page.terminar();
    await page.getByTestId('mejorar').click();
    await page.ajustes();
    for (let i = 0; i < 40; i++) await page.getByTestId('mas-nivel').click();
    await page.mouse.click(4, 4);
    check((await page.getByTestId('nivel-partida').textContent()).includes('Montaña de piedra'), 'el nivel 41 no dice Montaña de piedra');
    await page.jugar();
    await page.waitForTimeout(500);
    const tipos = await page.evaluate(() => [...new Set(window.juego.run.enemies.map((e) => e.kind))]);
    check(tipos.every((k) => ['guerreroHierro', 'golem'].includes(k)), `en el nivel 41 salieron: ${tipos.join(', ')}`);
    await page.terminar();
    await page.getByTestId('mejorar').click();
    await page.ajustes();
    for (let i = 0; i < 9; i++) await page.getByTestId('mas-nivel').click();
    await page.mouse.click(4, 4);
    await page.jugar();
    await page.waitForTimeout(500);
    check((await page.getByTestId('vida-jefe').textContent()).includes('Dragón de acero'), 'el jefe del 50 no es el Dragón de acero');
    await page.terminar();
    await page.getByTestId('mejorar').click();
    await page.getByTestId('abrir-mas').click(); await page.getByTestId('abrir-glosario').click();
    for (const k of ['guerreroHierro', 'golem', 'arqueroHierro', 'dragoncito', 'dragonAcero']) check(!(await page.getByTestId(`enemigo-${k}`).textContent()).includes('???'), `el glosario esconde a ${k}`);
    check(!(await page.getByTestId('enemigo-golemito').count()), 'la piedrita sale en el glosario');
  });

  await flow('caballero (nivel 21) y sacerdote (nivel 31): sus pestañas, pelea en el campo y cura la muralla', browser, async (page) => {
    await page.terminar();
    await page.getByTestId('mejorar').click();
    check(!(await page.getByTestId('seccion-caballero').count()), 'la pestaña del caballero se ve antes del nivel 21');
    await page.ajustes();
    for (let i = 0; i < 20; i++) await page.getByTestId('mas-nivel').click();
    await page.mouse.click(4, 4);
    check(await page.getByTestId('seccion-caballero').count(), 'no sale la pestaña del caballero en el 21');
    check(!(await page.getByTestId('seccion-sacerdote').count()), 'la del sacerdote sale antes del 31');
    await page.oro(1000000);
    await page.getByTestId('seccion-caballero').click();
    await page.getByTestId('talento-caballero').click();
    await page.getByTestId('comprar').click();
    check(await page.getByTestId('talento-espada').count() && (await page.getByTestId('talento-tajo').count()) && (await page.getByTestId('talento-coraza').count()), 'comprar el caballero no abre sus mejoras');
    await page.getByTestId('talento-espada').click();
    await page.getByTestId('comprar').click();
    check((await page.getByTestId('detalle').textContent()).includes('1/10'), 'no se compró Espada');
    check(await page.evaluate(() => !!window.juego.run?.caballero), 'el caballero no llegó al nivel que se juega');
    // En un nivel: camina y le da tajos al que tenga cerca.
    await page.jugar();
    await page.waitForTimeout(600);
    // Solo él y un slime que no se muere (sin que salgan más).
    await page.evaluate(() => { const r = window.juego.run; const k = r.caballero; r.enemies = []; r.salieron = r.nivel.total; r.enemies.push({ id: 99999, kind: 'verde', x: k.x + 30, y: k.y - 40, vx: 0, vy: 0, vida: 1e9, vidaMax: 1e9, giro: 99 }); });
    await page.waitForTimeout(2500);
    check(await page.evaluate(() => { const e = window.juego.run.enemies.find((x) => x.id === 99999); return !!e && e.vida < 1e9; }), 'el caballero no le pegó al enemigo de enfrente');
    await page.terminar();
    await page.getByTestId('mejorar').click();
    // El sacerdote, en el 31: cura la muralla.
    await page.ajustes();
    for (let i = 0; i < 10; i++) await page.getByTestId('mas-nivel').click();
    await page.mouse.click(4, 4);
    await page.oro(1000000);
    await page.getByTestId('seccion-sacerdote').click();
    await page.getByTestId('talento-sacerdote').click();
    await page.getByTestId('comprar').click();
    check(await page.getByTestId('talento-luz').count(), 'comprar el sacerdote no abre sus mejoras');
    await page.waitForTimeout(300);
    check(await page.evaluate(() => !!window.juego.run?.sacerdote), 'el sacerdote no llegó al nivel que se juega');
    // Con el árbol cerrado (abierto, el juego espera) y sin enemigos que le peguen a la muralla.
    await page.getByTestId('cerrar-arbol').click();
    await page.evaluate(() => { const r = window.juego.run; r.enemies = []; r.salieron = r.nivel.total; r.reventados = -999; r.stats = { ...r.stats, duracion: 1e9 }; r.muro.vida = r.muro.max * 0.5; });
    await page.waitForTimeout(3600);
    check((await page.evaluate(() => window.juego.run.muro.vida / window.juego.run.muro.max)) > 0.5, 'el sacerdote no curó la muralla');
  });

  await flow('bruja (nivel 41) y elemento de tu círculo (nivel 45, con anuncio)', browser, async (page) => {
    await page.terminar();
    await page.getByTestId('mejorar').click();
    await page.ajustes();
    for (let i = 0; i < 40; i++) await page.getByTestId('mas-nivel').click();
    await page.mouse.click(4, 4);
    check(await page.getByTestId('seccion-bruja').count(), 'no sale la pestaña de la bruja en el 41');
    check(!(await page.getByTestId('abrir-elemento').count()), 'el elemento se puede cambiar antes del 45');
    await page.oro(1000000);
    await page.oro(1000000);
    await page.getByTestId('seccion-bruja').click();
    await page.getByTestId('talento-bruja').click();
    await page.getByTestId('comprar').click();
    check(await page.getByTestId('talento-rayoOscuro').count(), 'comprar la bruja no abre sus mejoras');
    await page.waitForTimeout(300);
    check(await page.evaluate(() => !!window.juego.run?.bruja), 'la bruja no llegó al nivel que se juega');
    // Su rayo atraviesa: tres en fila desde ella.
    // (Con el árbol cerrado: abierto, el juego espera.)
    await page.getByTestId('cerrar-arbol').click();
    await page.evaluate(() => { const r = window.juego.run; r.enemies = []; r.salieron = r.nivel.total; const x = 84; const y = r.h - 50 - 20 + 2 - 26; for (let i = 0; i < 3; i++) r.enemies.push({ id: 88800 + i, kind: 'bandido', x, y: y - 60 * (i + 1), vx: 0, vy: 0, vida: 1e12, vidaMax: 1e12, giro: 99 }); r.reventados = -999; r.stats = { ...r.stats, duracion: 1e9 }; });
    await page.waitForTimeout(2600);
    check((await page.evaluate(() => window.juego.run.enemies.filter((e) => e.id >= 88800 && e.vida < 1e12).length)) === 3, 'el rayo de la bruja no atravesó a los tres');
    // Elemento: desde el 45, cambiarlo pide un anuncio (cerrarlo antes no cambia nada).
    await page.ajustes();
    for (let i = 0; i < 4; i++) await page.getByTestId('mas-nivel').click();
    await page.mouse.click(4, 4);
    await page.arbol();
    await page.getByTestId('seccion-jugador').click();
    await page.getByTestId('abrir-elemento').click();
    check(await page.getByTestId('elemento').count(), 'no abre la ventana del elemento');
    check((await page.locator('li:has([data-testid="elemento-actual"])').textContent()).includes('Físico'), 'no empieza en físico');
    await page.getByTestId('elemento-hielo').click();
    check(await page.getByTestId('anuncio-prueba').count(), 'cambiar el elemento no pide anuncio');
    await page.getByTestId('cerrar-anuncio').click();
    await page.waitForTimeout(200);
    check((await page.evaluate(() => window.juego.meta.elemento)) === 'fisico', 'cerrar el anuncio antes cambió el elemento');
    await page.getByTestId('elemento-hielo').click();
    await page.waitForTimeout(3300);
    await page.getByTestId('cerrar-anuncio').click();
    await page.waitForTimeout(300);
    check((await page.evaluate(() => window.juego.meta.elemento)) === 'hielo', 'ver el anuncio no cambió el elemento');
    check((await page.evaluate(() => window.juego.run.stats.elemento)) === 'hielo', 'la pantalla principal no tomó el elemento nuevo');
    check((await page.locator('li:has([data-testid="elemento-actual"])').textContent()).includes('Hielo'), 'la ventana no marca el elemento nuevo');
    await page.reload();
    await page.waitForTimeout(1200);
    check((await page.evaluate(() => window.juego.meta.elemento)) === 'hielo', 'el elemento no se guardó');
  });

  await flow('Supervivencia (nivel 26) y Herrería: oleadas, Runas y mejoras que a veces fallan', browser, async (page) => {
    await page.terminar();
    await page.getByTestId('mejorar').click();
    await page.ajustes();
    for (let i = 0; i < 24; i++) await page.getByTestId('mas-nivel').click();
    await page.mouse.click(4, 4);
    check(!(await page.getByTestId('abrir-supervivencia').count()), 'la Supervivencia se ve antes del nivel 26');
    await page.ajustes();
    await page.getByTestId('mas-nivel').click();
    await page.mouse.click(4, 4);
    check((await page.getByTestId('abrir-supervivencia').textContent()).includes('3/3'), 'no se ven 3/3 entradas');
    await page.getByTestId('abrir-supervivencia').click();
    await page.getByTestId('abrir-herreria').click();
    check(await page.getByTestId('herreria').count(), 'no abre la Herrería');
    check(await page.getByTestId('mejorar-baculo').isDisabled(), 'se puede mejorar sin Runas');
    await page.evaluate(() => window.juego.addRunas(100));
    await page.waitForTimeout(100);
    // La primera mejora siempre sale.
    await page.getByTestId('mejorar-baculo').click();
    check((await page.getByTestId('nivel-baculo').textContent()).includes('+1'), 'el báculo no subió a +1');
    check(await page.getByTestId('forja-exito').count(), 'no dice que salió');
    // Forzamos un fallo: la siguiente vez es más probable.
    const antes = await page.getByTestId('chance-baculo').textContent();
    await page.evaluate(() => { window.__random = Math.random; Math.random = () => 0.999; });
    await page.getByTestId('mejorar-baculo').click();
    await page.evaluate(() => { Math.random = window.__random; });
    check(await page.getByTestId('forja-fallo').count(), 'no dice que falló');
    check((await page.getByTestId('nivel-baculo').textContent()).includes('+1'), 'fallar cambió el nivel');
    const despues = await page.getByTestId('chance-baculo').textContent();
    check(despues !== antes && despues.includes('fallos'), `la probabilidad no subió tras fallar: ${antes} → ${despues}`);
    // Tres mejoras al mago cambian su aspecto.
    await page.evaluate(() => { window.__random = Math.random; Math.random = () => 0; });
    await page.getByTestId('mejorar-tunica').click();
    await page.getByTestId('mejorar-tunica').click();
    await page.evaluate(() => { Math.random = window.__random; });
    check((await page.getByTestId('vista-equipo').getAttribute('src')).includes('mago_1'), 'el mago no cambió de aspecto');
    await page.mouse.click(4, 4);
    await page.waitForTimeout(150);
    // Entrar a las oleadas.
    const runas = await page.evaluate(() => window.juego.meta.runas);
    await page.getByTestId('entrar-oleadas').click();
    await page.waitForTimeout(2500);
    check((await page.getByTestId('oleada-actual').textContent()).includes('Oleada'), 'no se ve la oleada');
    check(await page.getByTestId('bote-runas').count(), 'no se ven las Runas juntadas');
    // Salen arriba y bajan hacia la muralla.
    const pos = await page.evaluate(() => Object.fromEntries(window.juego.run.enemies.filter((e) => !e.elite).map((e) => [e.id, e.y])));
    check(Object.keys(pos).length > 0, 'no salió nadie en la oleada');
    await page.waitForTimeout(1500);
    const bajaron = await page.evaluate((pos) => window.juego.run.enemies.filter((e) => pos[e.id] !== undefined).map((e) => e.y > pos[e.id]), pos);
    check(bajaron.length > 0 && bajaron.every(Boolean), 'los de la oleada no bajan hacia la muralla');
    await page.waitForTimeout(4500);
    const bote = await page.evaluate(() => window.juego.run.oleadas.bote);
    await page.terminar();
    await page.waitForTimeout(300);
    check(await page.getByTestId('fin-oleadas').count(), 'no sale el resultado de la Supervivencia');
    check((await page.evaluate(() => window.juego.meta.runas)) === runas + bote, 'no se sumaron las Runas del bote');
    check((await page.evaluate(() => window.juego.meta.supervivencia.entradas)) === 2, 'no gastó una entrada');
    await page.getByTestId('mejorar').click();
    await page.jugar();
    await page.waitForTimeout(300);
    await page.terminar();
    await page.waitForTimeout(300);
    check(!(await page.getByTestId('fin-oleadas').count()), 'un nivel normal muestra el resultado de la Supervivencia');
  });

  await flow('modo pruebas: "+10 min de juego" avanza la partida como si hubieras jugado', browser, async (page) => {
    await page.terminar();
    await page.getByTestId('mejorar').click();
    await page.ajustes();
    await page.getByTestId('jugar-10-min').click();
    await page.waitForTimeout(300);
    const resumen = await page.getByTestId('resultado-simulado').textContent();
    check(/nivel 1 → \d+/.test(resumen), `el resumen no dice el avance: ${resumen}`);
    await page.mouse.click(4, 4);
    const nivel = Number((await page.getByTestId('nivel-partida').textContent()).match(/Nivel (\d+)/)[1]);
    check(nivel >= 8, `en 10 min simulados solo llegó al nivel ${nivel}`);
    await page.getByTestId('talento-danio').click();
    check(!/(^|\D)0\/100/.test(await page.getByTestId('detalle').textContent()), 'no compró nada en el árbol');
  });

  await flow('guardado: al recargar se queda el oro y el árbol, y el juego sigue en un nivel', browser, async (page) => {
    await page.terminar();
    await page.getByTestId('mejorar').click();
    await page.oro(100);
    await page.comprar('danio', 1);
    const oro = await page.evaluate(() => Math.floor(window.juego.meta.oro));
    await page.reload();
    await page.waitForTimeout(1200);
    check(await page.getByTestId('reloj').count(), 'al volver no se juega un nivel');
    check(!(await page.getByTestId('arbol').count()), 'al volver el árbol ya está abierto');
    check((await page.evaluate(() => Math.floor(window.juego.meta.oro))) >= oro, 'el oro no se guardó');
    await page.getByTestId('mejorar').click();
    await page.getByTestId('talento-danio').click();
    check((await page.getByTestId('detalle').textContent()).includes('1/100'), 'el nivel de Daño no se guardó');
  });

  await flow('reiniciar desde cero', browser, async (page) => {
    await page.terminar();
    await page.getByTestId('mejorar').click();
    await page.oro(100);
    await page.comprar('danio', 2);
    await page.ajustes();
    await page.getByTestId('reiniciar').click();
    await page.getByTestId('reiniciar').click();
    await page.waitForTimeout(300);
    check((await page.getByTestId('oro-total').textContent()).trim() === '0', 'quedó oro');
    check(!(await page.getByTestId('arbol').count()), 'tras reiniciar el árbol sigue abierto');
    await page.getByTestId('mejorar').click();
    await page.getByTestId('talento-danio').click();
    check(/(^|\D)0\/100/.test(await page.getByTestId('detalle').textContent()), 'quedó nivel de Daño');
    await page.reload();
    await page.waitForTimeout(1200);
    check(await page.getByTestId('reloj').count(), 'tras reiniciar no empieza jugando como nuevo');
  });

  await flow('misiones del nivel 11: diarias y permanentes dan gemas que compran Reliquias', browser, async (page) => {
    await page.terminar();
    await page.getByTestId('mejorar').click();
    check(!(await page.getByTestId('abrir-misiones').count()), 'las misiones se ven antes del nivel 11');
    check(!(await page.getByTestId('seccion-reliquias').count()), 'las Reliquias se ven antes del nivel 11');
    await page.ajustes();
    for (let i = 0; i < 14; i++) await page.getByTestId('mas-nivel').click();
    await page.mouse.click(4, 4);
    check(await page.getByTestId('abrir-misiones').count(), 'no sale el botón de misiones en el nivel 15');
    check((await page.getByTestId('gemas').textContent()).trim() === '0', 'no empieza con 0 gemas');
    await page.getByTestId('abrir-misiones').click();
    check(await page.getByTestId('misiones').count(), 'no abre la ventana de misiones');
    check((await page.locator('[data-testid^="mision-"]').count()) === 4, 'no hay 3 diarias más el bono');
    check(await page.getByTestId('cobrar-bono').isDisabled(), 'el bono se puede cobrar sin completar');
    await page.getByTestId('misiones-permanentes').click();
    check(!(await page.getByTestId('cobrar-nivel15').isDisabled()), '"Llega al nivel 15" no está lista');
    check(await page.getByTestId('cobrar-nivel20').isDisabled(), '"Llega al nivel 20" está lista sin llegar');
    await page.getByTestId('cobrar-nivel15').click();
    await page.waitForTimeout(150);
    check(!(await page.getByTestId('cobrar-nivel15').count()), 'se puede cobrar dos veces');
    check((await page.getByTestId('misiones').textContent()).includes('5'), 'no muestra las gemas');
    await page.mouse.click(4, 4);
    check((await page.getByTestId('gemas').textContent()).trim() === '5', 'no sumó 5 gemas');
    await page.getByTestId('seccion-reliquias').click();
    await page.getByTestId('talento-poder').click();
    await page.getByTestId('comprar').click();
    await page.waitForTimeout(150);
    check((await page.getByTestId('gemas').textContent()).trim() === '0', 'Poder ancestral no costó 5 gemas');
    check((await page.getByTestId('detalle').textContent()).includes('1/10'), 'Poder ancestral no subió');
    check(await page.getByTestId('oro-total').count(), 'falta el oro');
    // Modo pruebas: +10 gemas y otro día.
    await page.ajustes();
    await page.getByTestId('mas-gemas').click();
    const antes = await page.evaluate(() => window.juego.meta.misiones.diarias.join());
    let cambio = false;
    for (let i = 0; i < 5 && !cambio; i++) {
      await page.getByTestId('nuevo-dia').click();
      cambio = (await page.evaluate(() => window.juego.meta.misiones.diarias.join())) !== antes;
    }
    check(cambio, '"Nuevo día" no cambia las diarias');
    await page.mouse.click(4, 4);
    check((await page.getByTestId('gemas').textContent()).trim() === '10', 'no sumó las 10 gemas de prueba');
  });

  await flow('ranking del nivel 17 sin conexión: tu fila y tu nombre', browser, async (page) => {
    await page.terminar();
    await page.getByTestId('mejorar').click();
    await page.ajustes();
    for (let i = 0; i < 15; i++) await page.getByTestId('mas-nivel').click();
    await page.mouse.click(4, 4);
    check(!(await page.getByTestId('abrir-ranking').count()), 'el ranking se ve antes del nivel 17');
    await page.ajustes();
    await page.getByTestId('mas-nivel').click();
    await page.mouse.click(4, 4);
    await page.getByTestId('abrir-mas').click(); await page.getByTestId('abrir-ranking').click();
    await page.waitForTimeout(300);
    check(await page.getByTestId('ranking-sin-conexion').count(), 'no avisa que no hay ranking en línea');
    check((await page.getByTestId('ranking-tuyo').textContent()).includes('17'), 'tu fila no dice nivel 17');
    await page.getByTestId('nombre-jugador').fill('  Kike  ');
    await page.getByTestId('guardar-nombre').click();
    await page.waitForTimeout(150);
    check((await page.getByTestId('ranking-tuyo').textContent()).includes('Kike'), 'tu fila no trae tu nombre');
    await page.reload();
    await page.waitForTimeout(1200);
    check((await page.evaluate(() => window.juego.meta.nombre)) === 'Kike', 'el nombre no se guardó');
  });

  await flow('ranking compartido (en Claude): tabla ordenada, tu fila se escribe y la basura no entra', browser, async (page) => {
    await page.terminar();
    await page.getByTestId('mejorar').click();
    await page.ajustes();
    for (let i = 0; i < 17; i++) await page.getByTestId('mas-nivel').click();
    await page.mouse.click(4, 4);
    await page.getByTestId('abrir-mas').click(); await page.getByTestId('abrir-ranking').click();
    await page.waitForTimeout(400);
    check(!(await page.getByTestId('ranking-sin-conexion').count()), 'dice sin conexión teniendo base de datos');
    const filas = await page.$$eval('[data-testid^="ranking-"]', (els) => els.map((e) => e.textContent.replace(/\s+/g, ' ').trim()));
    check(filas.length === 4, `deberían ser 4 filas (3 buenas y la tuya), hay ${filas.length}: ${filas.join(' | ')}`);
    check(filas[0].includes('Lupita') && filas[0].includes('Nivel 31'), `la primera no es Lupita: ${filas[0]}`);
    check(filas[1].includes('Beto') && filas[2].includes('Ana'), `el empate no va por reventados: ${filas.join(' | ')}`);
    check(!filas.some((f) => f.includes('Tramposo')), 'entró una fila con nivel imposible');
    check(filas[3].includes('Nivel 18') && filas[3].includes('4'), `tu fila no va cuarta con nivel 18: ${filas[3]}`);
    await page.getByTestId('nombre-jugador').fill('Kike');
    await page.getByTestId('guardar-nombre').click();
    await page.waitForTimeout(200);
    const mia = await page.evaluate(() => window.__ranking.get('u-yo'));
    check(mia && mia.nombre === 'Kike' && mia.nivel === 18, `no se escribió tu fila: ${JSON.stringify(mia)}`);
    check(await page.evaluate(() => [...window.__ranking.keys()].every((k) => k !== 'u-otro' || window.__ranking.get(k).nombre === 'Lupita')), 'se escribió la fila de otro');
  }, {
    init: () => {
      const filas = new Map([
        ['u-ana', { nombre: 'Ana', nivel: 22, reventados: 500 }],
        ['u-beto', { nombre: 'Beto', nivel: 22, reventados: 9000 }],
        ['u-otro', { nombre: 'Lupita', nivel: 31, reventados: 40000 }],
        ['u-trampa', { nombre: 'Tramposo', nivel: 1e12, reventados: 1 }],
      ]);
      window.__ranking = filas;
      const oyentes = [];
      const avisar = () => {
        const docs = [...filas.entries()].sort((a, b) => b[1].nivel - a[1].nivel).map(([id, d]) => ({ id, data: () => ({ ...d }) }));
        for (const fn of oyentes) fn({ docs, metadata: { fromCache: false } });
      };
      const consulta = { orderBy: () => consulta, limit: () => consulta, onSnapshot: (fn) => { oyentes.push(fn); setTimeout(avisar, 30); return () => {}; } };
      const db = { collection: () => consulta, doc: (ruta) => ({ set: async (data) => { filas.set(ruta.split('/')[1], data); setTimeout(avisar, 10); } }) };
      window.claude = { use: async (n) => (n === 'db' ? db : n === 'user' ? { id: async () => 'u-yo' } : null) };
    },
  });

  await flow('PvP del nivel 19: liga de 100, pelea con batalla, intentos, tienda y fin de semana', browser, async (page) => {
    await page.terminar();
    await page.getByTestId('mejorar').click();
    await page.ajustes();
    for (let i = 0; i < 17; i++) await page.getByTestId('mas-nivel').click();
    await page.mouse.click(4, 4);
    check(!(await page.getByTestId('abrir-pvp').count()), 'el PvP se ve antes del nivel 19');
    await page.ajustes();
    await page.getByTestId('mas-nivel').click();
    await page.mouse.click(4, 4);
    check((await page.getByTestId('abrir-pvp').textContent()).includes('5/5'), 'el botón no dice 5/5');
    await page.getByTestId('abrir-pvp').click();
    await page.waitForTimeout(300);
    check((await page.getByTestId('pvp-liga').textContent()).includes('Bronce'), 'no empieza en Bronce');
    check((await page.locator('[data-testid="pvp-rival"]').count()) === 99, 'no hay 99 rivales');
    check((await page.locator('[data-testid="pvp-tuyo"]').count()) === 1, 'no está tu fila');
    check(/\d/.test(await page.getByTestId('mi-poder').textContent()), 'no se ve tu poder');
    // Números chicos (antes eran cientos de miles al abrir el PvP) y tu castillo con tus tropas.
    const poder = Number((await page.getByTestId('mi-poder-total').textContent()).replace(/\D/g, ''));
    check(poder > 0 && poder < 2000, `el poder se ve muy grande al empezar (${poder})`);
    check(await page.getByTestId('mi-castillo').count(), 'no se ve tu castillo en el PvP');
    await page.locator('[data-testid^="pelear-"]').nth(50).click();
    check(await page.getByTestId('batalla').count(), 'no abre la batalla');
    // El campo de batalla: el castillo del rival arriba y el tuyo abajo, con sus tropas; vuelan disparos.
    check(await page.getByTestId('castillo-rival').count() && (await page.getByTestId('castillo-tuyo').count()), 'no están los dos castillos');
    const rivalArqueros = Number(await page.getByTestId('castillo-rival').getAttribute('data-arqueros'));
    check(rivalArqueros === 1, `el rival no tiene su arquero (${rivalArqueros})`);
    const yArriba = (await page.getByTestId('castillo-rival').locator('.torre').boundingBox()).y;
    const yAbajo = (await page.getByTestId('castillo-tuyo').locator('.torre').boundingBox()).y;
    check(yArriba < yAbajo, 'el castillo del rival no está arriba del tuyo');
    await page.waitForTimeout(700);
    check((await page.locator('.disparo').count()) > 0, 'no vuelan disparos en la batalla');
    await page.getByTestId('batalla-saltar').click();
    check((await page.getByTestId('pvp-gano').count()) + (await page.getByTestId('pvp-perdio').count()) === 1, 'no sale el resultado');
    await page.getByTestId('batalla-ok').click();
    check((await page.getByTestId('pvp-intentos').textContent()).includes('4/5'), 'no gastó un intento');
    const medallas = Number(await page.getByTestId('pvp-medallas').textContent());
    check(medallas === 1 || medallas === 3, `medallas raras: ${medallas}`);
    // Con medallas (modo pruebas), la tienda vende una pelea extra si no estás lleno.
    await page.mouse.click(4, 4);
    await page.ajustes();
    await page.getByTestId('mas-medallas').click();
    await page.mouse.click(4, 4);
    await page.getByTestId('abrir-pvp').click();
    await page.getByTestId('abrir-tienda-pvp').click();
    check(!(await page.getByTestId('comprar-intento').isDisabled()), 'no deja comprar pelea extra con 4/5');
    await page.getByTestId('comprar-intento').click();
    check(await page.getByTestId('comprar-intento').isDisabled(), 'deja comprar pelea extra con 5/5');
    check((await page.evaluate(() => window.juego.meta.pvp.intentos)) === 5, 'la pelea extra no sumó');
    await page.mouse.click(4, 4);
    await page.mouse.click(4, 4);
    // Modo pruebas: intentos llenos y cerrar la semana.
    await page.evaluate(() => { window.juego.meta.pvp.intentos = 1; });
    await page.ajustes();
    await page.getByTestId('pvp-recargar').click();
    await page.getByTestId('pvp-fin-semana').click();
    await page.mouse.click(4, 4);
    await page.getByTestId('abrir-pvp').click();
    await page.waitForTimeout(200);
    check(await page.getByTestId('pvp-resultado').count(), 'no sale cómo te fue la semana');
    check((await page.getByTestId('pvp-intentos').textContent()).includes('5/5'), 'no llenó los intentos');
    await page.getByTestId('pvp-ok').click();
    check(!(await page.getByTestId('pvp-resultado').count()), 'el resultado no se quita');
    await page.getByTestId('abrir-tienda-pvp').click();
    check(await page.getByTestId('comprar-intento').isDisabled(), 'deja comprar pelea extra con 5/5');
    const oro = await page.evaluate(() => window.juego.meta.oro);
    await page.getByTestId('comprar-oro').click();
    check((await page.evaluate(() => window.juego.meta.oro)) > oro, 'el cofre no dio oro');
    await page.getByTestId('comprar-estandarte').click();
    check((await page.evaluate(() => window.juego.meta.pvp.estandarte)) === 1, 'no subió el Estandarte');
  });

  await flow('una sola pantalla: Mejorar abre el árbol encima y pausa; punto rojo solo si hay algo fuera de la barra; sin tocar, sigue solo', browser, async (page) => {
    // Mejorar abre el árbol encima del juego (y lo pausa); al cerrarlo sigue.
    await page.getByTestId('mejorar').click();
    await page.waitForTimeout(200);
    check(await page.getByTestId('arbol').count(), 'Mejorar no abre el árbol');
    check((await page.getByTestId('mejorar').getAttribute('aria-pressed')) === 'true', 'el botón Mejorar no se ve apretado con el árbol abierto');
    const t0 = await page.evaluate(() => window.juego.run.t);
    await page.waitForTimeout(600);
    check((await page.evaluate(() => window.juego.run.t)) === t0, 'con el árbol abierto el nivel sigue corriendo');
    await page.getByTestId('cerrar-arbol').click();
    await page.waitForTimeout(400);
    check(!(await page.getByTestId('arbol').count()), 'el árbol no se cerró');
    check((await page.evaluate(() => window.juego.run.t)) > t0, 'al cerrar el árbol el nivel no siguió');
    // La muralla sube sobre la barra de abajo (la cámara se levanta lo que mide la barra).
    const barra = await page.getByTestId('rapida').boundingBox();
    check(barra.height > 60 && Math.abs((await page.evaluate(() => window.juego.abajoNivel)) - barra.height) < 2, 'la escena no sabe cuánto mide la barra de abajo');
    // Al principio solo Daño está a la mano, y está en la barra: sin punto rojo en Mejorar.
    await page.oro(10000);
    await page.waitForTimeout(200);
    check(!(await page.getByTestId('punto-mejorar').count()), 'el punto rojo sale aunque todo lo comprable esté en la barra');
    await page.comprar('danio', 3);
    await page.getByTestId('cerrar-arbol').click();
    await page.waitForTimeout(300);
    check(await page.getByTestId('punto-mejorar').count(), 'no sale el punto rojo con cosas comprables fuera de la barra');
    // Los menús de "⋯" pausan mientras están abiertos.
    await page.getByTestId('abrir-mas').click();
    check(await page.evaluate(() => window.juego.pausado), 'el menú abierto no pausa');
    await page.mouse.click(4, 4);
    await page.waitForTimeout(200);
    check(!(await page.evaluate(() => window.juego.pausado)), 'al cerrar el menú sigue en pausa');
    // Sin tocar nada, los niveles se encadenan solos.
    const partidas = await page.evaluate(() => window.juego.meta.partidas);
    await page.terminar();
    await page.waitForFunction((p) => window.juego.meta.partidas > p && window.juego.run && !window.juego.run.terminada && !window.juego.transicion, partidas, { timeout: 12000 });
    check(await page.getByTestId('reloj').count(), 'no siguió solo el siguiente nivel');
  });

  await flow('autoapuntado: el círculo va solo (despacio) y tocar lo lleva al instante', browser, async (page) => {
    await page.terminar();
    await page.getByTestId('mejorar').click();
    await page.oro(10000);
    await page.comprar('danio', 1);
    await page.comprar('radio', 3);
    await page.comprar('autoapuntar', 1);
    check((await page.getByTestId('detalle').textContent()).includes('1/5'), 'no se compró el Autoapuntado');
    await page.jugar();
    await page.waitForTimeout(300);
    // Los slimes, lejos del centro: así el círculo tiene a dónde ir.
    const inicio = await page.evaluate(() => { const r = window.juego.run; for (const e of r.enemies) { e.x = 310; e.y = 120; e.vx = 0; e.vy = 0; e.giro = 99; } r.auto.falta = 0; return { ...r.cursor }; });
    await page.waitForTimeout(2000);
    const luego = await page.evaluate(() => ({ ...window.juego.run.cursor }));
    const avance = Math.hypot(luego.x - inicio.x, luego.y - inicio.y);
    check(avance > 5 && avance < 40, `el círculo no se movió solo y despacio (${avance.toFixed(1)})`);
    await page.tap(0.2, 0.6);
    await page.waitForTimeout(150);
    const tocado = await page.evaluate(() => ({ ...window.juego.run.cursor, manual: window.juego.run.manual }));
    check(Math.abs(tocado.x - 72) < 4 && tocado.manual < 1, `tocar no llevó el círculo al instante (${tocado.x.toFixed(1)})`);
    await page.waitForTimeout(1000);
    const quieto = await page.evaluate(() => ({ ...window.juego.run.cursor }));
    check(Math.abs(quieto.x - tocado.x) < 0.5, 'el autoapuntado no esperó después de tocar');
  });

  for (const [w, h] of [[320, 568], [390, 844], [768, 1024]]) {
    await flow(`pantalla ${w}×${h}: nada se sale`, browser, async (page) => {
      const desborda = () => page.evaluate(() => document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight);
      check(!(await desborda()), 'la partida se desborda');
      await page.terminar();
      await page.waitForTimeout(300);
      check(!(await desborda()), 'el fin se desborda');
      await page.getByTestId('mejorar').click();
      await page.oro(1000000);
      for (const id of ['danio', 'radio', 'oro', 'cadencia']) await page.comprar(id, 3);
      await page.ajustes();
      for (let i = 0; i < 18; i++) await page.getByTestId('mas-nivel').click();
      await page.mouse.click(4, 4);
      check(await page.getByTestId('seccion-reliquias').count(), 'no salen las Reliquias');
      await page.getByTestId('abrir-mas').click();
      check(await page.getByTestId('abrir-ranking').count(), 'no sale el ranking en "⋯"');
      await page.mouse.click(4, 4);
      // Las 4 pestañas y todo el encabezado (oro, gemas, misiones, glosario, ajustes) dentro de la pantalla.
      const arriba = await page.$$eval('[data-testid^="seccion-"], [data-testid^="abrir-"], [data-testid="oro-total"], [data-testid="gemas"], [data-testid="ritmo-inactivo"]', (els) => els.filter((e) => { const r = e.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth || r.top < 0; }).map((e) => e.dataset.testid));
      check(arriba.length === 0, `no caben arriba: ${arriba.join(', ')}`);
      for (const sec of ['jugador', 'mago', 'arqueros', 'reliquias']) {
        await page.getByTestId(`seccion-${sec}`).click();
        // En pantallas chicas el árbol se desliza: cada nodo, al llevarlo a la vista, cabe completo.
        const fuera = await page.$$eval('[data-testid^="talento-"], [data-testid="jugar"], [data-testid="abrir-mejorar"], [data-testid="cerrar-arbol"]', (els) => els.filter((e) => { e.scrollIntoView({ block: 'nearest' }); const r = e.getBoundingClientRect(); const caja = e.closest('[data-testid="lienzo-arbol"]')?.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight || (caja && (r.top < caja.top - 14 || r.bottom > caja.bottom + 12)); }).map((e) => e.dataset.testid));
        check(fuera.length === 0, `en ${sec} se salen: ${fuera.join(', ')}`);
      }
      check(!(await desborda()), 'el árbol se desborda');
      await page.getByTestId('abrir-pvp').click();
      const fueraPvp = await page.$$eval('[data-testid="pvp-liga"], [data-testid="mi-poder"], [data-testid="abrir-tienda-pvp"], [data-testid="pvp-intentos"]', (els) => els.filter((e) => { const r = e.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth || r.top < 0 || r.bottom > innerHeight; }).map((e) => e.dataset.testid));
      check(fueraPvp.length === 0, `en el PvP se salen: ${fueraPvp.join(', ')}`);
      check(!(await desborda()), 'el PvP se desborda');
      await page.mouse.click(4, 4);
      await page.ajustes();
      for (let i = 0; i < 8; i++) await page.getByTestId('mas-nivel').click();
      await page.mouse.click(4, 4);
      const fila = await page.$$eval('[data-testid="abrir-supervivencia"], [data-testid="abrir-pvp"], [data-testid="jugar"]', (els) => els.filter((e) => { const r = e.getBoundingClientRect(); return r.left < 0 || r.right > innerWidth; }).map((e) => e.dataset.testid));
      check(fila.length === 0, `los botones de abajo no caben: ${fila.join(', ')}`);
      await page.getByTestId('abrir-supervivencia').click();
      await page.getByTestId('abrir-herreria').click();
      check(!(await desborda()), 'la Herrería se desborda');
    }, { viewport: { width: w, height: h } });
  }

  await flow('diario de pruebas: pregunta cómo te sientes cada 10 min, anota compras y niveles, notas y copiar', browser, async (page) => {
    // A los 10 min de juego (aquí, adelantados) sale la pregunta; no pausa el juego.
    await page.evaluate(() => { window.juego.diario.jugadoMin = 9.99; });
    await page.getByTestId('animo').waitFor({ timeout: 5000 });
    check(!(await page.evaluate(() => window.juego.pausado)), 'la pregunta pausa el juego');
    await page.getByTestId('animo-3').click();
    check(!(await page.getByTestId('animo').count()), 'la pregunta no se fue al contestar');
    await page.terminar();
    await page.waitForTimeout(200);
    await page.ajustes();
    const resumen = await page.getByTestId('diario-resumen').textContent();
    check(resumen.includes('😀 1') && /1 niveles? \(1 perdido/.test(resumen), `el resumen no cuenta el ánimo o el nivel: ${resumen}`);
    await page.getByTestId('diario-nota').fill('nivel 1: no entendí la barra');
    await page.getByTestId('diario-anotar').click();
    await page.getByTestId('diario-copiar').click();
    const json = await page.getByTestId('diario-json').inputValue();
    const d = JSON.parse(json);
    check(d.entradas.some((e) => e.tipo === 'nota' && e.texto.includes('no entendí')) && d.entradas.some((e) => e.tipo === 'animo' && e.valor === 3) && d.entradas.some((e) => e.tipo === 'nivel'), 'el diario copiado no trae la nota, el ánimo o el nivel');
    // Se guarda: al recargar sigue ahí.
    await page.reload();
    await page.waitForTimeout(1200);
    check((await page.evaluate(() => window.juego.diario.entradas.filter((e) => e.tipo === 'nota').length)) === 1, 'el diario no se guardó');
  });

  await flow('versión para compartir: sin botones de pruebas', browser, async (page) => {
    check(await page.getByTestId('reloj').count(), 'el archivo no arrancó');
    check(!(await page.getByTestId('terminar').count()), 'trae un botón de terminar el nivel');
    check(!(await page.evaluate(() => !!window.juego?.diario)), 'la versión para compartir trae el diario de pruebas');
  }, { url: 'file://' + path.resolve(__dirname, '../../dist-archivo/campo-de-slimes.html') });

  await browser.close();
  if (proc) proc.kill();
  for (const [name, ok, msg] of results) console.log(`${ok ? '✓' : '✗'} ${name}${ok ? '' : `\n    ${msg}`}`);
  const fails = results.filter((r) => !r[1]).length;
  console.log(`\n${results.length - fails}/${results.length} flujos bien`);
  process.exit(fails ? 1 : 0);
})();
