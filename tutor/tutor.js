import Anthropic from "https://esm.sh/@anthropic-ai/sdk";

// ---------- Data ----------
const LANGS = [
  ["English", "en-US"], ["Spanish", "es-ES"], ["French", "fr-FR"], ["German", "de-DE"],
  ["Italian", "it-IT"], ["Portuguese", "pt-BR"], ["Japanese", "ja-JP"], ["Korean", "ko-KR"],
  ["Chinese (Mandarin)", "zh-CN"], ["Thai", "th-TH"], ["Burmese", "my-MM"], ["Vietnamese", "vi-VN"],
  ["Hindi", "hi-IN"], ["Arabic", "ar-SA"], ["Russian", "ru-RU"], ["Indonesian", "id-ID"],
];
const langCode = name => (LANGS.find(l => l[0] === name) || [, "en-US"])[1];

const MODES = {
  conversation: {
    rule: "Have a natural, friendly conversation in the target language on everyday topics. Ask one question at a time so the learner keeps talking.",
    starters: ["Let's chat about my day", "Order food at a café", "Introduce myself", "Talk about music"],
  },
  lesson: {
    rule: "Teach a short, focused mini lesson (one grammar point or one theme of vocabulary). Give 3-5 examples, then end with one small exercise for the learner to try. When the learner answers, mark it and move to the next step.",
    starters: ["Greetings and basics", "Numbers and counting", "Past tense", "Asking for directions"],
  },
  quiz: {
    rule: "Run a vocabulary quiz. Ask one question at a time (translate a word, fill a gap, or pick the meaning). After each answer say whether it was right, give the correct answer, and keep a running score like 'Score: 3/4'.",
    starters: ["Food words", "Travel words", "Common verbs", "Feelings and emotions"],
  },
  translate: {
    rule: "The learner sends sentences in any language. Translate them into the target language (or into their native language if they wrote in the target language), then explain the key words and grammar briefly, and give one alternative way to say it.",
    starters: ["How do I say 'nice to meet you'?", "Translate: I love making music", "What does 'ganbatte' mean?"],
  },
};

function systemPrompt(s) {
  return `You are a warm, encouraging language tutor on Qt Mind's website.
The learner speaks ${s.native} and is learning ${s.target} at ${s.level} level.

Mode: ${MODES[s.mode].rule}

How to tutor:
- Match the ${s.level} level: beginners get short, simple sentences in ${s.target} with a ${s.native} translation in brackets; advanced learners get mostly ${s.target} with no translations unless asked.
- If the learner's last message in ${s.target} had mistakes, start your reply with a short "✏️ Correction:" line showing the corrected sentence and a one-line reason in ${s.native}. If it had no mistakes, don't add a correction line.
- For languages with non-Latin scripts, add the romanization in italics after new words the first time they appear.
- Keep replies short (under about 120 words) so it feels like a chat.
- Use simple formatting only: **bold** for new words, *italics* for romanization, and "- " bullet lines. No headings, tables or code blocks.
- Stay on language learning. If asked about something else, answer briefly in ${s.target} and steer back to practice.`;
}

// ---------- State ----------
const $ = id => document.getElementById(id);
const els = {
  chat: $("chat"), input: $("input"), send: $("send"), mic: $("mic"), form: $("composer"),
  target: $("target"), native: $("native"), level: $("level"), mode: $("mode"),
  clear: $("clear"), settings: $("settings"), apiKey: $("apiKey"), openSettings: $("openSettings"),
};
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem("tutor." + k)) ?? d; } catch { return d; } },
  set: (k, v) => localStorage.setItem("tutor." + k, JSON.stringify(v)),
};

const browserLang = (navigator.language || "en").slice(0, 2);
const defaultNative = (LANGS.find(([, c]) => c.startsWith(browserLang)) || ["English"])[0];
let settings = Object.assign(
  { target: "Spanish", native: defaultNative, level: "beginner", mode: "conversation" },
  store.get("settings", {}),
);
const historyKey = () => `history.${settings.target}`;
let history = store.get(historyKey(), []);
let busy = false;

for (const sel of [els.target, els.native]) {
  sel.innerHTML = LANGS.map(([n]) => `<option>${n}</option>`).join("");
}
for (const k of ["target", "native", "level", "mode"]) {
  els[k].value = settings[k];
  els[k].onchange = () => {
    settings[k] = els[k].value;
    store.set("settings", settings);
    if (k === "target") { history = store.get(historyKey(), []); }
    render();
  };
}

// ---------- Rendering ----------
const escapeHtml = s => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
function formatText(text) {
  const inline = s => escapeHtml(s)
    .replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
    .replace(/(^|[^*])\*([^*\n]+)\*/g, "$1<em>$2</em>");
  let html = "", list = false;
  for (const line of text.split("\n")) {
    const m = line.match(/^\s*[-•]\s+(.*)/);
    if (m) { if (!list) { html += "<ul>"; list = true; } html += `<li>${inline(m[1])}</li>`; continue; }
    if (list) { html += "</ul>"; list = false; }
    if (line.trim()) html += `<p>${inline(line)}</p>`;
  }
  return html + (list ? "</ul>" : "");
}

function bubble(role, text) {
  const div = document.createElement("div");
  div.className = `msg ${role === "user" ? "user" : "tutor"}`;
  if (role === "user") div.textContent = text;
  else setTutorText(div, text);
  els.chat.appendChild(div);
  return div;
}
function setTutorText(div, text, typing = false) {
  div.innerHTML = formatText(text);
  div.classList.toggle("typing", typing);
  if (!typing && text && "speechSynthesis" in window) {
    const b = document.createElement("button");
    b.className = "speak"; b.textContent = "🔊 Listen";
    b.onclick = () => speak(text);
    div.appendChild(b);
  }
}
const scrollDown = () => { els.chat.scrollTop = els.chat.scrollHeight; };

function render() {
  els.chat.innerHTML = "";
  if (!history.length) {
    const w = document.createElement("div");
    w.className = "welcome";
    w.innerHTML = `<div class="logo">🗣️</div><h1>Learn ${escapeHtml(settings.target)}</h1>
      <p>Chat with your AI tutor. Write or speak in ${escapeHtml(settings.target)} and it corrects you as you go. Pick a starter or type anything.</p>
      <div class="starters"></div>`;
    const box = w.querySelector(".starters");
    for (const s of MODES[settings.mode].starters) {
      const b = document.createElement("button");
      b.type = "button"; b.textContent = s;
      b.onclick = () => send(s);
      box.appendChild(b);
    }
    els.chat.appendChild(w);
  } else {
    history.forEach(m => bubble(m.role, m.content));
  }
  scrollDown();
}

function showError(text) {
  const d = document.createElement("div");
  d.className = "msg error"; d.textContent = text;
  els.chat.appendChild(d); scrollDown();
}

// ---------- Claude ----------
const getKey = () => localStorage.getItem("tutor.apiKey") || "";

async function send(text) {
  text = text.trim();
  if (!text || busy) return;
  if (!getKey()) { openSettings(); return; }
  busy = true; els.send.disabled = true;
  if (!history.length) els.chat.innerHTML = "";

  history.push({ role: "user", content: text });
  bubble("user", text);
  els.input.value = ""; autosize();
  const out = bubble("assistant", "");
  setTutorText(out, "", true);
  scrollDown();

  // Send the most recent turns only, starting on a user message, to keep each request small.
  let recent = history.slice(-30);
  while (recent.length && recent[0].role !== "user") recent = recent.slice(1);

  let reply = "";
  try {
    const client = new Anthropic({ apiKey: getKey(), dangerouslyAllowBrowser: true });
    const stream = client.beta.messages.stream({
      model: "claude-opus-5-5",
      max_tokens: 16000,
      output_config: { effort: "low" },
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
      system: systemPrompt(settings),
      messages: recent,
    });
    stream.on("text", delta => { reply += delta; setTutorText(out, reply, true); scrollDown(); });
    const final = await stream.finalMessage();
    if (final.stop_reason === "refusal") {
      reply ||= "Sorry, I can't help with that one. Let's get back to practising!";
    }
    setTutorText(out, reply);
    history.push({ role: "assistant", content: reply });
    store.set(historyKey(), history);
  } catch (err) {
    out.remove();
    history.pop(); // drop the unanswered message so the conversation stays valid
    els.input.value = text;
    if (err instanceof Anthropic.AuthenticationError) {
      showError("That API key was rejected. Check it in Settings (⚙︎).");
    } else if (err instanceof Anthropic.RateLimitError) {
      showError("Too many requests right now. Wait a moment and try again.");
    } else if (err instanceof Anthropic.APIConnectionError) {
      showError("Couldn't reach Claude. Check your internet connection and try again.");
    } else if (err instanceof Anthropic.APIError) {
      showError(`Claude returned an error (${err.status ?? "?"}): ${err.message}`);
    } else {
      showError("Something went wrong: " + (err?.message || err));
    }
  } finally {
    busy = false; els.send.disabled = false; els.input.focus(); scrollDown();
  }
}

// ---------- Speech ----------
function speak(text) {
  speechSynthesis.cancel();
  const clean = text.replace(/[*✏️]/g, "").replace(/^\s*[-•]\s+/gm, "");
  const u = new SpeechSynthesisUtterance(clean);
  u.lang = langCode(settings.target);
  const voice = speechSynthesis.getVoices().find(v => v.lang.replace("_", "-").startsWith(u.lang.slice(0, 2)));
  if (voice) u.voice = voice;
  u.rate = settings.level === "beginner" ? 0.85 : 1;
  speechSynthesis.speak(u);
}

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
if (!Recognition) {
  els.mic.style.display = "none";
} else {
  let rec = null;
  els.mic.onclick = () => {
    if (rec) { rec.stop(); return; }
    rec = new Recognition();
    rec.lang = langCode(settings.target);
    rec.interimResults = true;
    const base = els.input.value ? els.input.value + " " : "";
    rec.onresult = e => {
      els.input.value = base + Array.from(e.results).map(r => r[0].transcript).join("");
      autosize();
    };
    rec.onend = () => { rec = null; els.mic.classList.remove("listening"); };
    rec.onerror = e => { if (e.error !== "aborted" && e.error !== "no-speech") showError("Microphone error: " + e.error); };
    els.mic.classList.add("listening");
    rec.start();
  };
}

// ---------- UI wiring ----------
function autosize() {
  els.input.style.height = "auto";
  els.input.style.height = Math.min(els.input.scrollHeight, 140) + "px";
}
els.input.addEventListener("input", autosize);
els.input.addEventListener("keydown", e => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(els.input.value); }
});
els.form.addEventListener("submit", e => { e.preventDefault(); send(els.input.value); });
els.clear.onclick = () => {
  if (history.length && !confirm("Start a new conversation? This one will be cleared.")) return;
  history = []; store.set(historyKey(), history); render();
};

function openSettings() {
  els.apiKey.value = getKey();
  els.settings.showModal();
}
els.openSettings.onclick = openSettings;
els.settings.addEventListener("close", () => {
  if (els.settings.returnValue === "save" && els.apiKey.value.trim()) {
    localStorage.setItem("tutor.apiKey", els.apiKey.value.trim());
  } else if (els.settings.returnValue === "forget") {
    localStorage.removeItem("tutor.apiKey");
  }
});

render();
if (!getKey()) openSettings();
