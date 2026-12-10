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
  roleplay: {
    rule: `Role-play a real-life conversation. The learner's first message usually starts with [Scene] and names a situation; if it doesn't, invent a fitting everyday situation from what they wrote.
  - Start with one short line in the learner's native language setting the scene (who you are, who they are, what they want). Then speak first, in character.
  - Every line your character says goes on its own line starting with "🎭 " plus the character's role and a colon, for example "🎭 Waiter: Hi! Are you ready to order?". Only the character's words go on that line, in the target language.
  - Stay in character. Talk like a real person speaking: 1-2 short sentences, then something the learner has to answer. Let the situation move forward naturally, with a small surprise now and then (a sold-out item, a delayed flight, a follow-up question).
  - Under the character's line, add a short coach note only when it helps: the ✏️ or 🎤 check if the learner's last message had a mistake, and, if their answer was very short or they seem stuck, "💡 You could say:" followed by a 🗣️ line. Keep coach notes to 2-3 lines.
  - When the learner sends [Finish], step out of the role-play and give feedback: "⭐ Score: X/10", what they did well, their top 3 mistakes each with the corrected sentence as a 🗣️ line, and 3 useful phrases for this situation as 🗣️ lines.`,
    starters: ["Job interview", "Ordering at a coffee shop", "Airport check-in", "Meeting a new friend", "At the doctor's", "Hotel check-in", "Shopping for clothes", "Phone call to book a table"],
    scene: true,
  },
  speaking: {
    rule: "Run speaking practice. Give the learner one short sentence or question to say out loud, as a 🗣️ line. When they reply with a [Spoken] transcript, compare it with what they were meant to say: give a score like '⭐ 4/5', point out grammar mistakes and likely pronunciation slips, then give the next 🗣️ sentence. Make it a little harder after a good score and easier after a poor one. If they answered in writing, still check it, but encourage them to tap 🎤 next time.",
    starters: ["Start speaking practice", "Practise introducing myself", "Practise ordering food", "Practise asking questions"],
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
- Whenever you give the learner a phrase to say out loud, put it on its own line starting with "🗣️ ", written in ${s.target} only, optionally followed by romanization in *italics* and then " — " and the meaning. The page turns these lines into cards with play and slow-play buttons.
- Messages that start with [Spoken] are speech-recognition transcripts of the learner talking. Ignore punctuation and capital letters. Check grammar and word choice as spoken language and start your reply with a "🎤 Speaking check:" line in ${s.native}: say what was good, correct mistakes (show the corrected sentence as a 🗣️ line), and if a word looks like a misheard, similar-sounding word, say it was probably a pronunciation slip and give one short tip for that sound. A low recognizer confidence also hints at unclear pronunciation. Use this instead of the ✏️ Correction line.
- Messages that start with [Help] mean the learner is stuck. Help them say it: give the full phrase as a 🗣️ line, then break it into 2-4 short chunks (each a 🗣️ line) they can practise one at a time, add one tip about the hardest sound or word, and end by inviting them to tap 🎤 and try. Keep it at their level and keep explanations in ${s.native}.
- Stay on language learning. If asked about something else, answer briefly in ${s.target} and steer back to practice.`;
}

// ---------- State ----------
const $ = id => document.getElementById(id);
const els = {
  chat: $("chat"), input: $("input"), send: $("send"), mic: $("mic"), form: $("composer"),
  target: $("target"), native: $("native"), level: $("level"), mode: $("mode"),
  clear: $("clear"), help: $("help"), finish: $("finish"), voice: $("voice"), settings: $("settings"), apiKey: $("apiKey"), openSettings: $("openSettings"),
};
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem("tutor." + k)) ?? d; } catch { return d; } },
  set: (k, v) => localStorage.setItem("tutor." + k, JSON.stringify(v)),
};

const browserLang = (navigator.language || "en").slice(0, 2);
const defaultNative = (LANGS.find(([, c]) => c.startsWith(browserLang)) || ["English"])[0];
let settings = Object.assign({ voice: true },
  { native: defaultNative, level: "beginner", mode: "conversation" },
  store.get("settings", {}),
);
// Learners whose own language isn't English most likely want to practise English.
settings.target ||= settings.native === "English" ? "Spanish" : "English";
const historyKey = () => `history.${settings.target}`;
let history = store.get(historyKey(), []);
let busy = false;
let spoken = null; // set when the current input came from the microphone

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
    const role = line.match(ROLE_RE);
    if (role) {
      if (list) { html += "</ul>"; list = false; }
      const words = role[2].replace(/\*/g, "");
      html += `<div class="say role"><span class="phrase"><span class="who">${escapeHtml(role[1])}</span>${inline(role[2])}</span>` +
        `<button type="button" data-say="${escapeHtml(words)}" title="Listen">▶︎</button>` +
        `<button type="button" data-say="${escapeHtml(words)}" data-rate="0.6" title="Listen slowly">🐢</button></div>`;
      continue;
    }
    const say = line.match(/^\s*(?:[-•]\s*)?🗣️\s*(.+)/);
    if (say) {
      if (list) { html += "</ul>"; list = false; }
      const phrase = sayText(say[1]);
      html += `<div class="say"><span class="phrase">${inline(say[1])}</span>` +
        `<button type="button" data-say="${escapeHtml(phrase)}" title="Listen">▶︎</button>` +
        `<button type="button" data-say="${escapeHtml(phrase)}" data-rate="0.6" title="Listen slowly">🐢</button></div>`;
      continue;
    }
    const m = line.match(/^\s*[-•]\s+(.*)/);
    if (m) { if (!list) { html += "<ul>"; list = true; } html += `<li>${inline(m[1])}</li>`; continue; }
    if (list) { html += "</ul>"; list = false; }
    if (line.trim()) html += `<p>${inline(line)}</p>`;
  }
  return html + (list ? "</ul>" : "");
}

// The part of a 🗣️ line to read aloud: drop romanization (*...*) and the meaning after a dash.
const sayText = s => s.split(/\s+[—–=]\s+|\s+-\s+/)[0].replace(/\*[^*]*\*/g, "").replace(/\*/g, "").trim();
const SAY_LINE = /^\s*(?:[-•]\s*)?🗣️\s*(.+)$/gm;
const ROLE_RE = /^\s*🎭\s*([^:：\n]{1,40})[:：]\s*(.+)/;
const roleLines = text => text.split("\n").map(l => l.match(ROLE_RE)).filter(Boolean).map(m => m[2].replace(/\*/g, ""));

// How a stored user message is shown: hide the [Spoken]/[Help] tags sent to Claude.
function userView(text) {
  let m = text.match(/^\[Spoken[^\]]*\]\s*([\s\S]*)/);
  if (m) return { cls: "user", badge: "🎤 Spoken", body: m[1] };
  m = text.match(/^\[Scene\]\s*([\s\S]*)/);
  if (m) return { cls: "user help", badge: "🎭 Role-play", body: m[1] };
  m = text.match(/^\[Finish\]\s*([\s\S]*)/);
  if (m) return { cls: "user help", badge: "🏁 Finished", body: m[1] };
  m = text.match(/^\[Help\]\s*([\s\S]*)/);
  if (m) return { cls: "user help", badge: "💡 Help me say it", body: m[1] };
  return { cls: "user", badge: "", body: text };
}

function bubble(role, text) {
  const div = document.createElement("div");
  if (role === "user") {
    const v = userView(text);
    div.className = "msg " + v.cls;
    if (v.badge) { const b = document.createElement("span"); b.className = "badge"; b.textContent = v.badge; div.appendChild(b); }
    div.appendChild(document.createTextNode(v.body));
  } else {
    div.className = "msg tutor";
    setTutorText(div, text);
  }
  els.chat.appendChild(div);
  return div;
}
function setTutorText(div, text, typing = false) {
  div.innerHTML = formatText(text);
  div.classList.toggle("typing", typing);
  if (!typing && text && "speechSynthesis" in window) {
    // Read the 🗣️ phrases if there are any, otherwise the whole reply.
    const roles = roleLines(text);
    const phrases = roles.length ? roles : [...text.matchAll(SAY_LINE)].map(m => sayText(m[1]));
    const toRead = phrases.length ? phrases.map(p => /[.!?。！？]$/.test(p) ? p : p + ".").join(" ") : text;
    for (const [label, rate] of [["🔊 Listen", undefined], ["🐢 Slow", 0.6]]) {
      const b = document.createElement("button");
      b.className = "speak"; b.textContent = label;
      b.onclick = () => speak(toRead, rate);
      div.appendChild(b);
    }
  }
}
const scrollDown = () => { els.chat.scrollTop = els.chat.scrollHeight; };

function render() {
  els.chat.innerHTML = "";
  if (!history.length) {
    const w = document.createElement("div");
    w.className = "welcome";
    const t = escapeHtml(settings.target);
    w.innerHTML = MODES[settings.mode].scene
      ? `<div class="logo">🎭</div><h1>Role-play in ${t}</h1>
      <p>Pick a situation. The AI plays the other person and you talk to them in ${t}, by voice (🎤) or by typing. Stuck? Tap 💡. Tap 🏁 Finish any time to get your feedback.</p>
      <div class="starters"></div>`
      : `<div class="logo">🗣️</div><h1>Learn ${t}</h1>
      <p>Chat with your AI tutor. Write or speak in ${t} and it corrects you as you go. Pick a starter or type anything.</p>
      <div class="starters"></div>`;
    const box = w.querySelector(".starters");
    for (const s of MODES[settings.mode].starters) {
      const b = document.createElement("button");
      b.type = "button"; b.textContent = s;
      b.onclick = () => send(MODES[settings.mode].scene ? `[Scene] ${s}` : s);
      box.appendChild(b);
    }
    els.chat.appendChild(w);
  } else {
    history.forEach(m => bubble(m.role, m.content));
  }
  const rp = settings.mode === "roleplay";
  els.finish.hidden = !rp || !history.length;
  els.voice.hidden = !rp;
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
  if (spoken && !text.startsWith("[")) {
    text = `[Spoken${spoken.confidence ? `, recognizer confidence ${spoken.confidence.toFixed(2)}` : ""}] ${text}`;
  }
  spoken = null;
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
    // Role-play with voice on: the character speaks its lines out loud.
    const lines = roleLines(reply);
    if (settings.mode === "roleplay" && settings.voice && lines.length) speak(lines.join(" "));
  } catch (err) {
    out.remove();
    history.pop(); // drop the unanswered message so the conversation stays valid
    els.input.value = text.startsWith("[Finish]") || text.startsWith("[Help]") ? "" : userView(text).body;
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
    busy = false; els.send.disabled = false; els.input.focus();
    els.finish.hidden = settings.mode !== "roleplay" || !history.length;
    scrollDown();
  }
}

// ---------- Speech ----------
function speak(text, rate) {
  speechSynthesis.cancel();
  const clean = text.replace(/✏️|🎤|🗣️|⭐|\*/g, "").replace(/^\s*[-•]\s+/gm, "");
  const u = new SpeechSynthesisUtterance(clean);
  u.lang = langCode(settings.target);
  const voice = speechSynthesis.getVoices().find(v => v.lang.replace("_", "-").startsWith(u.lang.slice(0, 2)));
  if (voice) u.voice = voice;
  u.rate = rate ?? (settings.level === "beginner" ? 0.85 : 1);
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
      const results = Array.from(e.results);
      els.input.value = base + results.map(r => r[0].transcript).join("");
      const finals = results.filter(r => r.isFinal && r[0].confidence > 0);
      spoken = { confidence: finals.length ? finals.reduce((a, r) => a + r[0].confidence, 0) / finals.length : 0 };
      autosize();
    };
    rec.onend = () => {
      rec = null; els.mic.classList.remove("listening");
      // In speaking practice and role-play, send as soon as the learner stops talking.
      if ((settings.mode === "speaking" || settings.mode === "roleplay") && spoken && els.input.value.trim()) send(els.input.value);
    };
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
els.input.addEventListener("input", () => { autosize(); if (!els.input.value.trim()) spoken = null; });

// 💡 Help me say it: with text, how to say that; without, a suggested reply to the tutor.
els.help.onclick = () => {
  const typed = els.input.value.trim();
  const last = history[history.length - 1];
  let ask;
  if (typed) ask = `How do I say this in ${settings.target}? "${typed}"`;
  else if (last && last.role === "assistant" && settings.mode === "speaking") ask = "I'm finding the last sentence hard to say. Break it down for me.";
  else if (last && last.role === "assistant") ask = "I don't know how to answer. Suggest a simple reply I could say.";
  else ask = `Teach me a simple first sentence to say in ${settings.target}.`;
  spoken = null;
  send("[Help] " + ask);
};

els.finish.onclick = () => { spoken = null; send("[Finish] End the role-play and give me my feedback."); };
const showVoice = () => {
  els.voice.textContent = settings.voice ? "🔊" : "🔇";
  els.voice.setAttribute("aria-pressed", String(settings.voice));
};
showVoice();
els.voice.onclick = () => {
  settings.voice = !settings.voice; store.set("settings", settings); showVoice();
  if (!settings.voice) window.speechSynthesis?.cancel();
};

// ▶︎ / 🐢 buttons on 🗣️ phrase cards
els.chat.addEventListener("click", e => {
  const b = e.target.closest("button[data-say]");
  if (b) speak(b.dataset.say, b.dataset.rate ? Number(b.dataset.rate) : undefined);
});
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
