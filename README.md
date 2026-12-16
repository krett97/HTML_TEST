# Charla: entrevistas y conversación por voz con Claude

Una app para el móvil que escucha y en la que Claude contesta al momento. Se instala en la pantalla de inicio como cualquier app (es una PWA) y funciona en Android (Chrome) y en iPhone (Safari). Tiene dos modos, que se eligen en **Ajustes**:

- **Entrevista en inglés** (el modo por defecto): el móvil escucha al entrevistador y Claude **escribe al instante lo que tú deberías contestar, en inglés y en primera persona, como si fuera tú**. Las respuestas se basan en lo que pongas en **Sobre mí**: de dónde eres, tu familia, estudios, trabajo, gustos y cómo es tu personalidad (escríbelo en español). Por ejemplo, si pones «Soy de Monterrey, nací ahí y a los 10 años me fui a vivir a Puebla con mi familia» y te preguntan *"Hi, where are you from?"*, la app te propone *"Hi! I'm from Monterrey. I was born there, and when I was ten I moved to Puebla with my family."* Si preguntan algo que no está en «Sobre mí» (aficiones, opiniones, anécdotas…), Claude lo improvisa según tu personalidad y lo mantiene coherente durante toda la conversación. Lo único que no se inventa son títulos, empresas, cargos, fechas o datos oficiales.
- **Asistente de voz**: hablas tú y Claude te contesta en voz alta.

## Escucha continua

Con el botón **Activar escucha continua** el micrófono se queda siempre abierto: cada vez que alguien termina una frase, se envía sola y el micrófono vuelve a abrirse. No hace falta tocar nada. La pantalla se mantiene encendida mientras está activa.

- **Si lees en voz alta la respuesta que te propone**, la app reconoce que es la misma y no la toma como una pregunta nueva, aunque el reconocimiento entienda mal algunas palabras. Puedes empezar a leer en cuanto aparece la primera frase: la respuesta no se corta, y lo que diga el entrevistador mientras tanto se contesta al terminar.
- **La respuesta te sigue mientras lees**, como un teleprompter: lo que ya leíste se atenúa y el texto sube solo, sin hacer scroll. Con la escucha continua activada, los controles se reducen a una franja abajo y se oculta la caja de texto (para escribir, para la escucha continua).
- **Si el entrevistador hace la pregunta en varios trozos**, con pausas, la app los junta y Claude contesta a la pregunta completa.
- **Ruidos y palabras sueltas** ("okay", "hmm") se ignoran: Claude decide que no hace falta contestar.
- En el modo asistente, si hablas mientras Claude habla, **se calla y te escucha**.

En el modo entrevista, la respuesta no se lee en voz alta (la oiría el entrevistador). Si usas auriculares y quieres oírla, actívalo en Ajustes.

## Cómo consigue responder "al instante"

1. **Tu voz la transcribe el reconocimiento de voz del navegador** (el servicio de Google en Chrome, el de Apple en Safari; gratis y muy rápido), y el texto se envía en cuanto terminas la frase. A Claude solo le llega texto, nunca audio.
2. **La respuesta llega en streaming**: el servidor reenvía cada trozo de texto según Claude lo escribe.
3. **Habla frase a frase**: en cuanto llega la primera frase completa, el móvil empieza a leerla mientras Claude sigue escribiendo el resto.
4. **Esfuerzo bajo** (`CHARLA_EFFORT=low`): Claude razona poco antes de empezar a hablar, que es lo que más retrasa la primera palabra.
5. **Caché de la conversación**: en cada turno solo se procesa lo nuevo.
6. **Respuestas cortas y habladas**: sin listas ni formato, pensadas para oírse.

Debajo de cada respuesta verás cuánto tardó en llegar la primera palabra. Tocando el círculo mientras Claude contesta, lo interrumpes.

## Estructura

```
server.js          Servidor Node: sirve la app y llama a la API de Claude (streaming)
public/
  index.html       Interfaz
  app.js           Micrófono, modos, escucha continua y lectura en voz alta
  styles.css       Estilos
  manifest.webmanifest, sw.js, icon*   Para instalarla como app
render.yaml        Despliegue en Render con un clic
.env.example       Variables de configuración
```

La clave de la API **solo vive en el servidor**; el móvil nunca la ve.

## 1. Probarla en tu ordenador

Necesitas [Node.js](https://nodejs.org) 20 o superior.

```bash
npm install
```

Credenciales: inicia sesión en tu cuenta de la Claude Console con `ant auth login` (no hace falta crear clave), o copia `.env.example` a `.env` y pon tu `ANTHROPIC_API_KEY`.

```bash
npm start
```

Abre http://localhost:3000 en Chrome, toca el círculo y habla.

> El micrófono solo funciona en páginas seguras (`https://` o `localhost`). Por eso, para usarla desde el móvil, publícala (paso 2).

## 2. Publicarla para usarla en el móvil

### Opción A: Render (lo más sencillo)

1. Sube este repositorio a GitHub (ya lo está).
2. En [render.com](https://render.com): **New → Blueprint** y elige el repositorio y la rama donde está este código; usará `render.yaml`.
3. Cuando te lo pida, rellena:
   - `ANTHROPIC_API_KEY`: tu clave de la API (https://platform.claude.com/settings/keys).
     Si tienes Claude Max, Ultra o Team, tu plan incluye créditos de API cada mes: en claude.ai ve a **Settings → Billing → API credits** y vincula tu organización de la Console ([detalles](https://platform.claude.com/docs/en/about-claude/api-credits-for-subscribers)).
   - `APP_PASSWORD`: una contraseña cualquiera. **Ponla**: si no, cualquiera que encuentre la dirección podría gastar tu saldo.
4. Render te dará una dirección `https://charla-xxxx.onrender.com`. Ábrela en el móvil.

El plan gratuito de Render "se duerme" tras un rato sin uso y la primera petición tras despertarse tarda bastante. Para respuesta instantánea siempre, usa un plan que no se duerma (o cualquier otro hosting de Node: Railway, Fly.io, un VPS…; solo hace falta `npm install` y `npm start` con las variables de entorno).

### Opción B: túnel temporal desde tu ordenador

Con la app arrancada (`npm start`), en otra terminal:

```bash
npx cloudflared tunnel --url http://localhost:3000
```

Te dará una dirección `https://….trycloudflare.com` que puedes abrir en el móvil mientras el ordenador esté encendido.

## 3. Instalarla en el móvil

- **Android (Chrome)**: menú ⋮ → **Instalar app** (o "Añadir a pantalla de inicio").
- **iPhone (Safari)**: botón Compartir → **Añadir a pantalla de inicio**.

La primera vez te pedirá permiso para el micrófono (y la contraseña, si pusiste `APP_PASSWORD`).

## Configuración

| Variable | Para qué | Por defecto |
|---|---|---|
| `ANTHROPIC_API_KEY` | Clave de la API de Claude | (obligatoria fuera de tu ordenador) |
| `APP_PASSWORD` | Contraseña que pide la app | sin contraseña |
| `CHARLA_EFFORT` | Cuánto razona Claude antes de hablar: `low` es lo más rápido; `medium` da respuestas más elaboradas y tarda algo más | `low` |
| `CHARLA_MODEL` | Modelo de Claude | `claude-opus-5-5` |
| `PORT` | Puerto del servidor | `3000` |

El comportamiento de Claude (tono, longitud de las respuestas, idioma…) se cambia en los textos `ASSISTANT_PROMPT` e `interviewPrompt` de `server.js`.

## Notas

- **Navegadores**: el reconocimiento de voz funciona en Chrome (Android, ordenador) y Safari (iPhone, iPad, Mac). En Firefox puedes usar la caja de texto.
- **Idioma del micrófono**: en el modo entrevista escucha en inglés; en el modo asistente, en el idioma del móvil.
- **"Sobre mí"** se guarda solo en tu móvil y se envía con cada pregunta para que Claude conteste como tú.
- **La voz** que lee las respuestas es la del sistema del móvil. Si suena robótica, instala o elige una voz en español de mejor calidad en los ajustes de texto a voz del teléfono; la app elige la mejor que encuentre.
- **Coste**: cada mensaje se cobra por tokens en tu cuenta de la Claude Console. El historial completo se reenvía en cada turno (con caché, así que lo repetido sale mucho más barato); toca **+** para empezar una conversación nueva.
- Si Claude rechaza una petición por sus filtros de seguridad, la API la reintenta automáticamente con un modelo de reserva.
