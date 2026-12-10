import { SCENES, DRILLS, TOPICS } from "./content.js";

// ---------- Setup ----------
const $ = id => document.getElementById(id);
const els = {
  chat: $("chat"), input: $("input"), form: $("composer"), mic: $("mic"), send: $("send"),
  help: $("help"), voice: $("voice"), mode: $("mode"), level: $("level"), native: $("native"), home: $("home"),
};
const store = {
  get: (k, d) => { try { return JSON.parse(localStorage.getItem("free-tutor." + k)) ?? d; } catch { return d; } },
  set: (k, v) => localStorage.setItem("free-tutor." + k, JSON.stringify(v)),
};

// Languages for the 🌐 translate button (Google Translate codes).
const NATIVE = [["Burmese", "my"], ["Thai", "th"], ["Chinese", "zh-CN"], ["Japanese", "ja"], ["Korean", "ko"],
  ["Vietnamese", "vi"], ["Hindi", "hi"], ["Indonesian", "id"], ["Spanish", "es"], ["French", "fr"],
  ["German", "de"], ["Portuguese", "pt"], ["Arabic", "ar"], ["Russian", "ru"]];
els.native.innerHTML = NATIVE.map(([n, c]) => `<option value="${c}">${n}</option>`).join("");

const browser = (navigator.language || "").slice(0, 2);
const settings = Object.assign(
  { mode: "roleplay", level: "beginner", voice: true, native: (NATIVE.find(([, c]) => c.startsWith(browser)) || NATIVE[0])[1] },
  store.get("settings", {}),
);
const best = store.get("best", {}); // best star score per exercise
for (const k of ["mode", "level", "native"]) {
  els[k].value = settings[k];
  els[k].onchange = () => { settings[k] = els[k].value; store.set("settings", settings); if (k === "mode") showHome(); };
}

let session = null; // the exercise in progress

// ---------- Small helpers ----------
const esc = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const scrollDown = () => requestAnimationFrame(() => { els.chat.scrollTop = els.chat.scrollHeight; });
function add(cls, html) {
  const d = document.createElement("div");
  d.className = cls; d.innerHTML = html;
  els.chat.appendChild(d); scrollDown();
  return d;
}
const starText = n => "⭐".repeat(n) + "☆".repeat(3 - n);
const sayRow = (text, cls = "") =>
  `<div class="say ${cls}"><span class="phrase">${esc(text)}</span>` +
  `<button type="button" data-say="${esc(text)}" title="Listen">▶︎</button>` +
  `<button type="button" data-say="${esc(text)}" data-rate="0.6" title="Listen slowly">🐢</button>` +
  `<button type="button" data-tr="${esc(text)}" title="Translate">🌐</button></div>`;

// ---------- Speech out ----------
function speak(text, rate) {
  if (!("speechSynthesis" in window)) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "en-US";
  const voices = speechSynthesis.getVoices().filter(v => v.lang.replace("_", "-").startsWith("en"));
  u.voice = voices.find(v => /en-US/.test(v.lang) && /Google|Samantha|Natural|Aria|Jenny/i.test(v.name)) || voices[0] || null;
  u.rate = rate ?? (settings.level === "beginner" ? 0.85 : 1);
  speechSynthesis.speak(u);
}
const showVoice = () => { els.voice.textContent = settings.voice ? "🔊" : "🔇"; };
showVoice();
els.voice.onclick = () => { settings.voice = !settings.voice; store.set("settings", settings); showVoice(); if (!settings.voice) speechSynthesis?.cancel(); };
const translate = text => window.open(`https://translate.google.com/?sl=en&tl=${encodeURIComponent(settings.native)}&op=translate&text=${encodeURIComponent(text)}`, "_blank", "noopener");

els.chat.addEventListener("click", e => {
  const b = e.target.closest("[data-say],[data-tr]");
  if (!b) return;
  if (b.dataset.tr) translate(b.dataset.tr);
  else speak(b.dataset.say, b.dataset.rate ? Number(b.dataset.rate) : undefined);
});

// ---------- Comparing what was said with a target sentence ----------
const NUM = ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve",
  "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen", "twenty"];
const CONTRACTIONS = {
  "i'm": "i am", "you're": "you are", "we're": "we are", "they're": "they are", "he's": "he is", "she's": "she is",
  "it's": "it is", "that's": "that is", "what's": "what is", "there's": "there is", "here's": "here is", "where's": "where is",
  "let's": "let us", "i've": "i have", "we've": "we have", "you've": "you have", "i'd": "i would", "you'd": "you would",
  "i'll": "i will", "we'll": "we will", "you'll": "you will", "don't": "do not", "doesn't": "does not", "didn't": "did not",
  "can't": "can not", "cannot": "can not", "won't": "will not", "isn't": "is not", "aren't": "are not", "wasn't": "was not",
  "haven't": "have not", "wouldn't": "would not", "couldn't": "could not", "shouldn't": "should not",
};
// The same without apostrophes, as people often type them (only where it can't be another word).
for (const k of ["i'm", "i've", "you're", "they're", "don't", "doesn't", "didn't", "can't", "isn't", "aren't", "wasn't",
  "haven't", "wouldn't", "couldn't", "shouldn't", "that's", "what's", "there's", "here's", "where's", "you'll", "you've", "we've"])
  CONTRACTIONS[k.replace("'", "")] = CONTRACTIONS[k];
// One display word -> the words it is compared as ("I'm" -> ["i", "am"], "7" -> ["seven"]).
function normWord(w) {
  let t = w.toLowerCase().replace(/[’‘]/g, "'").replace(/^[^a-z0-9']+|[^a-z0-9']+$/g, "");
  if (!t) return [];
  const time = t.match(/^(\d{1,2}):(\d\d)$/);
  if (time) return [...normWord(time[1]), ...(time[2] === "00" ? ["oclock"] : time[2] === "30" ? ["thirty"] : [])];
  if (/^\d+$/.test(t) && Number(t) <= 20) return [NUM[Number(t)]];
  if (CONTRACTIONS[t]) return CONTRACTIONS[t].split(" ");
  t = t.replace(/'/g, "");
  return t.split("-").filter(Boolean);
}
const tokens = s => s.split(/\s+/).filter(Boolean).map(w => ({ w, n: normWord(w) })).filter(t => t.n.length);
const flat = toks => toks.flatMap((t, i) => t.n.map(n => ({ n, i })));

// Longest common subsequence: which target words were said, in order.
function compare(target, said) {
  const T = tokens(target), S = tokens(said);
  const a = flat(T), b = flat(S);
  const dp = Array.from({ length: a.length + 1 }, () => new Array(b.length + 1).fill(0));
  for (let i = a.length - 1; i >= 0; i--)
    for (let j = b.length - 1; j >= 0; j--)
      dp[i][j] = a[i].n === b[j].n ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
  const hitA = new Set(), hitB = new Set();
  for (let i = 0, j = 0; i < a.length && j < b.length;) {
    if (a[i].n === b[j].n) { hitA.add(i); hitB.add(j); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) i++; else j++;
  }
  const okT = T.map((_, ti) => a.every((x, k) => x.i !== ti || hitA.has(k)));
  const okS = S.map((_, si) => b.every((x, k) => x.i !== si || hitB.has(k)));
  const m = hitA.size;
  const recall = a.length ? m / a.length : 0;
  const f1 = a.length + b.length ? (2 * m) / (a.length + b.length) : 0;
  return { T, S, okT, okS, recall, f1 };
}
const starsFor = r => (r >= 0.9 ? 3 : r >= 0.7 ? 2 : r >= 0.5 ? 1 : 0);

function diffHtml(c) {
  const target = c.T.map((t, i) => c.okT[i] ? `<span class="w ok">${esc(t.w)}</span>`
    : `<span class="w miss" data-say="${esc(t.w)}" data-rate="0.7" title="Tap to hear this word">${esc(t.w)}</span>`).join(" ");
  const said = c.S.map((t, i) => c.okS[i] ? esc(t.w) : `<span class="w extra">${esc(t.w)}</span>`).join(" ");
  const missed = c.T.filter((_, i) => !c.okT[i]).map(t => t.w);
  return `<p>${target}</p><p style="color:var(--muted);font-size:13px">I heard: “${said || "…"}”</p>` +
    (missed.length ? `<p>Practise these words (tap a red word to hear it): <strong>${missed.map(esc).join(", ")}</strong></p>` : "");
}

// ---------- Grammar check (LanguageTool, free public API) ----------
async function grammarCheck(text, spoken) {
  const body = new URLSearchParams({ text, language: "en-US" });
  // Speech-to-text has no reliable capitals or punctuation, so don't judge those.
  if (spoken) body.set("disabledCategories", "CASING,PUNCTUATION,TYPOGRAPHY");
  try {
    const r = await fetch("https://api.languagetool.org/v2/check", { method: "POST", body });
    if (!r.ok) throw new Error(r.status);
    const data = await r.json();
    const matches = data.matches.filter(m => !(spoken && /UPPERCASE|PUNCT|WHITESPACE/.test(m.rule?.id || "")));
    let fixed = text;
    for (const m of [...matches].sort((x, y) => y.offset - x.offset)) {
      const rep = m.replacements?.[0]?.value;
      if (rep !== undefined) fixed = fixed.slice(0, m.offset) + rep + fixed.slice(m.offset + m.length);
    }
    return {
      ok: true, fixed,
      issues: matches.map(m => ({ bad: text.substr(m.offset, m.length), fix: m.replacements?.[0]?.value, msg: m.message })),
    };
  } catch {
    return { ok: false, issues: [] };
  }
}
function grammarHtml(g) {
  if (!g.ok) return `<p style="color:var(--muted)">Grammar checker is offline right now, so only speaking was checked.</p>`;
  if (!g.issues.length) return `<p>✅ <strong>Grammar looks good!</strong></p>`;
  return `<h3>✏️ Grammar</h3><ul>` + g.issues.slice(0, 4).map(i =>
    `<li>${i.bad ? `<span class="bad">${esc(i.bad)}</span> → ` : ""}${i.fix !== undefined ? `<span class="fix">${esc(i.fix) || "(remove)"}</span>` : ""}<br><small style="color:var(--muted)">${esc(i.msg)}</small></li>`).join("") +
    `</ul><h3>Better:</h3>${sayRow(g.fixed)}`;
}

// ---------- Home screens ----------
function showHome() {
  session = null; speechSynthesis?.cancel();
  els.chat.innerHTML = "";
  const m = settings.mode;
  const conf = {
    roleplay: { logo: "🎭", h: "Role-play in English", p: "Pick a situation. The other person talks to you, and you answer by speaking (🎤) or typing. You get a speaking check and a grammar check for every answer. Stuck? Tap 💡.", list: SCENES },
    repeat: { logo: "🎙️", h: "Repeat after me", p: "Listen to a sentence, then say it. Every word you say right turns green, and you can tap a red word to hear it again.", list: DRILLS },
    grammar: { logo: "✏️", h: "Grammar check", p: "Pick a topic and answer in your own words. You get each mistake with a corrected sentence you can listen to.", list: TOPICS },
  }[m];
  const w = add("welcome", `<div class="logo">${conf.logo}</div><h1>${conf.h}</h1><p>${conf.p}</p><div class="starters"></div>
    <p class="small">${hasMic ? "" : "🎤 Voice input needs Chrome, Edge or Safari. You can still type your answers. "}Free, no sign-up, nothing to pay.</p>`);
  const box = w.querySelector(".starters");
  for (const [key, it] of Object.entries(conf.list)) {
    const b = document.createElement("button");
    b.type = "button";
    const score = best[`${m}.${key}`];
    b.textContent = `${it.icon} ${it.title}${score ? "  " + "⭐".repeat(score) : ""}`;
    b.onclick = () => start(m, key);
    box.appendChild(b);
  }
}
els.home.onclick = showHome;

function start(mode, key) {
  els.chat.innerHTML = "";
  if (mode === "roleplay") {
    const sc = SCENES[key];
    session = { mode, key, sc, i: 0, results: [], tries: 0 };
    add("note", `${sc.icon} <strong>${esc(sc.title)}</strong>: ${esc(sc.intro)}<br>You speak with the ${esc(sc.who.toLowerCase())}. Answer with 🎤 or type.`);
    partnerTurn();
  } else if (mode === "repeat") {
    const items = [...DRILLS[key].items].sort(() => Math.random() - 0.5);
    session = { mode, key, items, i: 0, results: [] };
    add("note", `${DRILLS[key].icon} <strong>${esc(DRILLS[key].title)}</strong>: listen, then say the sentence.`);
    nextDrill();
  } else {
    const t = TOPICS[key];
    session = { mode, key, t, answers: 0, mistakes: 0 };
    partner("Tutor", t.q);
    add("note", "Answer in a few sentences. Speak with 🎤 or type.");
  }
}

// ---------- Role-play ----------
function partner(who, text) {
  add("msg partner", `<span class="who">${esc(who)}</span>${esc(text)}<div class="tools">` +
    `<button type="button" data-say="${esc(text)}" title="Listen">▶︎</button>` +
    `<button type="button" data-say="${esc(text)}" data-rate="0.6" title="Listen slowly">🐢</button>` +
    `<button type="button" data-tr="${esc(text)}" title="Translate">🌐</button></div>`);
  if (settings.voice) speak(text);
}
function showHints(list, title = "💡 You could say") {
  add("card", `<h3>${title}</h3>${list.map(a => sayRow(a)).join("")}`);
}
function partnerTurn() {
  const { sc, i } = session;
  session.tries = 0;
  partner(sc.who, sc.turns[i].p);
  if (settings.level === "beginner") showHints(sc.turns[i].a);
}

function actions(buttons) {
  const box = add("actions", "");
  for (const [label, fn, primary] of buttons) {
    const b = document.createElement("button");
    b.type = "button"; b.className = "btn" + (primary ? " primary" : "");
    b.textContent = label;
    b.onclick = () => { box.remove(); fn(); };
    box.appendChild(b);
  }
  return box;
}

async function answerRoleplay(text, spoken) {
  const turn = session.sc.turns[session.i];
  session.tries++;
  // Did they say (close to) one of the example answers? Then check it word by word.
  const cmp = turn.a.map(a => compare(a, text)).sort((x, y) => y.f1 - x.f1)[0];
  const card = add("card", `<p style="color:var(--muted)">Checking…</p>`);
  const g = await grammarCheck(text, spoken);
  let html = "", stars;
  if (cmp.f1 >= 0.5) {
    stars = starsFor(cmp.recall);
    html += `<h3>🎤 ${spoken ? "Speaking" : "Answer"} check</h3><div class="stars">${starText(stars)}</div>${diffHtml(cmp)}`;
  } else {
    stars = g.ok && g.issues.length ? 2 : 3;
    html += `<h3>🎤 Your own answer</h3><div class="stars">${starText(stars)}</div><p>Nice, you used your own words!</p>`;
  }
  html += grammarHtml(g);
  card.innerHTML = html; scrollDown();
  const result = { q: turn.p, said: text, stars, issues: g.issues, fixed: g.fixed };

  const next = () => {
    session.results.push(result);
    session.i++;
    if (session.i < session.sc.turns.length) partnerTurn(); else finishRoleplay();
  };
  if (stars >= 2 && !(g.ok && g.issues.length)) setTimeout(next, 900);
  else actions([["🔁 Try again", () => { add("note", "Try again: answer with 🎤 or type."); }], ["➡️ Continue", next, true]]);
}

function finishRoleplay() {
  const { sc, results, key } = session;
  partner(sc.who, sc.end);
  const avg = results.reduce((s, r) => s + r.stars, 0) / results.length;
  const score = Math.max(1, Math.round(avg));
  const id = `roleplay.${key}`;
  best[id] = Math.max(best[id] || 0, score); store.set("best", best);
  const mistakes = results.filter(r => r.issues.length);
  add("card", `<h3>🏁 Role-play finished!</h3><div class="stars">${starText(score)}</div>
    <p>You answered ${results.length} questions with an average of ${avg.toFixed(1)} stars.</p>
    ${mistakes.length ? `<h3>Your corrected sentences</h3>${mistakes.slice(0, 4).map(r => sayRow(r.fixed)).join("")}` : "<p>✅ No grammar mistakes. Excellent!</p>"}
    <h3>Useful phrases for this situation</h3>${sc.turns.slice(0, 4).map(t => sayRow(t.a[0])).join("")}`);
  session = { mode: "done" };
  actions([["🔁 Play again", () => start("roleplay", key), true], ["☰ Other situations", showHome]]);
}

// ---------- Repeat after me ----------
function nextDrill() {
  const s = session.items[session.i];
  add("card", `<h3>Say this (${session.i + 1}/${session.items.length})</h3>${sayRow(s, "target")}`);
  if (settings.voice) speak(s);
}
function answerDrill(text) {
  const target = session.items[session.i];
  const c = compare(target, text);
  const stars = starsFor(c.recall);
  add("card", `<div class="stars">${starText(stars)}</div>${diffHtml(c)}` +
    (stars === 3 ? "<p>🎉 Perfect!</p>" : stars ? "<p>Good try! Listen with 🐢 and try once more.</p>" : "<p>Listen with 🐢, then try again.</p>"));
  const next = () => {
    session.results.push(stars); session.i++;
    if (session.i < session.items.length) nextDrill(); else finishDrill();
  };
  if (stars === 3) setTimeout(next, 900);
  else actions([["🔁 Try again", () => { if (settings.voice) speak(target, 0.7); }], ["➡️ Next", next, true]]);
}
function finishDrill() {
  const { results, key } = session;
  const avg = results.reduce((a, b) => a + b, 0) / results.length;
  const score = Math.max(1, Math.round(avg));
  const id = `repeat.${key}`;
  best[id] = Math.max(best[id] || 0, score); store.set("best", best);
  add("card", `<h3>🏁 Set finished!</h3><div class="stars">${starText(score)}</div><p>${results.filter(x => x === 3).length} of ${results.length} sentences perfect.</p>`);
  session = { mode: "done" };
  actions([["🔁 Again", () => start("repeat", key), true], ["☰ Other sets", showHome]]);
}

// ---------- Grammar check ----------
async function answerGrammar(text, spoken) {
  const card = add("card", `<p style="color:var(--muted)">Checking…</p>`);
  const g = await grammarCheck(text, spoken);
  card.innerHTML = grammarHtml(g); scrollDown();
  session.answers++; session.mistakes += g.issues.length;
  const id = `grammar.${session.key}`;
  if (g.ok && !g.issues.length) { best[id] = 3; store.set("best", best); }
  add("note", "Say more about it, or tap ☰ Exercises for another topic.");
}

// ---------- Answer input ----------
function send(text, spoken = false) {
  text = text.trim();
  if (!text) return;
  els.input.value = ""; autosize();
  if (!session || session.mode === "done") { add("note", "Pick an exercise first 👇"); showHome(); return; }
  add("msg user", `${spoken ? `<span class="badge">🎤 You said</span>` : ""}${esc(text)}`);
  document.querySelectorAll(".actions").forEach(a => a.remove());
  if (session.mode === "roleplay") answerRoleplay(text, spoken);
  else if (session.mode === "repeat") answerDrill(text);
  else answerGrammar(text, spoken);
}
els.form.addEventListener("submit", e => { e.preventDefault(); send(els.input.value); });
function autosize() { els.input.style.height = "auto"; els.input.style.height = Math.min(els.input.scrollHeight, 120) + "px"; }
els.input.addEventListener("input", autosize);
els.input.addEventListener("keydown", e => {
  if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); send(els.input.value); }
});

els.help.onclick = () => {
  if (!session || session.mode === "done") { showHome(); return; }
  if (session.mode === "roleplay") showHints(session.sc.turns[session.i].a);
  else if (session.mode === "repeat") { const s = session.items[session.i]; add("card", `<h3>💡 Listen slowly, then say it</h3>${sayRow(s)}`); speak(s, 0.6); }
  else showHints(session.t.help, "💡 You could start like this");
};

// ---------- Speech in ----------
const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
const hasMic = !!Recognition;
let rec = null;
if (!hasMic) els.mic.hidden = true;
els.mic.onclick = () => {
  if (rec) { rec.stop(); return; }
  speechSynthesis?.cancel();
  rec = new Recognition();
  rec.lang = "en-US";
  rec.interimResults = true;
  let heard = "";
  rec.onresult = e => {
    heard = Array.from(e.results).map(r => r[0].transcript).join("");
    els.input.value = heard; autosize();
  };
  rec.onend = () => {
    rec = null; els.mic.classList.remove("listening");
    if (heard.trim()) send(heard, true);
  };
  rec.onerror = e => {
    if (e.error === "not-allowed") add("note", "🎤 Microphone blocked. Allow microphone access in your browser, or type your answer.");
    else if (e.error !== "aborted" && e.error !== "no-speech") add("note", "🎤 Microphone error: " + e.error);
  };
  els.mic.classList.add("listening");
  rec.start();
};

showHome();
