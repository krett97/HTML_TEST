# Charla: asistente de voz con Claude

Una app para el móvil: **tocas el círculo, hablas y Claude te contesta en voz alta al momento**. Se instala en la pantalla de inicio como cualquier app (es una PWA) y funciona en Android (Chrome) y en iPhone (Safari).

## Cómo consigue responder "al instante"

1. **Tu voz se transcribe en el propio móvil** (reconocimiento de voz del navegador, gratis y sin esperas), y se envía en cuanto terminas la frase.
2. **La respuesta llega en streaming**: el servidor reenvía cada trozo de texto según Claude lo escribe.
3. **Habla frase a frase**: en cuanto llega la primera frase completa, el móvil empieza a leerla mientras Claude sigue escribiendo el resto.
4. **Esfuerzo bajo** (`CHARLA_EFFORT=low`): Claude razona poco antes de empezar a hablar, que es lo que más retrasa la primera palabra.
5. **Caché de la conversación**: en cada turno solo se procesa lo nuevo.
6. **Respuestas cortas y habladas**: sin listas ni formato, pensadas para oírse.

Debajo de cada respuesta verás cuánto tardó en llegar la primera palabra.

Puedes **interrumpir** a Claude tocando el círculo mientras habla, y activar **Manos libres** para que vuelva a escucharte solo al terminar.

## Estructura

```
server.js          Servidor Node: sirve la app y llama a la API de Claude (streaming)
public/
  index.html       Interfaz
  app.js           Micrófono, conversación y lectura en voz alta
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

El comportamiento de Claude (tono, longitud de las respuestas, idioma…) se cambia en el texto `SYSTEM_PROMPT` de `server.js`.

## Notas

- **Navegadores**: el reconocimiento de voz funciona en Chrome (Android, ordenador) y Safari (iPhone, iPad, Mac). En Firefox puedes usar la caja de texto.
- **La voz** que lee las respuestas es la del sistema del móvil. Si suena robótica, instala o elige una voz en español de mejor calidad en los ajustes de texto a voz del teléfono; la app elige la mejor que encuentre.
- **Coste**: cada mensaje se cobra por tokens en tu cuenta de la Claude Console. El historial completo se reenvía en cada turno (con caché, así que lo repetido sale mucho más barato); toca **+** para empezar una conversación nueva.
- Si Claude rechaza una petición por sus filtros de seguridad, la API la reintenta automáticamente con un modelo de reserva.
