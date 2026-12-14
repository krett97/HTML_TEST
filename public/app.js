// Charla: escuchas, y Claude contesta al momento.
//
// Dos modos (se eligen en Ajustes):
//  - Entrevista en inglés: el micrófono oye al entrevistador y Claude escribe
//    al instante lo que tú deberías contestar, en inglés y en primera persona,
//    usando lo que hayas puesto en «Sobre mí».
//  - Asistente de voz: hablas tú y Claude te contesta en voz alta.
//
// «Escucha continua» deja el micrófono siempre abierto: cada frase se envía al
// terminarla y el micrófono se vuelve a abrir solo. Lo que suena igual que la
// última respuesta de Claude (porque la estás leyendo en voz alta, o porque la
// lee el altavoz) se ignora, para que no se conteste a sí mismo.

const $ = (sel) => document.querySelector(sel);
const els = {
  body: document.body,
  log: $("#log"),
  live: $("#live"),
  orb: $("#orb"),
  status: $("#status"),
  form: $("#composer"),
  input: $("#text"),
  newChat: $("#newChat"),
  continuous: $("#continuous"),
  continuousText: $("#continuousText"),
  modeLabel: $("#modeLabel"),
  settingsBtn: $("#settingsBtn"),
  settings: $("#settings"),
  settingsForm: $("#settingsForm"),
  profile: $("#profile"),
  profileField: $("#profileField"),
  voiceOut: $("#voiceOut"),
};

const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const synth = "speechSynthesis" in window ? window.speechSynthesis : null;
const SKIP = "[skip]"; // en modo entrevista, Claude lo usa cuando no hay que contestar nada

// ---------------------------------------------------------------------------
// Ajustes
// ---------------------------------------------------------------------------

const settings = loadSettings();

function loadSettings() {
  let saved = {};
  try {
    saved = JSON.parse(localStorage.getItem("charla.settings")) || {};
  } catch {}
  const mode = saved.mode === "assistant" ? "assistant" : "interview";
  return {
    mode,
    profile: typeof saved.profile === "string" ? saved.profile : "",
    // En entrevista no se lee en voz alta por defecto: lo oiría el entrevistador.
    voice: typeof saved.voice === "boolean" ? saved.voice : mode === "assistant",
  };
}

function saveSettings() {
  localStorage.setItem("charla.settings", JSON.stringify(settings));
}

const isInterview = () => settings.mode === "interview";
const listenLang = () => (isInterview() ? "en-US" : navigator.language || "es-ES");

const TEXT = {
  interview: {
    sub: "entrevista",
    idle: "Toca para escuchar al entrevistador",
    listening: "Escuchando… toca para enviar ya",
    listeningContinuous: "Escuchando al entrevistador…",
    thinking: "Preparando tu respuesta…",
    writing: "Escribiendo tu respuesta…",
    speaking: "Leyendo tu respuesta…",
    emptyTitle: "Modo entrevista en inglés",
    emptyText:
      "Activa la escucha continua y deja el móvil cerca. Cuando el entrevistador hable, aquí aparecerá lo que puedes contestar, en inglés y como si fueras tú. Cuéntale quién eres en «Sobre mí» (Ajustes): lo que no esté ahí lo improvisará según tu personalidad.",
  },
  assistant: {
    sub: "con Claude",
    idle: "Toca para hablar",
    listening: "Te escucho… toca para terminar",
    listeningContinuous: "Te escucho, habla cuando quieras",
    thinking: "Pensando…",
    writing: "Escribiendo…",
    speaking: "Hablando… puedes interrumpirme",
    emptyTitle: "Toca el círculo y habla.",
    emptyText:
      "Claude te contestará en voz alta en cuanto termines. Con la escucha continua no hace falta tocar nada: habla cuando quieras, incluso para interrumpirle.",
  },
};

// ---------------------------------------------------------------------------
// Estado
// ---------------------------------------------------------------------------

const state = {
  history: [], // conversación tal como se envía a la API
  turn: null, // respuesta en curso
  recentAnswers: [], // últimas respuestas de Claude (para reconocer el eco)
  echoUntil: 0,
  notice: "", // aviso puntual en la línea de estado
  password: localStorage.getItem("appPassword") || "",
  wakeLock: null,
};

const mic = {
  continuous: false, // escucha continua activada
  rec: null, // sesión de reconocimiento abierta
  restartTimer: 0,
  failures: 0,
};

// ---------------------------------------------------------------------------
// Interfaz
// ---------------------------------------------------------------------------

function render() {
  const turn = state.turn;
  const t = TEXT[settings.mode];
  let phase = "idle";
  if (turn?.speaking) phase = "speaking";
  else if (turn) phase = "thinking";
  else if (mic.rec || mic.continuous) phase = "listening";

  els.body.dataset.phase = phase;
  els.body.dataset.mode = settings.mode;
  els.body.dataset.continuous = mic.continuous ? "on" : "off";
  els.body.dataset.mic = mic.rec ? "on" : "off";
  els.modeLabel.textContent = t.sub;

  let status = t.idle;
  if (state.notice) status = state.notice;
  else if (phase === "speaking") status = t.speaking;
  else if (phase === "thinking") status = turn.shown ? t.writing : t.thinking;
  else if (phase === "listening") status = mic.continuous ? t.listeningContinuous : t.listening;
  els.status.textContent = status;

  els.orb.setAttribute(
    "aria-label",
    turn ? "Interrumpir" : mic.rec ? "Enviar lo que he oído" : "Escuchar",
  );
  els.continuous.setAttribute("aria-pressed", String(mic.continuous));
  els.continuousText.textContent = mic.continuous
    ? "Escucha continua activada · tocar para parar"
    : "Activar escucha continua";
}

function setNotice(text) {
  state.notice = text;
  render();
}

function renderEmpty() {
  const t = TEXT[settings.mode];
  const box = document.createElement("div");
  box.className = "empty";
  box.innerHTML = '<p class="empty-title"></p><p class="empty-text"></p>';
  box.children[0].textContent = t.emptyTitle;
  box.children[1].textContent = t.emptyText;
  els.log.replaceChildren(box);
}

function addMessage(role, text = "") {
  els.log.querySelector(".empty")?.remove();
  const el = document.createElement("div");
  el.className = `msg ${role}`;
  el.textContent = text;
  els.log.append(el);
  scrollToEnd();
  return el;
}

function addMeta(el, text) {
  const meta = document.createElement("span");
  meta.className = "meta";
  meta.textContent = text;
  el.append(meta);
}

function scrollToEnd() {
  els.log.scrollTop = els.log.scrollHeight;
}

// En entrevista, la pregunta queda arriba y la respuesta debajo, para leerla
// desde el principio aunque sea larga.
function scrollToQuestion(el) {
  const top = el.getBoundingClientRect().top - els.log.getBoundingClientRect().top;
  els.log.scrollTo({ top: els.log.scrollTop + top - 8, behavior: "instant" });
}

// ---------------------------------------------------------------------------
// Voz de salida: lee cada frase en cuanto está completa
// ---------------------------------------------------------------------------

function pickVoice(lang) {
  if (!synth) return null;
  const base = lang.split("-")[0].toLowerCase();
  const norm = (v) => v.lang.toLowerCase().replace("_", "-");
  const candidates = synth.getVoices().filter((v) => norm(v).startsWith(base));
  const score = (v) =>
    (norm(v) === lang.toLowerCase() ? 4 : 0) +
    (/natural|neural|premium|enhanced|google/i.test(v.name) ? 2 : 0) +
    (v.localService ? 1 : 0);
  return candidates.sort((a, b) => score(b) - score(a))[0] || null;
}
synth?.getVoices(); // algunos navegadores cargan las voces al pedirlas

// iOS solo deja hablar al sintetizador si la primera vez ocurre tras un toque.
let synthUnlocked = false;
function unlockSpeech() {
  if (!synth || synthUnlocked) return;
  synthUnlocked = true;
  const u = new SpeechSynthesisUtterance(" ");
  u.volume = 0;
  synth.speak(u);
}

// Quita lo que no debe leerse en voz alta (por si se cuela algo de formato).
function cleanForSpeech(text) {
  return text
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/[*_#`>|~]+/g, " ")
    .replace(/^\s*[-•]\s+/gm, "")
    .replace(/\s+/g, " ")
    .trim();
}

// Busca el final de la primera frase completa del búfer.
function sentenceEnd(buffer) {
  const m = /[.!?…]+["'»”)\]]*(?=\s)|\n/.exec(buffer);
  if (m) return m.index + m[0].length;
  // Frase muy larga sin punto: corta en una coma o espacio para no esperar.
  if (buffer.length > 180) {
    const cut = Math.max(buffer.lastIndexOf(", ", 180), buffer.lastIndexOf(" ", 180));
    if (cut > 40) return cut + 1;
  }
  return -1;
}

class Speaker {
  constructor({ enabled, lang, onStart, onFinish }) {
    this.enabled = enabled && Boolean(synth);
    this.lang = lang;
    this.voice = this.enabled ? pickVoice(lang) : null;
    this.buffer = "";
    this.pending = 0;
    this.ended = false;
    this.muted = false; // se calló porque alguien empezó a hablar
    this.cancelled = false; // turno descartado: ya no avisa al terminar
    this.finished = false;
    this.started = false;
    this.utterances = new Set(); // referencias vivas: evita que Chrome pierda eventos
    this.onStart = onStart;
    this.onFinish = onFinish;
  }

  push(text) {
    this.buffer += text;
    let end;
    while ((end = sentenceEnd(this.buffer)) !== -1) {
      this.#say(this.buffer.slice(0, end));
      this.buffer = this.buffer.slice(end);
    }
  }

  end() {
    this.ended = true;
    if (this.buffer.trim()) this.#say(this.buffer);
    this.buffer = "";
    this.#maybeFinish();
  }

  // Deja de hablar, pero el turno sigue y avisará al terminar.
  mute() {
    this.muted = true;
    this.utterances.clear();
    synth?.cancel();
  }

  // Deja de hablar y no avisa de nada más.
  cancel() {
    this.cancelled = true;
    this.mute();
  }

  #say(text) {
    const clean = cleanForSpeech(text);
    if (!clean || !this.enabled || this.muted) return;
    const u = new SpeechSynthesisUtterance(clean);
    u.lang = this.voice?.lang || this.lang;
    if (this.voice) u.voice = this.voice;
    u.rate = 1.05;
    this.pending++;
    this.utterances.add(u);
    let done = false;
    u.onstart = () => {
      if (!this.started && !this.muted) {
        this.started = true;
        this.onStart?.();
      }
    };
    u.onend = u.onerror = () => {
      if (done) return;
      done = true;
      this.utterances.delete(u);
      this.pending--;
      this.#maybeFinish();
    };
    synth.speak(u);
  }

  #maybeFinish() {
    if (this.ended && this.pending <= 0 && !this.cancelled && !this.finished) {
      this.finished = true;
      this.onFinish?.();
    }
  }
}

// ---------------------------------------------------------------------------
// Reconocer el eco: ¿lo que se oye es la respuesta de Claude repetida?
// ---------------------------------------------------------------------------

function words(text) {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[’']/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .split(" ")
    .filter(Boolean);
}

function answerBigrams() {
  const set = new Set();
  const refs = [...state.recentAnswers, state.turn?.partial || ""];
  for (const ref of refs) {
    const w = words(ref);
    for (let i = 0; i < w.length - 1; i++) set.add(`${w[i]} ${w[i + 1]}`);
    if (w.length === 1) set.add(w[0]);
  }
  return set;
}

// Solo hace falta filtrar cuando puede haber eco: en entrevista (lees tú la
// respuesta) o mientras el altavoz está leyendo.
function echoPossible() {
  if (isInterview()) return true;
  return settings.voice && (Boolean(state.turn?.speaking) || performance.now() < state.echoUntil);
}

// Quita del principio lo que coincide con la respuesta (p. ej. el final de la
// frase que se estaba leyendo antes de que alguien hablara).
function stripEcho(text) {
  const w = words(text);
  const ref = answerBigrams();
  let i = 0;
  while (i < w.length - 1 && ref.has(`${w[i]} ${w[i + 1]}`)) i++;
  if (i < 2) return text.trim();
  // Conserva el texto original desde la primera palabra que no es eco.
  const original = text.trim().split(/\s+/);
  return original.length === w.length ? original.slice(i + 1).join(" ") : w.slice(i + 1).join(" ");
}

function soundsLikeAnswer(text) {
  const w = words(text);
  if (!w.length) return true;
  const ref = answerBigrams();
  if (w.length === 1) return ref.has(w[0]) || [...ref].some((b) => b.split(" ").includes(w[0]));
  let hits = 0;
  for (let i = 0; i < w.length - 1; i++) if (ref.has(`${w[i]} ${w[i + 1]}`)) hits++;
  return hits / (w.length - 1) >= 0.6;
}

function rememberAnswer(text) {
  if (!text?.trim()) return;
  state.recentAnswers = [...state.recentAnswers, text].slice(-2);
}

// ---------------------------------------------------------------------------
// Micrófono
// ---------------------------------------------------------------------------

function startMic() {
  clearTimeout(mic.restartTimer);
  if (!SpeechRecognition) {
    mic.continuous = false;
    setNotice("Este navegador no reconoce voz. Usa Chrome en Android o Safari en iPhone, o escribe abajo.");
    return;
  }
  if (mic.rec) return;

  const rec = new SpeechRecognition();
  rec.lang = listenLang();
  rec.interimResults = true;
  rec.continuous = false; // cada sesión termina en una pausa; la escucha continua abre otra
  rec.maxAlternatives = 1;
  mic.rec = rec;

  let finalText = "";
  let interimText = "";
  let delivered = false;
  const deliver = (text) => {
    if (delivered || !text.trim()) return;
    delivered = true;
    els.live.textContent = "";
    onUtterance(text);
  };

  rec.onresult = (event) => {
    mic.failures = 0;
    if (state.notice.startsWith("Problemas")) state.notice = "";
    interimText = "";
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const r = event.results[i];
      if (r.isFinal) finalText += r[0].transcript;
      else interimText += r[0].transcript;
    }
    const heard = finalText + interimText;
    els.live.textContent = heard;
    maybeStopSpeaking(heard);
    // En cuanto hay frase final, se envía sin esperar a que se cierre el micro.
    if (finalText.trim()) {
      deliver(finalText);
      try { rec.stop(); } catch {}
    }
  };
  rec.onerror = (event) => {
    rec.lastError = event.error;
  };
  rec.onend = () => {
    if (mic.rec === rec) mic.rec = null;
    if (rec.discarded) return render();
    // Algunos navegadores no marcan el resultado como final: usa lo que haya.
    if (!delivered && interimText.trim()) deliver(interimText);
    if (!delivered) els.live.textContent = "";

    const err = rec.lastError;
    if (err === "not-allowed" || err === "service-not-allowed") {
      mic.continuous = false;
      updateWakeLock();
      return setNotice("Permite el acceso al micrófono para poder escuchar.");
    }
    if (mic.continuous) {
      // Nunca se apaga: se vuelve a abrir, esperando más si algo falla.
      const failed = err && err !== "no-speech" && err !== "aborted";
      mic.failures = failed ? mic.failures + 1 : 0;
      if (mic.failures >= 3) state.notice = "Problemas con el micrófono, reintentando…";
      const delay = failed ? Math.min(8000, 400 * 2 ** mic.failures) : 120;
      mic.restartTimer = setTimeout(startMic, delay);
    } else if (!delivered && err === "no-speech") {
      state.notice = "No he oído nada. Toca para volver a intentarlo.";
    } else if (!delivered && err && err !== "aborted") {
      state.notice = `Error del micrófono (${err}).`;
    }
    render();
  };

  try {
    rec.start();
  } catch {
    mic.rec = null;
    if (mic.continuous) mic.restartTimer = setTimeout(startMic, 1000);
    else state.notice = "No se pudo abrir el micrófono.";
  }
  render();
}

// send = true: termina la sesión y envía lo oído; si no, lo descarta.
function stopMic({ send = false } = {}) {
  clearTimeout(mic.restartTimer);
  const rec = mic.rec;
  if (rec && !send) {
    rec.discarded = true;
    mic.rec = null;
    els.live.textContent = "";
  }
  try {
    if (rec) send ? rec.stop() : rec.abort();
  } catch {}
  render();
}

// Si alguien empieza a hablar mientras el altavoz lee la respuesta, se calla.
function maybeStopSpeaking(heard) {
  const turn = state.turn;
  if (!turn?.speaking || turn.speaker.muted) return;
  const text = stripEcho(heard);
  if (words(text).length >= 2 && !soundsLikeAnswer(text)) {
    turn.speaker.mute();
    turn.speaking = false;
    render();
  }
}

// Una frase completa del micrófono.
function onUtterance(raw) {
  let text = raw.trim();
  if (echoPossible()) {
    text = stripEcho(text);
    if (!text || soundsLikeAnswer(text)) return; // es la respuesta de Claude: se ignora
  }
  if (!text) return;
  const turn = state.turn;
  // La pregunta seguía (Claude aún no había empezado a contestar, o en
  // entrevista aún no había terminado): se junta con lo anterior.
  if (turn && !turn.done && (!turn.partial || isInterview())) {
    discardTurn(turn);
    ask(`${turn.userMsg.content} ${text}`, { userBubble: turn.userBubble });
    return;
  }
  ask(text);
}

// ---------------------------------------------------------------------------
// Conversación con Claude
// ---------------------------------------------------------------------------

async function* readEvents(body) {
  const reader = body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) return;
    buffer += value;
    let sep;
    while ((sep = buffer.indexOf("\n\n")) !== -1) {
      const block = buffer.slice(0, sep);
      buffer = buffer.slice(sep + 2);
      let event = "message";
      let data = "";
      for (const line of block.split("\n")) {
        if (line.startsWith("event:")) event = line.slice(6).trim();
        else if (line.startsWith("data:")) data += line.slice(5).trim();
      }
      if (data) yield { event, data: JSON.parse(data) };
    }
  }
}

const isSkip = (text) => isInterview() && text.trim().toLowerCase().startsWith(SKIP);
const mightBeSkip = (text) => isInterview() && SKIP.startsWith(text.trim().toLowerCase());

async function ask(text, { userBubble } = {}) {
  interrupt();
  state.notice = "";
  const userMsg = { role: "user", content: text };
  if (userBubble?.isConnected) userBubble.textContent = text;
  else userBubble = addMessage("user", text);
  const bubble = addMessage("assistant");
  bubble.classList.add("pending");
  if (isInterview()) scrollToQuestion(userBubble);

  const turn = {
    userMsg,
    userBubble,
    bubble,
    partial: "", // texto recibido
    shown: 0, // cuánto se ha mostrado y enviado a la voz
    done: false, // respuesta completa recibida
    speaking: false,
    controller: new AbortController(),
    startedAt: performance.now(),
    firstTextAt: 0,
  };
  turn.speaker = new Speaker({
    enabled: settings.voice,
    lang: listenLang(),
    onStart: () => {
      if (state.turn !== turn) return;
      turn.speaking = true;
      render();
    },
    onFinish: () => finishTurn(turn),
  });
  state.turn = turn;
  render();

  try {
    const res = await postChat([...state.history, userMsg], turn.controller.signal);
    for await (const { event, data } of readEvents(res.body)) {
      if (state.turn !== turn) return;
      if (event === "text") {
        if (!turn.firstTextAt) turn.firstTextAt = performance.now();
        turn.partial += data.text;
        if (mightBeSkip(turn.partial) || isSkip(turn.partial)) continue; // aún no se sabe si es [skip]
        bubble.textContent = turn.partial;
        turn.speaker.push(turn.partial.slice(turn.shown));
        turn.shown = turn.partial.length;
        if (isInterview()) scrollToQuestion(userBubble);
        else scrollToEnd();
        render();
      } else if (event === "done") {
        turn.done = true;
        if (isSkip(turn.partial)) turn.skip = true; // nada que contestar: no se guarda
        else state.history.push(userMsg, { role: "assistant", content: data.content });
      } else if (event === "refusal") {
        turn.done = true;
        turn.refused = true; // no se guarda en el historial
        turn.partial = data.message;
        bubble.textContent = data.message;
        turn.speaker.push(data.message);
      } else if (event === "error") {
        throw new Error(data.message);
      }
    }
    if (state.turn !== turn) return;
    if (!turn.done) throw new Error("La conexión se cortó antes de terminar la respuesta.");
    bubble.classList.remove("pending");
    if (turn.skip) {
      // El entrevistador no había preguntado nada: no se muestra.
      state.turn = null;
      turn.speaker.cancel();
      bubble.remove();
      userBubble.classList.add("skipped");
      return render();
    }
    if (turn.firstTextAt) {
      addMeta(bubble, `primera palabra en ${((turn.firstTextAt - turn.startedAt) / 1000).toFixed(1)} s`);
    }
    turn.speaker.end(); // lee lo que quede y, al acabar, cierra el turno
  } catch (err) {
    if (err.name === "AbortError" || state.turn !== turn) return;
    state.turn = null;
    turn.speaker.cancel();
    bubble.classList.remove("pending");
    if (!turn.shown) bubble.remove();
    addMessage("error", err.message || "Algo ha fallado.");
    setNotice("Algo ha fallado. Vuelve a intentarlo.");
  }
}

async function postChat(messages, signal) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-App-Password": state.password },
      body: JSON.stringify({
        messages,
        mode: settings.mode,
        profile: isInterview() ? settings.profile : undefined,
      }),
      signal,
    });
    if (res.status === 401 && attempt === 0) {
      const pwd = prompt("Esta app tiene contraseña. Escríbela:");
      if (!pwd) throw new Error("Hace falta la contraseña de la app.");
      state.password = pwd;
      localStorage.setItem("appPassword", pwd);
      continue;
    }
    if (!res.ok) {
      const info = await res.json().catch(() => ({}));
      throw new Error(info.error || `Error del servidor (${res.status}).`);
    }
    return res;
  }
  throw new Error("Contraseña incorrecta.");
}

function finishTurn(turn) {
  if (state.turn !== turn) return;
  state.turn = null;
  if (!turn.refused) rememberAnswer(turn.partial);
  state.echoUntil = performance.now() + 2500; // el micro puede tardar en entregar el eco
  render();
}

// Descarta del todo la respuesta en curso (para volver a pedirla).
function discardTurn(turn) {
  if (state.turn !== turn) return;
  state.turn = null;
  turn.controller.abort();
  turn.speaker.cancel();
  turn.bubble.remove();
}

// Corta la respuesta en curso (voz y red). Lo que Claude llegó a decir se
// guarda para que sepa dónde se cortó.
function interrupt() {
  const turn = state.turn;
  if (!turn) return;
  state.turn = null;
  turn.controller.abort();
  turn.speaker.cancel();
  turn.bubble.classList.remove("pending");
  if (!turn.done) {
    const said = turn.partial.trim();
    if (said && !isSkip(said) && !mightBeSkip(said)) {
      state.history.push(turn.userMsg, { role: "assistant", content: [{ type: "text", text: said }] });
      turn.bubble.classList.add("interrupted");
      rememberAnswer(said);
    } else {
      state.history.push(turn.userMsg); // la pregunta queda; se unirá con la siguiente
      turn.bubble.remove();
    }
  } else if (turn.partial && !turn.refused && !turn.skip) {
    rememberAnswer(turn.partial);
  }
  state.echoUntil = performance.now() + 2500;
  render();
}

function newConversation(notice) {
  interrupt();
  state.history = [];
  state.recentAnswers = [];
  els.live.textContent = "";
  renderEmpty();
  if (notice) setNotice(notice);
  else render();
}

// ---------------------------------------------------------------------------
// Controles
// ---------------------------------------------------------------------------

els.orb.addEventListener("click", () => {
  unlockSpeech();
  state.notice = "";
  if (state.turn) {
    interrupt();
    if (!mic.rec) startMic();
    return;
  }
  if (mic.rec) {
    stopMic({ send: true }); // envía ya lo que haya oído
    return;
  }
  startMic();
});

els.continuous.addEventListener("click", () => {
  unlockSpeech();
  state.notice = "";
  mic.continuous = !mic.continuous;
  if (mic.continuous) startMic();
  else stopMic();
  updateWakeLock();
  render();
});

els.form.addEventListener("submit", (event) => {
  event.preventDefault();
  const text = els.input.value.trim();
  if (!text) return;
  unlockSpeech();
  if (!mic.continuous) stopMic();
  els.input.value = "";
  ask(text);
});

els.newChat.addEventListener("click", () => newConversation());

// Ajustes
function syncProfileVisibility() {
  const mode = els.settingsForm.elements.mode.value;
  els.profileField.hidden = mode !== "interview";
}

els.settingsBtn.addEventListener("click", () => {
  els.settingsForm.elements.mode.value = settings.mode;
  els.profile.value = settings.profile;
  els.voiceOut.checked = settings.voice;
  syncProfileVisibility();
  els.settings.returnValue = "";
  els.settings.showModal();
});

els.settingsForm.addEventListener("change", (event) => {
  if (event.target.name === "mode") {
    // Al cambiar de modo, propone la opción de voz que mejor le va.
    els.voiceOut.checked = event.target.value === "assistant";
    syncProfileVisibility();
  }
});

els.settings.addEventListener("close", () => {
  if (els.settings.returnValue !== "save") return;
  const mode = els.settingsForm.elements.mode.value === "assistant" ? "assistant" : "interview";
  const profile = els.profile.value.trim();
  const changed = mode !== settings.mode || (mode === "interview" && profile !== settings.profile);
  const langChanged = mode !== settings.mode;
  settings.mode = mode;
  settings.profile = profile;
  settings.voice = els.voiceOut.checked;
  saveSettings();
  if (langChanged && mic.rec) {
    stopMic();
    if (mic.continuous) startMic(); // vuelve a abrir el micro en el idioma nuevo
  }
  if (changed) newConversation("Ajustes guardados. Conversación nueva.");
  else setNotice("Ajustes guardados.");
});

// Con la escucha continua, mantener la pantalla encendida.
async function updateWakeLock() {
  try {
    if (mic.continuous && document.visibilityState === "visible" && "wakeLock" in navigator) {
      state.wakeLock ??= await navigator.wakeLock.request("screen");
      state.wakeLock.addEventListener("release", () => (state.wakeLock = null));
    } else if (!mic.continuous && state.wakeLock) {
      await state.wakeLock.release();
      state.wakeLock = null;
    }
  } catch {}
}

document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") {
    updateWakeLock();
    if (mic.continuous && !mic.rec) startMic();
  } else {
    // En segundo plano el navegador corta el micrófono; se reabre al volver.
    clearTimeout(mic.restartTimer);
    if (mic.rec) stopMic();
    if (state.turn?.speaking) interrupt();
  }
});

// ---------------------------------------------------------------------------
// Inicio
// ---------------------------------------------------------------------------

renderEmpty();
render();
if (!SpeechRecognition) {
  setNotice("Tu navegador no reconoce voz: escribe abajo (o usa Chrome / Safari).");
}

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch(() => {});
}
