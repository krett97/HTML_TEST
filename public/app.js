// Charla: hablas, Claude contesta en voz alta.
//
// Flujo de un turno:
//   1. El navegador transcribe tu voz (Web Speech API, sin coste).
//   2. En cuanto hay transcripción final se envía al servidor.
//   3. La respuesta llega token a token; cada frase completa se lee en voz
//      alta en ese mismo momento, sin esperar a que termine la respuesta.
//   4. Tocar el círculo mientras Claude habla lo interrumpe y vuelve a escuchar.

const $ = (sel) => document.querySelector(sel);
const els = {
  body: document.body,
  log: $("#log"),
  empty: $("#empty"),
  live: $("#live"),
  orb: $("#orb"),
  status: $("#status"),
  form: $("#composer"),
  input: $("#text"),
  handsFree: $("#handsFree"),
  newChat: $("#newChat"),
};

const LANG = navigator.language || "es-ES";
const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const synth = "speechSynthesis" in window ? window.speechSynthesis : null;

const state = {
  phase: "idle", // idle | listening | thinking | speaking
  history: [], // conversación tal como se envía a la API
  turn: null, // turno en curso
  recognition: null,
  handsFree: localStorage.getItem("handsFree") === "1",
  password: localStorage.getItem("appPassword") || "",
  wakeLock: null,
};

// ---------------------------------------------------------------------------
// Interfaz
// ---------------------------------------------------------------------------

const STATUS = {
  idle: "Toca para hablar",
  listening: "Te escucho… toca para terminar",
  thinking: "Pensando… toca para interrumpir",
  speaking: "Hablando… toca para interrumpir",
};
const ORB_LABEL = {
  idle: "Hablar",
  listening: "Terminar de hablar",
  thinking: "Interrumpir",
  speaking: "Interrumpir",
};

function setPhase(phase, statusText) {
  state.phase = phase;
  els.body.dataset.phase = phase;
  els.status.textContent = statusText ?? STATUS[phase];
  els.orb.setAttribute("aria-label", ORB_LABEL[phase]);
}

function addMessage(role, text = "") {
  els.empty?.remove();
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

// ---------------------------------------------------------------------------
// Voz de salida: lee cada frase en cuanto está completa
// ---------------------------------------------------------------------------

let preferredVoice = null;
function pickVoice() {
  if (!synth) return;
  const voices = synth.getVoices();
  const base = LANG.split("-")[0].toLowerCase();
  const candidates = voices.filter((v) => v.lang.toLowerCase().replace("_", "-").startsWith(base));
  if (!candidates.length) return;
  const score = (v) =>
    (v.lang.toLowerCase().replace("_", "-") === LANG.toLowerCase() ? 4 : 0) +
    (/natural|neural|premium|enhanced|google/i.test(v.name) ? 2 : 0) +
    (v.localService ? 1 : 0);
  preferredVoice = candidates.sort((a, b) => score(b) - score(a))[0];
}
if (synth) {
  pickVoice();
  synth.addEventListener?.("voiceschanged", pickVoice);
}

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
  constructor({ onStart, onFinish }) {
    this.buffer = "";
    this.pending = 0;
    this.ended = false;
    this.cancelled = false;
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

  cancel() {
    this.cancelled = true;
    this.utterances.clear();
    synth?.cancel();
  }

  #say(text) {
    const clean = cleanForSpeech(text);
    if (!clean || !synth || this.cancelled) return;
    const u = new SpeechSynthesisUtterance(clean);
    u.lang = preferredVoice?.lang || LANG;
    if (preferredVoice) u.voice = preferredVoice;
    u.rate = 1.05;
    this.pending++;
    this.utterances.add(u);
    u.onstart = () => {
      if (!this.started && !this.cancelled) {
        this.started = true;
        this.onStart?.();
      }
    };
    u.onend = u.onerror = () => {
      this.utterances.delete(u);
      this.pending--;
      this.#maybeFinish();
    };
    synth.speak(u);
  }

  #maybeFinish() {
    if (this.ended && this.pending <= 0 && !this.cancelled) {
      this.cancelled = true; // solo una vez
      this.onFinish?.();
    }
  }
}

// ---------------------------------------------------------------------------
// Voz de entrada: reconocimiento del navegador
// ---------------------------------------------------------------------------

function startListening() {
  if (!SpeechRecognition) {
    setPhase("idle", "Este navegador no reconoce voz. Usa Chrome en Android o Safari en iPhone, o escribe abajo.");
    els.input.focus();
    return;
  }
  stopListening();
  const rec = new SpeechRecognition();
  rec.lang = LANG;
  rec.interimResults = true;
  rec.continuous = false; // termina sola cuando dejas de hablar
  rec.maxAlternatives = 1;
  state.recognition = rec;

  let finalText = "";
  let interimText = "";
  let sent = false;
  const send = (text) => {
    if (sent || !text.trim()) return;
    sent = true;
    els.live.textContent = "";
    ask(text.trim());
  };

  rec.onresult = (event) => {
    interimText = "";
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const r = event.results[i];
      if (r.isFinal) finalText += r[0].transcript;
      else interimText += r[0].transcript;
    }
    els.live.textContent = finalText + interimText;
    // En cuanto hay frase final, se envía sin esperar a que se cierre el micro.
    if (finalText.trim()) {
      send(finalText);
      try { rec.stop(); } catch {}
    }
  };
  rec.onerror = (event) => {
    if (event.error === "not-allowed" || event.error === "service-not-allowed") {
      setPhase("idle", "Permite el acceso al micrófono para poder hablar.");
    } else if (event.error === "no-speech") {
      setPhase("idle", "No te he oído. Toca para volver a intentarlo.");
    } else if (event.error !== "aborted") {
      setPhase("idle", `Error del micrófono (${event.error}).`);
    }
  };
  rec.onend = () => {
    if (state.recognition === rec) state.recognition = null;
    if (cancelledRecognitions.has(rec)) return; // cancelada: no se envía nada
    // Algunos navegadores no marcan el resultado como final: usa lo que haya.
    if (!sent && interimText.trim()) send(interimText);
    if (!sent && state.phase === "listening") setPhase("idle");
    if (!sent) els.live.textContent = "";
  };

  try {
    rec.start();
    setPhase("listening");
  } catch {
    setPhase("idle", "No se pudo abrir el micrófono.");
  }
}

// abort = true descarta lo dicho; abort = false termina y envía lo dicho.
const cancelledRecognitions = new WeakSet();
function stopListening(abort = true) {
  const rec = state.recognition;
  if (!rec) return;
  state.recognition = null;
  if (abort) {
    cancelledRecognitions.add(rec);
    els.live.textContent = "";
    if (state.phase === "listening") setPhase("idle");
  }
  try { abort ? rec.abort() : rec.stop(); } catch {}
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

async function ask(text) {
  interrupt();
  const userMsg = { role: "user", content: text };
  addMessage("user", text);
  const bubble = addMessage("assistant");
  bubble.classList.add("pending");
  setPhase("thinking");

  const turn = {
    userMsg,
    bubble,
    partial: "",
    done: false,
    controller: new AbortController(),
    startedAt: performance.now(),
    firstTextAt: 0,
  };
  turn.speaker = new Speaker({
    onStart: () => state.turn === turn && setPhase("speaking"),
    onFinish: () => state.turn === turn && finishTurn(turn),
  });
  state.turn = turn;

  try {
    const res = await postChat([...state.history, userMsg], turn.controller.signal);
    for await (const { event, data } of readEvents(res.body)) {
      if (state.turn !== turn) return;
      if (event === "text") {
        if (!turn.firstTextAt) turn.firstTextAt = performance.now();
        turn.partial += data.text;
        bubble.textContent = turn.partial;
        turn.speaker.push(data.text);
        scrollToEnd();
      } else if (event === "done") {
        turn.done = true;
        state.history.push(userMsg, { role: "assistant", content: data.content });
      } else if (event === "refusal") {
        turn.done = true; // no se guarda en el historial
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
    if (turn.firstTextAt) {
      addMeta(bubble, `primera palabra en ${((turn.firstTextAt - turn.startedAt) / 1000).toFixed(1)} s`);
    }
    turn.speaker.end(); // lee lo que quede y, al acabar, cierra el turno
  } catch (err) {
    if (err.name === "AbortError" || state.turn !== turn) return;
    state.turn = null;
    turn.speaker.cancel();
    bubble.classList.remove("pending");
    if (!turn.partial) bubble.remove();
    addMessage("error", err.message || "Algo ha fallado.").classList.add("error");
    setPhase("idle", "Toca para volver a intentarlo");
  }
}

async function postChat(messages, signal) {
  for (let attempt = 0; attempt < 2; attempt++) {
    const res = await fetch("/api/chat", {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-App-Password": state.password },
      body: JSON.stringify({ messages }),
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
  setPhase("idle");
  if (state.handsFree) setTimeout(() => state.phase === "idle" && !state.turn && startListening(), 300);
}

// Corta la respuesta en curso (voz y red). Lo que Claude llegó a decir se
// guarda para que sepa dónde le interrumpiste.
function interrupt() {
  const turn = state.turn;
  if (!turn) return;
  state.turn = null;
  turn.controller.abort();
  turn.speaker.cancel();
  turn.bubble.classList.remove("pending");
  if (!turn.done) {
    const said = turn.partial.trim();
    if (said) {
      state.history.push(turn.userMsg, { role: "assistant", content: [{ type: "text", text: said }] });
      turn.bubble.classList.add("interrupted");
    } else {
      turn.bubble.remove();
    }
  }
  setPhase("idle");
}

// ---------------------------------------------------------------------------
// Controles
// ---------------------------------------------------------------------------

els.orb.addEventListener("click", () => {
  unlockSpeech();
  if (state.phase === "listening") {
    stopListening(false); // termina y envía lo dicho
    return;
  }
  interrupt();
  startListening();
});

els.form.addEventListener("submit", (event) => {
  event.preventDefault();
  const text = els.input.value.trim();
  if (!text) return;
  unlockSpeech();
  stopListening();
  els.input.value = "";
  ask(text);
});

els.handsFree.checked = state.handsFree;
els.handsFree.addEventListener("change", () => {
  state.handsFree = els.handsFree.checked;
  localStorage.setItem("handsFree", state.handsFree ? "1" : "0");
  updateWakeLock();
});

els.newChat.addEventListener("click", () => {
  interrupt();
  stopListening();
  state.history = [];
  els.log.replaceChildren();
  els.live.textContent = "";
  setPhase("idle", "Nueva conversación. Toca para hablar");
});

// En modo manos libres, mantener la pantalla encendida.
async function updateWakeLock() {
  try {
    if (state.handsFree && document.visibilityState === "visible" && "wakeLock" in navigator) {
      state.wakeLock ??= await navigator.wakeLock.request("screen");
      state.wakeLock.addEventListener("release", () => (state.wakeLock = null));
    } else if (!state.handsFree && state.wakeLock) {
      await state.wakeLock.release();
      state.wakeLock = null;
    }
  } catch {}
}
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") updateWakeLock();
  else {
    // Si la app pasa a segundo plano, deja de escuchar y de hablar.
    stopListening();
    interrupt();
  }
});
updateWakeLock();

if (!SpeechRecognition) {
  setPhase("idle", "Tu navegador no reconoce voz: escribe abajo (o usa Chrome / Safari).");
}

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").catch(() => {});
}
