const STORAGE = {
  key: "grok-workbench:api-key",
  base: "grok-workbench:base-url",
  system: "grok-workbench:system",
  model: "grok-workbench:model",
  temperature: "grok-workbench:temperature",
};

const els = {
  status: document.getElementById("status"),
  system: document.getElementById("system"),
  files: document.getElementById("files"),
  dropzone: document.getElementById("dropzone"),
  fileList: document.getElementById("file-list"),
  packMeta: document.getElementById("pack-meta"),
  attachPack: document.getElementById("attach-pack"),
  copyPack: document.getElementById("copy-pack"),
  clearPack: document.getElementById("clear-pack"),
  log: document.getElementById("log"),
  empty: document.getElementById("empty"),
  composer: document.getElementById("composer"),
  prompt: document.getElementById("prompt"),
  model: document.getElementById("model"),
  temperature: document.getElementById("temperature"),
  send: document.getElementById("send"),
  stop: document.getElementById("stop"),
  clearChat: document.getElementById("clear-chat"),
  openSettings: document.getElementById("open-settings"),
  settings: document.getElementById("settings"),
  settingsForm: document.getElementById("settings-form"),
  apiKey: document.getElementById("api-key"),
  baseUrl: document.getElementById("base-url"),
  toggleKey: document.getElementById("toggle-key"),
};

const state = {
  files: [],
  attachNext: false,
  messages: [],
  abort: null,
};

function setStatus(text) {
  els.status.textContent = text;
}

function estimateTokens(text) {
  return Math.ceil(String(text ?? "").length / 4);
}

function formatPack(files) {
  const parts = files.map((file) => {
    const path = String(file.path || "untitled").replace(/[\r\n<>]/g, "_");
    return `<file path="${path}">\n${file.content}\n</file>`;
  });
  return `<context files="${files.length}">\n${parts.join("\n")}\n</context>`;
}

function currentPack() {
  if (!state.files.length) return "";
  return formatPack(state.files);
}

function renderFiles() {
  els.fileList.replaceChildren();
  for (const file of state.files) {
    const li = document.createElement("li");
    const name = document.createElement("span");
    name.textContent = file.path;
    const size = document.createElement("span");
    size.textContent = `${file.content.length} chars`;
    li.append(name, size);
    els.fileList.append(li);
  }
  const packed = currentPack();
  els.packMeta.textContent = state.files.length
    ? `${state.files.length} files · ~${estimateTokens(packed)} tokens`
    : "No files yet.";
}

function addBubble(role, text) {
  if (els.empty) els.empty.remove();
  const article = document.createElement("article");
  article.className = `bubble ${role}`;
  const who = document.createElement("p");
  who.className = "who";
  who.textContent = role;
  const pre = document.createElement("pre");
  pre.textContent = text;
  article.append(who, pre);
  els.log.append(article);
  els.log.scrollTop = els.log.scrollHeight;
  return pre;
}

async function addFiles(fileList) {
  for (const file of fileList) {
    if (file.size > 400_000) {
      setStatus(`Skipped ${file.name}: larger than 400 KB.`);
      continue;
    }
    const content = await file.text();
    const path = file.webkitRelativePath || file.name;
    const existing = state.files.findIndex((item) => item.path === path);
    const next = { path, content };
    if (existing >= 0) state.files[existing] = next;
    else state.files.push(next);
  }
  renderFiles();
}

function loadSettings() {
  els.apiKey.value = localStorage.getItem(STORAGE.key) || "";
  els.baseUrl.value = localStorage.getItem(STORAGE.base) || "https://api.x.ai/v1";
  els.system.value = localStorage.getItem(STORAGE.system) || "You are Grok. Be direct. Prefer working code over advice.";
  els.model.value = localStorage.getItem(STORAGE.model) || "grok-4.7";
  els.temperature.value = localStorage.getItem(STORAGE.temperature) || "0.7";
}

function persistPromptPrefs() {
  localStorage.setItem(STORAGE.system, els.system.value);
  localStorage.setItem(STORAGE.model, els.model.value);
  localStorage.setItem(STORAGE.temperature, els.temperature.value);
}

function openSettings() {
  els.apiKey.value = localStorage.getItem(STORAGE.key) || "";
  els.baseUrl.value = localStorage.getItem(STORAGE.base) || "https://api.x.ai/v1";
  els.settings.showModal();
  els.apiKey.focus();
}

els.settings.addEventListener("cancel", (event) => {
  event.preventDefault();
});

els.settingsForm.addEventListener("submit", (event) => {
  event.preventDefault();
  const submitter = event.submitter;
  const value = submitter ? submitter.value : "cancel";
  if (value === "save") {
    localStorage.setItem(STORAGE.key, els.apiKey.value.trim());
    const base = els.baseUrl.value.trim() || "https://api.x.ai/v1";
    localStorage.setItem(STORAGE.base, base);
    setStatus("Settings saved on this browser.");
  }
  els.settings.close();
});

els.toggleKey.addEventListener("click", () => {
  const show = els.apiKey.type === "password";
  els.apiKey.type = show ? "text" : "password";
  els.toggleKey.setAttribute("aria-pressed", String(show));
  els.toggleKey.textContent = show ? "Hide" : "Show";
});

els.openSettings.addEventListener("click", openSettings);

els.system.addEventListener("input", persistPromptPrefs);
els.model.addEventListener("change", persistPromptPrefs);
els.temperature.addEventListener("change", persistPromptPrefs);

els.dropzone.addEventListener("dragover", (event) => {
  event.preventDefault();
  els.dropzone.classList.add("over");
});
els.dropzone.addEventListener("dragleave", () => els.dropzone.classList.remove("over"));
els.dropzone.addEventListener("drop", (event) => {
  event.preventDefault();
  els.dropzone.classList.remove("over");
  if (event.dataTransfer?.files?.length) addFiles(event.dataTransfer.files);
});
els.files.addEventListener("change", () => {
  if (els.files.files?.length) addFiles(els.files.files);
  els.files.value = "";
});

els.attachPack.addEventListener("click", () => {
  if (!state.files.length) {
    setStatus("Add files before attaching a pack.");
    return;
  }
  state.attachNext = true;
  setStatus("The next message will include the context pack.");
});

els.copyPack.addEventListener("click", async () => {
  const packed = currentPack();
  if (!packed) {
    setStatus("Nothing to copy.");
    return;
  }
  await navigator.clipboard.writeText(packed);
  setStatus("Context pack copied.");
});

els.clearPack.addEventListener("click", () => {
  state.files = [];
  state.attachNext = false;
  renderFiles();
  setStatus("Context pack cleared.");
});

els.clearChat.addEventListener("click", () => {
  if (state.abort) state.abort.abort();
  state.messages = [];
  els.log.replaceChildren();
  const empty = document.createElement("div");
  empty.className = "empty";
  empty.id = "empty";
  const p1 = document.createElement("p");
  p1.textContent = "A local workbench for the Grok API.";
  const p2 = document.createElement("p");
  p2.textContent = "Pack a few files, set a system prompt, then talk to the model. The API key stays on this machine.";
  empty.append(p1, p2);
  els.log.append(empty);
  els.empty = empty;
  setStatus("Started a new chat.");
});

function isEnterSubmit(event) {
  return event.key === "Enter" && !event.shiftKey && !event.isComposing && event.keyCode !== 229;
}

els.prompt.addEventListener("keydown", (event) => {
  if (!isEnterSubmit(event)) return;
  event.preventDefault();
  els.composer.requestSubmit();
});

function buildMessages(userText) {
  const messages = [];
  const system = els.system.value.trim();
  if (system) messages.push({ role: "system", content: system });
  messages.push(...state.messages);
  messages.push({ role: "user", content: userText });
  return messages;
}

async function readSse(response, onDelta) {
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let full = "";
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const chunks = buffer.split("\n\n");
    buffer = chunks.pop() || "";
    for (const chunk of chunks) {
      for (const line of chunk.split("\n")) {
        if (!line.startsWith("data:")) continue;
        const data = line.slice(5).trim();
        if (!data || data === "[DONE]") continue;
        try {
          const json = JSON.parse(data);
          const delta = json.choices?.[0]?.delta?.content;
          if (typeof delta === "string" && delta) {
            full += delta;
            onDelta(full);
          }
        } catch {
          // ignore keep-alives and partial JSON
        }
      }
    }
  }
  return full;
}

async function sendMessage() {
  const typed = els.prompt.value.trim();
  if (!typed) return;
  persistPromptPrefs();

  let userText = typed;
  if (state.attachNext && state.files.length) {
    userText = `${typed}\n\n${currentPack()}`;
    state.attachNext = false;
  }

  const payload = {
    model: els.model.value,
    temperature: Number(els.temperature.value),
    messages: buildMessages(userText),
  };

  addBubble("user", typed + (userText !== typed ? "\n\n[context pack attached]" : ""));
  els.prompt.value = "";
  const replyNode = addBubble("assistant", "");
  setStatus("Talking to Grok…");
  els.send.disabled = true;
  els.stop.hidden = false;

  const headers = { "Content-Type": "application/json" };
  const apiKey = localStorage.getItem(STORAGE.key) || "";
  const base = localStorage.getItem(STORAGE.base) || "";
  if (apiKey) headers["X-Api-Key"] = apiKey;
  if (base) headers["X-Base-Url"] = base;

  state.abort = new AbortController();
  try {
    const response = await fetch("/api/chat", {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      signal: state.abort.signal,
    });

    if (!response.ok) {
      const err = await response.json().catch(() => ({ error: response.statusText }));
      throw new Error(err.error || `HTTP ${response.status}`);
    }

    const text = await readSse(response, (full) => {
      replyNode.textContent = full;
      els.log.scrollTop = els.log.scrollHeight;
    });
    if (!text) {
      replyNode.textContent = "(empty reply)";
    }
    state.messages.push({ role: "user", content: userText });
    state.messages.push({ role: "assistant", content: text || "" });
    setStatus("Done.");
  } catch (err) {
    if (err.name === "AbortError") {
      setStatus("Stopped.");
      if (!replyNode.textContent) replyNode.textContent = "(stopped)";
    } else {
      replyNode.parentElement.classList.add("error");
      replyNode.textContent = String(err.message || err);
      setStatus("Request failed.");
    }
  } finally {
    state.abort = null;
    els.send.disabled = false;
    els.stop.hidden = true;
    els.prompt.focus();
  }
}

els.composer.addEventListener("submit", (event) => {
  event.preventDefault();
  if (state.abort) return;
  sendMessage();
});

els.stop.addEventListener("click", () => {
  if (state.abort) state.abort.abort();
});

loadSettings();
renderFiles();
setStatus("Local only · 127.0.0.1");
