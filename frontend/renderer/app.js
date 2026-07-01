const BACKEND = "";  // relative URLs

// ── State ────────────────────────────────────────────────────────
let currentMode = "free_talk";
let currentLevel = 2;
let continuousMode = true;
let sessionId = null;
let isActive = false;
let audioElement = null;

// Browser speech recognition (primary STT)
let recognition = null;
let useBrowserSTT = false;   // set after first detection
let interimText = "";

// Server-side STT fallback (MediaRecorder + VAD)
let mediaRecorder = null;
let audioStream = null;
let audioChunks = [];
let audioContext = null;
let analyser = null;
let animationId = null;
let silenceStart = null;
let hasSpeech = false;
let isRecording = false;
const SILENCE_THRESHOLD = 0.02;
const SILENCE_DURATION = 1500;
const MAX_RECORDING = 15000;

// ── DOM refs ─────────────────────────────────────────────────────
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

const chatArea = $("#chatArea");
const btnStart = $("#btnStart");
const btnEnd = $("#btnEnd");
const btnRecord = $("#btnRecord");
const recordLabel = $("#recordLabel");
const recordingControls = $("#recordingControls");
const listeningStatus = $("#listeningStatus");
const statusEl = $("#status");
const btnContinuous = $("#btnContinuous");
const btnPushTalk = $("#btnPushTalk");

// ── Helpers ──────────────────────────────────────────────────────
function genSessionId() {
  return "session_" + Date.now() + "_" + Math.random().toString(36).slice(2, 8);
}

function escapeHtml(text) {
  const d = document.createElement("div");
  d.textContent = text;
  return d.innerHTML;
}

function addMessage(role, textEn, textCn, feedback) {
  const div = document.createElement("div");
  div.className = `message ${role}`;
  let label = "";
  if (role === "user") label = '<span class="role-label">你</span>';
  else if (role === "examiner") label = '<span class="role-label">考官</span>';

  let content = escapeHtml(textEn);
  if (textCn) {
    content += `<div class="translation">${escapeHtml(textCn)}</div>`;
  }
  if (feedback) {
    content += `<div class="feedback">${escapeHtml(feedback).replace(/\n/g, "<br>")}</div>`;
  }

  div.innerHTML = `<div class="bubble">${label}${content}</div>`;
  chatArea.appendChild(div);
  chatArea.scrollTop = chatArea.scrollHeight;
}

function addSystemMsg(text) {
  const div = document.createElement("div");
  div.className = "message system";
  div.innerHTML = `<div class="bubble">${escapeHtml(text)}</div>`;
  chatArea.appendChild(div);
  chatArea.scrollTop = chatArea.scrollHeight;
}

function setStatus(text, cls) {
  listeningStatus.textContent = text;
  listeningStatus.className = cls;
}

async function checkHealth() {
  try {
    const res = await fetch(`${BACKEND}/api/health`);
    if (res.ok) {
      statusEl.textContent = "● 已连接";
      statusEl.className = "status connected";
    }
  } catch {
    statusEl.textContent = "● 未连接";
    statusEl.className = "status";
  }
}

// ── Level selector ───────────────────────────────────────────────
$$(".level-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    $$(".level-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    currentLevel = parseInt(btn.dataset.level);
    if (sessionId) addSystemMsg(`已切换到「${btn.textContent}」难度，请开始新会话生效。`);
  });
});

// ── Mode selector ────────────────────────────────────────────────
$$(".mode-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    $$(".mode-btn").forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    currentMode = btn.dataset.mode;
    if (sessionId) addSystemMsg(`已切换到「${btn.textContent}」模式，请开始新会话生效。`);
  });
});

// ── Continuous / Push-to-talk toggle ──────────────────────────────
btnContinuous.addEventListener("click", () => {
  continuousMode = true;
  btnContinuous.classList.add("active");
  btnPushTalk.classList.remove("active");
  recordLabel.textContent = "准备聆听";
});

btnPushTalk.addEventListener("click", () => {
  continuousMode = false;
  btnPushTalk.classList.add("active");
  btnContinuous.classList.remove("active");
  recordLabel.textContent = "按住说话";
});

// ===================================================================
//  BROWSER SPEECH RECOGNITION (primary — fast, free, no server load)
// ===================================================================

function initBrowserSTT() {
  if (recognition) return true;
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) return false;

  recognition = new SR();
  recognition.lang = "en-US";
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;

  recognition.onresult = (event) => {
    let finalChunk = "";
    interimText = "";
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const r = event.results[i];
      if (r.isFinal) finalChunk += r[0].transcript;
      else interimText += r[0].transcript;
    }
    if (finalChunk) {
      setStatus("✓ " + finalChunk, "listening");
    } else {
      setStatus("... " + interimText, "listening");
    }
  };

  recognition.onerror = (event) => {
    console.warn("Browser STT error:", event.error);
    if (event.error === "not-allowed") {
      useBrowserSTT = false;
      addSystemMsg("麦克风权限未授权，切换到服务端语音识别。");
    }
    // Will fall back to server STT in the onend handler
  };

  return true;
}

function startBrowserListening() {
  if (!initBrowserSTT()) return false;

  let finalText = "";

  recognition.onresult = (event) => {
    let finalChunk = "";
    interimText = "";
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const r = event.results[i];
      if (r.isFinal) finalChunk += r[0].transcript;
      else interimText += r[0].transcript;
    }
    if (finalChunk) finalText += " " + finalChunk;
    const display = finalText + (interimText ? " " + interimText : "");
    setStatus(display.trim() || "● 正在聆听...", "listening");
  };

  recognition.onend = () => {
    btnRecord.classList.remove("recording");
    isRecording = false;
    const text = finalText.trim();
    if (text) {
      processText(text);
    } else {
      setStatus("(未检测到语音)", "");
      if (continuousMode && isActive) setTimeout(() => startSTT(), 300);
    }
  };

  recognition.onerror = (event) => {
    btnRecord.classList.remove("recording");
    isRecording = false;
    if (event.error === "aborted") return;
    if (event.error === "no-speech") {
      if (continuousMode && isActive) setTimeout(() => startSTT(), 300);
      return;
    }
    // Fall back to server STT
    useBrowserSTT = false;
    addSystemMsg("浏览器语音不可用，切换为服务端识别。");
    if (continuousMode && isActive) setTimeout(() => startSTT(), 300);
  };

  try {
    recognition.start();
    isRecording = true;
    btnRecord.classList.add("recording");
    recordLabel.textContent = "说话中...";
    setStatus("● 正在聆听...", "listening");
    return true;
  } catch (e) {
    console.error("Recognition start failed:", e);
    return false;
  }
}

function stopBrowserListening() {
  if (recognition) {
    try { recognition.stop(); } catch (e) { /* ignore */ }
  }
  isRecording = false;
  btnRecord.classList.remove("recording");
}

// ===================================================================
//  SERVER-SIDE STT FALLBACK (MediaRecorder + VAD + backend whisper)
// ===================================================================

const MIME_TYPES = [
  "audio/webm;codecs=opus", "audio/webm",
  "audio/ogg;codecs=opus", "audio/mp4", "",
];

async function initServerAudio() {
  if (audioStream) return;

  audioStream = await navigator.mediaDevices.getUserMedia({ audio: true });

  audioContext = new AudioContext();
  analyser = audioContext.createAnalyser();
  analyser.fftSize = 256;
  audioContext.createMediaStreamSource(audioStream).connect(analyser);

  let chosenMime = "";
  for (const mime of MIME_TYPES) {
    if (mime === "" || MediaRecorder.isTypeSupported(mime)) { chosenMime = mime; break; }
  }

  mediaRecorder = new MediaRecorder(audioStream, chosenMime ? { mimeType: chosenMime } : {});

  mediaRecorder.ondataavailable = (e) => {
    if (e.data.size > 0) { audioChunks.push(e.data); hasSpeech = true; }
  };

  mediaRecorder.onstop = async () => {
    cancelAnimationFrame(animationId);
    const mime = mediaRecorder.mimeType || "audio/webm";
    const blob = new Blob(audioChunks, { type: mime });
    audioChunks = [];
    await processServerRecording(blob);
  };
}

function startServerListening() {
  if (!mediaRecorder) return;
  audioChunks = [];
  hasSpeech = false;
  silenceStart = null;
  const t0 = Date.now();

  mediaRecorder.start(250);
  isRecording = true;
  btnRecord.classList.add("recording");
  recordLabel.textContent = "说话中...";
  setStatus("● 正在聆听...", "listening");

  function vadLoop() {
    if (!isRecording) return;
    const data = new Uint8Array(analyser.fftSize);
    analyser.getByteTimeDomainData(data);
    let sum = 0;
    for (let i = 0; i < data.length; i++) { const v = (data[i] - 128) / 128; sum += v * v; }
    const vol = Math.sqrt(sum / data.length);
    const now = Date.now();
    const elapsed = now - t0;

    if (vol >= SILENCE_THRESHOLD) { silenceStart = null; }
    else if (hasSpeech && !silenceStart) { silenceStart = now; }

    if ((silenceStart && hasSpeech && now - silenceStart >= SILENCE_DURATION) ||
        (elapsed >= MAX_RECORDING && hasSpeech)) {
      stopServerRecording();
      return;
    }
    if (elapsed >= MAX_RECORDING && !hasSpeech) {
      stopServerRecording();
      setStatus("(未检测到语音)", "");
      if (continuousMode && isActive) setTimeout(() => startSTT(), 500);
      return;
    }
    animationId = requestAnimationFrame(vadLoop);
  }
  animationId = requestAnimationFrame(vadLoop);
}

function stopServerRecording() {
  if (mediaRecorder && mediaRecorder.state === "recording") mediaRecorder.stop();
  isRecording = false;
  btnRecord.classList.remove("recording");
  cancelAnimationFrame(animationId);
}

async function processServerRecording(audioBlob) {
  try {
    const ext = audioBlob.type.includes("webm") ? "webm"
              : audioBlob.type.includes("ogg") ? "ogg"
              : audioBlob.type.includes("mp4") ? "mp4" : "wav";
    const fd = new FormData();
    fd.append("file", audioBlob, `recording.${ext}`);

    const res = await fetch(`${BACKEND}/api/speech/transcribe`, { method: "POST", body: fd });
    if (!res.ok) throw new Error("语音识别失败");
    const { text } = await res.json();
    if (!text || !text.trim()) {
      setStatus("(未检测到语音)", "");
      if (continuousMode && isActive) startSTT();
      return;
    }
    processText(text.trim());
  } catch (err) {
    setStatus("STT错误: " + err.message, "");
    if (continuousMode && isActive) setTimeout(() => startSTT(), 1000);
  }
}

// ===================================================================
//  UNIFIED STT ENTRY POINT
// ===================================================================

function startSTT() {
  if (!isActive) return;

  // First time: detect browser STT capability
  if (useBrowserSTT === false && !recognition) {
    useBrowserSTT = initBrowserSTT();
  }

  if (useBrowserSTT !== false) {
    if (startBrowserListening()) return;
    useBrowserSTT = false;
  }

  // Fall back to server STT
  initServerAudio().then(() => startServerListening()).catch((err) => {
    console.error("Audio init failed:", err);
    addSystemMsg("无法访问麦克风，请在系统设置中允许后重试。");
  });
}

function stopSTT() {
  if (useBrowserSTT !== false) {
    stopBrowserListening();
  } else {
    stopServerRecording();
  }
}

// ===================================================================
//  COMMON: send text → chat API → TTS → loop
// ===================================================================

async function processText(text) {
  try {
    addMessage("user", text, null, null);

    const res = await fetch(`${BACKEND}/api/chat/message`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session_id: sessionId, mode: currentMode, level: currentLevel, text }),
    });
    if (!res.ok) throw new Error("对话请求失败");

    const data = await res.json();
    addMessage("examiner", data.reply_en, data.reply_cn, data.feedback);

    setStatus("● 考官说话中...", "speaking");
    btnRecord.classList.remove("recording");
    recordLabel.textContent = "考官回复中";

    await playTTS(data.reply_en);

    if (continuousMode && isActive) {
      recordLabel.textContent = "聆听中...";
      setStatus("● 正在聆听...", "listening");
      startSTT();
    } else {
      recordLabel.textContent = "按住说话";
      setStatus("", "");
    }
  } catch (err) {
    setStatus("错误: " + err.message, "");
    addSystemMsg(`错误: ${err.message}`);
    if (continuousMode && isActive) setTimeout(() => startSTT(), 1000);
  }
}

// ── Session control ──────────────────────────────────────────────
btnStart.addEventListener("click", async () => {
  try {
    btnStart.disabled = true;
    btnStart.textContent = "启动中...";

    sessionId = genSessionId();
    const res = await fetch(`${BACKEND}/api/chat/start`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session_id: sessionId, mode: currentMode, level: currentLevel }),
    });
    if (!res.ok) throw new Error("启动失败");

    const data = await res.json();
    addMessage("examiner", data.reply_en, data.reply_cn, data.feedback);

    btnStart.classList.add("hidden");
    btnEnd.classList.remove("hidden");
    recordingControls.classList.remove("hidden");
    isActive = true;
    setStatus("会话已开始", "");

    await playTTS(data.reply_en);
    if (continuousMode && isActive) startSTT();
  } catch (err) {
    addSystemMsg(`错误: ${err.message}。后端是否已启动？`);
    btnStart.disabled = false;
    btnStart.textContent = "开始对话";
  }
});

btnEnd.addEventListener("click", async () => {
  await endSession();
  addSystemMsg("会话已结束。");
});

async function endSession() {
  isActive = false;
  stopSTT();
  stopAudio();
  releaseServerAudio();

  try {
    await fetch(`${BACKEND}/api/chat/end`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session_id: sessionId, mode: currentMode, level: currentLevel }),
    });
  } catch {}

  sessionId = null;
  btnStart.classList.remove("hidden");
  btnStart.disabled = false;
  btnStart.textContent = "开始对话";
  btnEnd.classList.add("hidden");
  recordingControls.classList.add("hidden");
  btnRecord.classList.remove("recording");
  setStatus("", "");
}

function releaseServerAudio() {
  cancelAnimationFrame(animationId);
  if (audioStream) { audioStream.getTracks().forEach((t) => t.stop()); audioStream = null; }
  if (audioContext) { audioContext.close(); audioContext = null; }
  analyser = null;
  mediaRecorder = null;
}

function stopAudio() {
  if (audioElement) { audioElement.pause(); URL.revokeObjectURL(audioElement.src); audioElement = null; }
}

// ── Push-to-talk (for non-continuous mode) ────────────────────────
btnRecord.addEventListener("mousedown", async (e) => {
  e.preventDefault();
  if (continuousMode || isRecording || !isActive) return;
  startSTT();
});

btnRecord.addEventListener("mouseup", (e) => {
  e.preventDefault();
  if (continuousMode || !isRecording) return;
  stopSTT();
});

btnRecord.addEventListener("mouseleave", (e) => {
  if (continuousMode || !isRecording) return;
  stopSTT();
});

btnRecord.addEventListener("touchstart", async (e) => {
  e.preventDefault();
  if (continuousMode || isRecording || !isActive) return;
  startSTT();
});

btnRecord.addEventListener("touchend", (e) => {
  e.preventDefault();
  if (continuousMode || !isRecording) return;
  stopSTT();
});

// ── TTS ──────────────────────────────────────────────────────────
async function playTTS(text) {
  try {
    const fd = new FormData();
    fd.append("text", text);
    const res = await fetch(`${BACKEND}/api/speech/synthesize`, { method: "POST", body: fd });
    if (!res.ok) throw new Error("TTS failed");
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    stopAudio();
    audioElement = new Audio(url);
    await audioElement.play();
    return new Promise((resolve) => {
      audioElement.onended = () => { URL.revokeObjectURL(url); audioElement = null; resolve(); };
    });
  } catch (err) {
    console.error("TTS error:", err);
  }
}

// ── PWA & Health ─────────────────────────────────────────────────
if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js");
}
setInterval(checkHealth, 10000);
checkHealth();
