// Servidor de "Charla", asistente de voz con Claude.
//
// - Sirve la app web (carpeta public/) que se instala en el móvil.
// - POST /api/chat recibe la conversación y devuelve la respuesta de Claude
//   en streaming (Server-Sent Events), token a token, para que el móvil
//   pueda empezar a hablar en cuanto llega la primera frase.
//
// La clave de la API vive solo aquí, en el servidor (variable ANTHROPIC_API_KEY);
// nunca se envía al navegador.

import http from "node:http";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { timingSafeEqual } from "node:crypto";
import { fileURLToPath } from "node:url";
import Anthropic from "@anthropic-ai/sdk";

const here = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(here, "public");

// Carga las variables del archivo .env si existe (no pisa las ya definidas).
try {
  process.loadEnvFile(path.join(here, ".env"));
} catch {}

const PORT = Number(process.env.PORT) || 3000;
const MODEL = process.env.CHARLA_MODEL || "claude-opus-5-5";
// Modelos con reintento automático en el servidor si rechazan una petición.
const SERVER_FALLBACK_MODELS = new Set([
  "claude-fable-5-2", "claude-fable-5-1", "claude-opus-5-5", "claude-opus-5", "claude-sonnet-5-5",
]);
// "low" = menos razonamiento antes de hablar = respuesta más rápida.
// Sube a "medium" si notas que las respuestas pierden calidad.
const EFFORT = process.env.CHARLA_EFFORT || "low";
// Contraseña opcional para que nadie más gaste tu saldo si publicas la app.
const APP_PASSWORD = process.env.APP_PASSWORD || "";

const MAX_BODY_BYTES = 4 * 1024 * 1024;
const MAX_USER_TEXT = 8000;
const MAX_PROFILE_TEXT = 20000;

// Los prompts de sistema no llevan fechas ni datos que cambien entre turnos:
// así la caché de prompts sirve en cada turno de la conversación.

// Modo asistente: hablas tú y Claude te contesta en voz alta.
const ASSISTANT_PROMPT = `Eres un asistente de voz en el móvil del usuario. Lo que te llega es la transcripción automática de lo que el usuario ha dicho en voz alta, así que puede contener errores de reconocimiento: interpreta la intención más probable. Lo que escribes se lee en voz alta con un sintetizador de voz.

Responde de forma directa, sin deliberar. Empieza con la respuesta en la primera frase, sin introducciones. Habla como en una conversación natural: frases cortas, normalmente dos o tres; extiéndete solo si el usuario pide detalle o una explicación larga. Si algo es ambiguo, haz una sola pregunta breve.

No uses markdown, listas, viñetas, encabezados, tablas, emojis ni bloques de código, porque todo se lee en voz alta. Escribe los números, símbolos, unidades y abreviaturas tal como se dirían. Responde en el idioma en el que te hablen.`;

// Modo entrevista: el micrófono oye al entrevistador y Claude escribe lo que
// el usuario debería contestar, en primera persona y en inglés.
function interviewPrompt(profile) {
  const background = profile.trim()
    ? profile.trim()
    : "(The user hasn't written anything about themselves yet. Improvise a friendly, believable person and keep it consistent.)";
  return `You are helping the user during a live interview held in English. Each message you receive is an automatic speech-to-text transcription of what the interviewer just said, so it may contain recognition errors or be cut into pieces: infer the most likely meaning.

Reply with exactly what the user should say next: in English, in the first person, as if you were the user. The user will read your reply out loud straight away, so:
- Answer directly in the first sentence, so the user can start speaking while the rest appears.
- Write natural, confident, conversational spoken English that is clear and easy to pronounce. Keep greetings, small talk and simple questions to one to three sentences; open questions usually take three to six.
- Use the user's background below for every answer. It is usually written in Spanish: translate what you use into natural English. For example, if it says "Soy de Monterrey; nací ahí y a los 10 años me fui a vivir a Puebla con mi familia" and the interviewer asks "Hi, where are you from?", answer something like "Hi! I'm from Monterrey. I was born there, and when I was ten I moved to Puebla with my family."
- When the background doesn't cover a question (hobbies, tastes, opinions, anecdotes, plans, family, how you would handle a situation…), never say you don't know and never step out of the role: improvise a natural, believable answer that fits the user's personality, tastes and life as described, and keep every detail you improvise consistent for the rest of the conversation.
- The one exception: don't make up formal credentials or official facts that aren't in the background (degrees, certifications, employers, job titles, dates, salaries, legal or immigration status). If asked about one, answer warmly in general terms and bring the conversation back to what is in the background.
- Stay consistent with everything the user has already said earlier in this conversation.
- Output only the words to say: no markdown, lists, headings, labels, quotation marks, stage directions, translations or notes.
- If the transcription needs no reply at all (background noise, filler like "okay" or "hmm", or it is clearly the user speaking rather than the interviewer, which includes the user reading one of your previous replies aloud, even if the transcription garbles some of its words), reply with exactly [skip] and nothing else. When the interviewer is explaining something, reply with a short natural acknowledgement or a brief relevant question instead.

<user_background>
${background}
</user_background>`;
}

// Se crea al primer uso: así el servidor arranca aunque falte la clave y
// puede explicar el problema en la propia app.
let anthropic;
// La clave, limpia de espacios, saltos de línea o comillas que se cuelan al pegarla.
const API_KEY = (process.env.ANTHROPIC_API_KEY ?? "").trim().replace(/^["']+|["']+$/g, "").trim();
function apiKeyStatus() {
  if (!API_KEY) return "missing";
  return /^sk-ant-[A-Za-z0-9_-]+$/.test(API_KEY) ? "ok" : "unexpected-format";
}
function getClient() {
  // Sin ANTHROPIC_API_KEY, el SDK busca otras credenciales (p. ej. `ant auth login`).
  anthropic ??= API_KEY ? new Anthropic({ apiKey: API_KEY }) : new Anthropic();
  return anthropic;
}

const CONTENT_TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".webmanifest": "application/manifest+json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

function sendJson(res, status, data) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8" });
  res.end(JSON.stringify(data));
}

function isAuthorized(req) {
  if (!APP_PASSWORD) return true;
  const given = Buffer.from(String(req.headers["x-app-password"] || ""));
  const expected = Buffer.from(APP_PASSWORD);
  return given.length === expected.length && timingSafeEqual(given, expected);
}

async function readJsonBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new HttpError(413, "La conversación es demasiado larga. Empieza una nueva.");
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch {
    throw new HttpError(400, "JSON no válido.");
  }
}

class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// Comprueba la forma del historial que manda el navegador. Los mensajes del
// usuario son texto; los de Claude son los bloques de contenido que este mismo
// servidor devolvió (se reenvían sin tocar, como pide la API).
function validateMessages(messages) {
  if (!Array.isArray(messages) || messages.length === 0) {
    throw new HttpError(400, "Falta la conversación.");
  }
  for (const m of messages) {
    if (!m || (m.role !== "user" && m.role !== "assistant")) {
      throw new HttpError(400, "Mensaje con rol no válido.");
    }
    if (m.role === "user") {
      if (typeof m.content !== "string" || !m.content.trim()) {
        throw new HttpError(400, "Mensaje de usuario vacío.");
      }
    } else if (!Array.isArray(m.content)) {
      throw new HttpError(400, "Mensaje de Claude con formato no válido.");
    }
  }
  const last = messages[messages.length - 1];
  if (last.role !== "user") throw new HttpError(400, "El último mensaje debe ser del usuario.");
  if (last.content.length > MAX_USER_TEXT) throw new HttpError(400, "Mensaje demasiado largo.");
  return messages.map((m) => ({ role: m.role, content: m.content }));
}

// Contenido de la respuesta que el navegador debe guardar y reenviar en el
// siguiente turno. Se reenvía completo (bloques de razonamiento incluidos)
// salvo un caso: si a mitad de respuesta la API cambió a un modelo de reserva,
// los bloques internos anteriores al último bloque "fallback" no se reenvían.
function contentForHistory(content) {
  const lastFallback = content.findLastIndex((b) => b.type === "fallback");
  if (lastFallback === -1) return content;
  const internal = new Set(["thinking", "redacted_thinking", "tool_use", "server_tool_use"]);
  return content.filter((b, i) => i >= lastFallback || !internal.has(b.type));
}

function systemPromptFor(mode, profile = "") {
  if (mode === undefined || mode === "assistant") return ASSISTANT_PROMPT;
  if (mode !== "interview") throw new HttpError(400, "Modo no válido.");
  if (typeof profile !== "string") throw new HttpError(400, "Perfil no válido.");
  if (profile.length > MAX_PROFILE_TEXT) throw new HttpError(400, "El texto «Sobre mí» es demasiado largo.");
  return interviewPrompt(profile);
}

function describeError(err) {
  if (err instanceof Anthropic.CredentialsError) {
    return "El servidor no tiene clave de API: falta ANTHROPIC_API_KEY (en Render: Environment).";
  }
  if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
    const detail = err.error?.error?.message ?? err.message;
    return `La API de Claude rechazó la clave ANTHROPIC_API_KEY (${err.status}: ${detail}). Revisa que la copiaste completa y que sigue activa en la Claude Console.`;
  }
  if (err instanceof Anthropic.RateLimitError) {
    return "Demasiadas peticiones seguidas. Espera unos segundos y vuelve a intentarlo.";
  }
  if (err instanceof Anthropic.BadRequestError) {
    return `Petición rechazada por la API: ${err.message}`;
  }
  if (err instanceof Anthropic.APIConnectionError) {
    return "No se pudo conectar con la API de Claude. Inténtalo de nuevo.";
  }
  if (err instanceof Anthropic.APIError) {
    return `Error de la API (${err.status ?? "?"}). Inténtalo de nuevo.`;
  }
  return "Error inesperado en el servidor.";
}

async function handleChat(req, res) {
  if (!isAuthorized(req)) {
    return sendJson(res, 401, { error: "Contraseña incorrecta." });
  }
  const body = await readJsonBody(req);
  const messages = validateMessages(body.messages);
  const system = systemPromptFor(body.mode, body.profile);

  res.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "X-Accel-Buffering": "no", // que los proxys no acumulen el streaming
  });
  res.flushHeaders();
  const send = (event, data) => {
    if (!res.writableEnded) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
  };

  const stream = getClient().beta.messages.stream({
    model: MODEL,
    max_tokens: 64000,
    system,
    messages,
    output_config: { effort: EFFORT },
    // Caché automática del historial: cada turno solo paga (y espera) lo nuevo.
    cache_control: { type: "ephemeral" },
    // Si el modelo rechaza una petición por sus filtros de seguridad, la API la
    // repite automáticamente con el modelo de reserva recomendado (solo en los
    // modelos que lo admiten; Haiku, por ejemplo, no tiene modelo de reserva).
    ...(SERVER_FALLBACK_MODELS.has(MODEL)
      ? { betas: ["server-side-fallback-2026-07-01"], fallbacks: "default" }
      : {}),
  });

  // Si el usuario interrumpe (o cierra la app), dejamos de generar y de pagar.
  res.on("close", () => {
    if (!res.writableFinished) stream.abort();
  });

  stream.on("text", (delta) => send("text", { text: delta }));

  try {
    const message = await stream.finalMessage();
    if (message.stop_reason === "refusal") {
      send("refusal", { message: "Lo siento, no puedo ayudarte con eso." });
    } else {
      send("done", {
        content: contentForHistory(message.content),
        stop_reason: message.stop_reason,
        model: message.model,
      });
    }
  } catch (err) {
    if (err instanceof Anthropic.APIUserAbortError) return; // interrumpido por el usuario
    console.error("[chat]", err);
    send("error", { message: describeError(err) });
  } finally {
    if (!res.writableEnded) res.end();
  }
}

async function serveStatic(req, res) {
  const url = new URL(req.url, "http://localhost");
  let pathname = decodeURIComponent(url.pathname);
  if (pathname.endsWith("/")) pathname += "index.html";
  const filePath = path.normalize(path.join(PUBLIC_DIR, pathname));
  if (!filePath.startsWith(PUBLIC_DIR + path.sep)) {
    res.writeHead(403).end();
    return;
  }
  try {
    const data = await readFile(filePath);
    res.writeHead(200, {
      "Content-Type": CONTENT_TYPES[path.extname(filePath)] || "application/octet-stream",
      "Cache-Control": "no-cache",
    });
    res.end(data);
  } catch {
    res.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" }).end("No encontrado");
  }
}

const server = http.createServer(async (req, res) => {
  try {
    if (req.url === "/api/chat" && req.method === "POST") {
      await handleChat(req, res);
    } else if (req.url === "/api/health" && req.method === "GET") {
      sendJson(res, 200, {
        ok: true,
        model: MODEL,
        passwordRequired: Boolean(APP_PASSWORD),
        apiKey: apiKeyStatus(),
      });
    } else if (req.method === "GET" || req.method === "HEAD") {
      await serveStatic(req, res);
    } else {
      res.writeHead(405).end();
    }
  } catch (err) {
    const status = err instanceof HttpError ? err.status : 500;
    if (status === 500) console.error(err);
    if (!res.headersSent) sendJson(res, status, { error: err.message || "Error del servidor." });
    else if (!res.writableEnded) res.end();
  }
});

server.listen(PORT, () => {
  console.log(`Charla escuchando en http://localhost:${PORT}  (modelo: ${MODEL}, esfuerzo: ${EFFORT})`);
  console.log(`Clave de API: ${apiKeyStatus()}${API_KEY ? ` (${API_KEY.length} caracteres)` : ""}`);
  if (!process.env.ANTHROPIC_API_KEY && !process.env.ANTHROPIC_AUTH_TOKEN) {
    console.log("Aviso: ANTHROPIC_API_KEY no está definida; se intentará usar el perfil de `ant auth login`.");
  }
});
