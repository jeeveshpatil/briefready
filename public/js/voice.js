// Voice dictation for the client's message, with the browser's own speech
// recognition (Chrome and Edge on desktop and Android, Safari on iPhone and Mac).
// Nothing is sent to our server while speaking: the browser turns speech into
// text in the box, and the person checks it before pressing Check.

/** The languages offered in the Language menu: BCP-47 code and name. */
export const LANGUAGES = [
  ["en-US", "English"],
  ["hi-IN", "Hindi"],
  ["mr-IN", "Marathi"],
  ["es-ES", "Spanish"],
  ["fr-FR", "French"],
  ["de-DE", "German"],
  ["pt-BR", "Portuguese"],
  ["ar-SA", "Arabic"],
  ["ja-JP", "Japanese"],
  ["ko-KR", "Korean"],
  ["zh-CN", "Mandarin Chinese"],
  ["ta-IN", "Tamil"],
];
const CODES = new Set(LANGUAGES.map(([c]) => c));

/**
 * Language for speech recognition. Browsers can't detect the spoken language:
 * they must be told one before listening. So Auto-detect uses the device's own
 * language when it is one of ours (exact code first, then the same language,
 * e.g. hi or hi-Latn -> hi-IN), and English otherwise.
 */
export function speechLang(choice, deviceLangs = []) {
  if (CODES.has(choice)) return choice;
  for (const l of deviceLangs) {
    if (CODES.has(l)) return l;
    const base = String(l).toLowerCase().split("-")[0];
    const match = LANGUAGES.find(([c]) => c.split("-")[0] === base);
    if (match) return match[0];
  }
  return "en-US";
}

/** "Marathi (mr-IN)" for a code, for messages. */
export function languageName(code) {
  const hit = LANGUAGES.find(([c]) => c === code);
  return hit ? `${hit[1]} (${code})` : code;
}

/** Adds dictated words to what is already typed, with one space between them. */
export function appendText(before, spoken) {
  const s = String(spoken || "").trim();
  if (!s) return before;
  if (!before) return s;
  return /\s$/.test(before) ? before + s : before + " " + s;
}

/** Plain message for a speech-recognition error code. Null means "say nothing". */
export function voiceError(code) {
  switch (code) {
    case "not-allowed":
    case "service-not-allowed":
      return "Microphone access is blocked. Allow the microphone for this site in your browser settings, then try again.";
    case "no-speech":
      return "No speech heard. Tap Speak and start talking.";
    case "audio-capture":
      return "No microphone found. Check that one is connected and not used by another app.";
    case "network":
      return "Voice typing needs an internet connection. Check it, or type the message instead.";
    case "language-not-supported":
      return "This browser can't take voice input in that language. Pick another language or type the message.";
    case "aborted":
      return null;
    default:
      return "Voice typing stopped. Tap Speak to try again, or type the message.";
  }
}

/**
 * Wires the Speak button to the message box. Browser only.
 * opts: { button, status, textarea, getLang, onChange }
 */
export function createVoice({ button, status, textarea, getLang, onChange }) {
  const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Recognition) {
    button.hidden = true;
    status.hidden = false;
    status.className = "voice-status";
    status.textContent = "Voice typing isn't available in this browser. Chrome, Edge or Safari have it.";
    return { stop() {}, supported: false };
  }

  let rec = null;
  let base = "";        // the text that was in the box before this dictation
  let finalText = "";   // words the browser has settled on
  let listening = false;
  let stoppedByUser = false;
  let lastError = null;

  const setState = (on) => {
    listening = on;
    button.setAttribute("aria-pressed", on ? "true" : "false");
    button.classList.toggle("listening", on);
    button.querySelector(".voice-label").textContent = on ? "Stop" : "Speak";
  };
  const say = (msg, kind = "") => {
    status.hidden = !msg;
    status.textContent = msg || "";
    status.className = "voice-status" + (kind ? " " + kind : "");
  };
  const write = (interim) => {
    textarea.value = appendText(base, (finalText + " " + interim).trim());
    onChange?.();
  };

  function start() {
    lastError = null;
    stoppedByUser = false;
    base = textarea.value;
    finalText = "";
    rec = new Recognition();
    const auto = !CODES.has(getLang());
    rec.lang = speechLang(getLang(), navigator.languages || [navigator.language]);
    rec.interimResults = true;  // words appear while the person speaks
    rec.continuous = true;      // ignored by some phones, which stop after a pause; onend handles that
    rec.maxAlternatives = 1;
    rec.onstart = () => {
      setState(true);
      say(auto
        ? `Listening in ${languageName(rec.lang)}, your device's language. Speaking another language? Stop and pick it in Language first.`
        : `Listening in ${languageName(rec.lang)}… speak now. Tap Stop when you're done.`, "on");
    };
    rec.onresult = (e) => {
      let interim = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) finalText = (finalText + " " + t).trim();
        else interim += t;
      }
      write(interim);
    };
    rec.onerror = (e) => { lastError = e.error; };
    rec.onend = () => {
      // Phones (iPhone Safari especially) end recognition after a pause. Keep
      // the words that were heard, drop anything still half-recognised.
      write("");
      setState(false);
      rec = null;
      const msg = lastError ? voiceError(lastError) : null;
      if (msg) say(msg, "warn");
      else if (finalText) say("Added to the message. Check the words before you press Check.");
      else if (!stoppedByUser) say(voiceError("no-speech"), "warn");
      else say("");
      textarea.focus();
    };
    try {
      rec.start();
    } catch {
      setState(false);
      say(voiceError("unknown"), "warn");
    }
  }

  function stop() {
    if (!rec) return;
    stoppedByUser = true;
    rec.stop();
  }

  button.hidden = false;
  button.addEventListener("click", () => (listening ? stop() : start()));
  return { stop, supported: true };
}
