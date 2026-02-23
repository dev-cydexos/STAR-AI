const authGate = document.getElementById("authGate");
const authForm = document.getElementById("authForm");
const appShell = document.getElementById("appShell");
const nameInput = document.getElementById("nameInput");
const apiKeyInput = document.getElementById("apiKeyInput");

const modelBadge = document.getElementById("modelBadge");
const statusText = document.getElementById("statusText");

const newChatBtn = document.getElementById("newChatBtn");
const chatList = document.getElementById("chatList");
const chatTitle = document.getElementById("chatTitle");
const renameBtn = document.getElementById("renameBtn");
const messagesEl = document.getElementById("messages");
const composer = document.getElementById("composer");
const messageInput = document.getElementById("messageInput");
const sendBtn = document.getElementById("sendBtn");
const template = document.getElementById("messageTemplate");

const imageInput = document.getElementById("imageInput");
const attachmentPreview = document.getElementById("attachmentPreview");
const attachmentImage = document.getElementById("attachmentImage");
const attachmentName = document.getElementById("attachmentName");
const removeAttachmentBtn = document.getElementById("removeAttachmentBtn");

const profileBtn = document.getElementById("profileBtn");
const profileInitial = document.getElementById("profileInitial");
const profileName = document.getElementById("profileName");
const settingsPanel = document.getElementById("settingsPanel");
const closeSettingsBtn = document.getElementById("closeSettingsBtn");
const apiKeyMasked = document.getElementById("apiKeyMasked");
const changeApiKeyBtn = document.getElementById("changeApiKeyBtn");

const SELECTED_CHAT_KEY = "star_ai_selected_chat";
const LOCAL_CHATS_KEY = "star_ai_local_chats_v3";
const PROFILE_KEY = "star_ai_profile_v2";
const SETTINGS_KEY = "star_ai_settings_v1";

const LOCAL_CONTEXT_LIMIT = 16;
const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const DEFAULT_VISION_MODEL = "nvidia/nemotron-nano-12b-v2-vl:free";
const CLIENT_REQUEST_TIMEOUT_MS = 45000;
const MODEL_ALIASES = {
  "star-default": "arcee-ai/trinity-large-preview:free",
};
const VISION_FALLBACK_MODELS = [
  DEFAULT_VISION_MODEL,
  "google/gemma-3-12b-it:free",
  "google/gemma-3-27b-it:free",
];
const STAR_SYSTEM_PROMPT = [
  "You are STAR AI.",
  "Always identify yourself as STAR AI.",
  "Never claim to be another model or assistant.",
  "Be concise, friendly, and useful.",
].join(" ");

const state = {
  mode: "server",
  chats: [],
  activeChatId: null,
  currentMessages: [],
  loading: false,
  profile: { name: "", apiKey: "" },
  settings: { theme: "dark", font: "classic" },
  modelName: "STAR default",
  modelId: MODEL_ALIASES["star-default"],
  visionModel: DEFAULT_VISION_MODEL,
  pendingAttachment: null,
};

function nowIso() {
  return new Date().toISOString();
}

function sanitizeText(value) {
  return typeof value === "string" ? value.trim() : "";
}

function escapeHtml(text) {
  const src = typeof text === "string" ? text : String(text || "");
  return src
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/\"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

function generateId() {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function resolveModel(modelName) {
  const requested = sanitizeText(modelName || "star-default").toLowerCase();
  const resolved = MODEL_ALIASES[requested] || requested;
  const displayName = requested === "star-default" ? "STAR default" : requested;
  return { requested, resolved, displayName };
}

function isValidName(name) {
  const value = sanitizeText(name);
  if (value.length < 2 || value.length > 32) return false;
  try {
    return /\p{L}/u.test(value);
  } catch {
    return /[A-Za-zА-Яа-яЁё]/.test(value);
  }
}

function isValidOpenRouterKey(key) {
  const value = sanitizeText(key);
  return /^sk-or-v1-[A-Za-z0-9_-]{24,}$/.test(value);
}

function isSafeImageDataUrl(value) {
  const text = sanitizeText(value);
  if (!text) return false;
  return /^data:image\/(png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(text);
}

function maskKey(key) {
  const value = sanitizeText(key);
  if (!value) return "Не задан";
  if (value.length <= 16) return `${value.slice(0, 4)}***${value.slice(-2)}`;
  return `${value.slice(0, 10)}...${value.slice(-6)}`;
}

function setStatus(text) {
  statusText.textContent = text;
}

function setComposerEnabled(enabled) {
  messageInput.disabled = !enabled;
  sendBtn.disabled = !enabled || state.loading;
  renameBtn.disabled = !enabled || state.loading;
  imageInput.disabled = !enabled || state.loading;
  removeAttachmentBtn.disabled = !enabled || state.loading;
}

function buildTitleFromMessage(message) {
  const text = sanitizeText(message).replace(/\s+/g, " ");
  if (!text) return "Image analysis";
  return text.slice(0, 50);
}

function sortChats(chats) {
  return [...chats].sort((a, b) => (b.updatedAt || "").localeCompare(a.updatedAt || ""));
}

function saveProfile() {
  localStorage.setItem(PROFILE_KEY, JSON.stringify(state.profile));
}

function loadProfile() {
  try {
    const parsed = JSON.parse(localStorage.getItem(PROFILE_KEY) || "{}");
    return {
      name: sanitizeText(parsed.name || ""),
      apiKey: sanitizeText(parsed.apiKey || ""),
    };
  } catch {
    return { name: "", apiKey: "" };
  }
}

function saveSettings() {
  localStorage.setItem(SETTINGS_KEY, JSON.stringify(state.settings));
}

function loadSettings() {
  try {
    const parsed = JSON.parse(localStorage.getItem(SETTINGS_KEY) || "{}");
    return {
      theme: parsed.theme === "light" ? "light" : "dark",
      font: ["classic", "anime", "minecraft"].includes(parsed.font) ? parsed.font : "classic",
    };
  } catch {
    return { theme: "dark", font: "classic" };
  }
}

function applySettings() {
  document.body.dataset.theme = state.settings.theme;
  document.body.dataset.font = state.settings.font;

  document.querySelectorAll("[data-theme-option]").forEach((node) => {
    node.classList.toggle("active", node.dataset.themeOption === state.settings.theme);
  });
  document.querySelectorAll("[data-font-option]").forEach((node) => {
    node.classList.toggle("active", node.dataset.fontOption === state.settings.font);
  });
}

function readLocalChats() {
  try {
    const parsed = JSON.parse(localStorage.getItem(LOCAL_CHATS_KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeLocalChats(chats) {
  localStorage.setItem(LOCAL_CHATS_KEY, JSON.stringify(chats));
}

function mapLocalList(chat) {
  return {
    id: chat.id,
    title: chat.title,
    createdAt: chat.createdAt,
    updatedAt: chat.updatedAt,
    messageCount: Array.isArray(chat.messages) ? chat.messages.length : 0,
  };
}

function syncLocalChatsToState() {
  state.chats = sortChats(readLocalChats().map(mapLocalList));
}

function updateChatInList(item) {
  const idx = state.chats.findIndex((chat) => chat.id === item.id);
  if (idx >= 0) {
    state.chats[idx] = item;
  } else {
    state.chats.unshift(item);
  }
  state.chats = sortChats(state.chats);
}

function clearPendingAttachment() {
  state.pendingAttachment = null;
  imageInput.value = "";
  attachmentPreview.classList.add("hidden");
  attachmentImage.removeAttribute("src");
  attachmentName.textContent = "image";
}

function setPendingAttachment(fileName, dataUrl, size) {
  state.pendingAttachment = { fileName, dataUrl, size };
  attachmentPreview.classList.remove("hidden");
  attachmentImage.src = dataUrl;
  attachmentName.textContent = `${fileName} · ${Math.round(size / 1024)} KB`;
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Не удалось прочитать файл"));
    reader.readAsDataURL(file);
  });
}

async function api(path, options = {}) {
  const response = await fetch(path, {
    headers: { "Content-Type": "application/json" },
    ...options,
  });

  if (!response.ok) {
    let errorText = `HTTP ${response.status}`;
    try {
      const payload = await response.json();
      errorText = payload.error || payload.message || errorText;
    } catch {
      // ignore parse error
    }
    throw new Error(errorText);
  }

  if (response.status === 204) return null;
  return response.json();
}

async function detectMode() {
  try {
    const health = await api("/api/health");
    state.mode = "server";
    state.modelName = health.model || "STAR default";
    state.modelId = health.modelId || MODEL_ALIASES["star-default"];
    state.visionModel = sanitizeText(health.visionModel || DEFAULT_VISION_MODEL);
  } catch {
    state.mode = "client";
    const fallback = resolveModel("star-default");
    state.modelName = fallback.displayName;
    state.modelId = fallback.resolved;
    state.visionModel = DEFAULT_VISION_MODEL;
  }
  modelBadge.textContent = `Model: ${state.modelName}`;
}

function renderChatList() {
  chatList.innerHTML = "";
  if (!state.chats.length) {
    chatList.innerHTML = '<p class="empty">Пока нет чатов</p>';
    return;
  }

  for (const chat of state.chats) {
    const row = document.createElement("div");
    row.className = `chat-item ${chat.id === state.activeChatId ? "active" : ""}`;

    const openBtn = document.createElement("button");
    openBtn.className = "chat-name";
    openBtn.type = "button";
    openBtn.textContent = chat.title || "New chat";
    openBtn.addEventListener("click", () => {
      openChat(chat.id).catch((error) => alert(error.message));
    });

    const delBtn = document.createElement("button");
    delBtn.className = "delete-chat";
    delBtn.type = "button";
    delBtn.title = "Удалить чат";
    delBtn.textContent = "x";
    delBtn.addEventListener("click", (event) => {
      event.stopPropagation();
      deleteChat(chat.id).catch((error) => alert(error.message));
    });

    row.append(openBtn, delBtn);
    chatList.appendChild(row);
  }
}

function renderMessages(messages) {
  messagesEl.innerHTML = "";
  if (!messages.length) {
    messagesEl.innerHTML = '<p class="empty">Новый диалог. Можно отправлять и текст, и фото.</p>';
    return;
  }

  for (const msg of messages) {
    const node = template.content.firstElementChild.cloneNode(true);
    node.classList.add(msg.role);
    if (msg.pending) node.classList.add("pending");

    const roleText = msg.role === "assistant" ? "STAR AI" : state.profile.name || "You";
    node.querySelector(".message-role").textContent = roleText;

    const contentEl = node.querySelector(".message-content");
    if (isSafeImageDataUrl(msg.imageDataUrl)) {
      const image = document.createElement("img");
      image.className = "message-image";
      image.src = msg.imageDataUrl;
      image.alt = "uploaded image";
      contentEl.parentElement.insertBefore(image, contentEl);
    }

    contentEl.innerHTML = escapeHtml(msg.content || "");
    messagesEl.appendChild(node);
  }

  messagesEl.scrollTop = messagesEl.scrollHeight;
}

function replacePendingMessage(text) {
  const idx = state.currentMessages.findIndex((msg) => msg.pending);
  const message = {
    id: generateId(),
    role: "assistant",
    content: text,
    createdAt: nowIso(),
  };
  if (idx >= 0) {
    state.currentMessages[idx] = message;
  } else {
    state.currentMessages.push(message);
  }
}

function persistLocalActiveChat() {
  const all = readLocalChats();
  const chat = all.find((item) => item.id === state.activeChatId);
  if (!chat) return;

  chat.messages = state.currentMessages.filter((msg) => !msg.pending);
  chat.updatedAt = nowIso();
  if (chat.title === "New chat" || chat.title === "Image analysis") {
    const firstUser = chat.messages.find((msg) => msg.role === "user");
    if (firstUser) {
      chat.title = firstUser.content ? buildTitleFromMessage(firstUser.content) : "Image analysis";
    }
  }

  writeLocalChats(all);
  syncLocalChatsToState();
  renderChatList();
  chatTitle.textContent = chat.title;
}

function toClientModelMessage(msg) {
  const text = sanitizeText(msg.content);
  if (msg.role === "user" && isSafeImageDataUrl(msg.imageDataUrl)) {
    return {
      role: "user",
      content: [
        { type: "text", text: text || "Опиши изображение" },
        { type: "image_url", image_url: { url: msg.imageDataUrl } },
      ],
    };
  }
  return { role: msg.role, content: text };
}

function extractAssistantText(content) {
  if (typeof content === "string") return sanitizeText(content);
  if (Array.isArray(content)) {
    return sanitizeText(
      content
        .filter((part) => part && part.type === "text" && typeof part.text === "string")
        .map((part) => part.text)
        .join("\n"),
    );
  }
  return "";
}

function uniqueModels(items) {
  const seen = new Set();
  const out = [];
  for (const item of items) {
    const model = sanitizeText(item);
    if (!model || seen.has(model)) continue;
    seen.add(model);
    out.push(model);
  }
  return out;
}

async function requestClientCompletion(messages) {
  const key = sanitizeText(state.profile.apiKey);
  if (!isValidOpenRouterKey(key)) {
    throw new Error("Неверный OpenRouter API key");
  }

  const payloadMessages = messages
    .filter((msg) => !msg.pending && (msg.role === "user" || msg.role === "assistant"))
    .slice(-LOCAL_CONTEXT_LIMIT)
    .map(toClientModelMessage);

  const usingVision = payloadMessages.some(
    (msg) => Array.isArray(msg.content) && msg.content.some((part) => part.type === "image_url"),
  );
  const modelCandidates = usingVision
    ? uniqueModels([state.visionModel, ...VISION_FALLBACK_MODELS])
    : [state.modelId];
  const perAttemptTimeoutMs = Math.max(
    12000,
    Math.floor(CLIENT_REQUEST_TIMEOUT_MS / modelCandidates.length),
  );

  let lastError = "Пустой ответ от модели";

  for (const model of modelCandidates) {
    const abortController = new AbortController();
    const timeoutId = setTimeout(() => abortController.abort(), perAttemptTimeoutMs);
    let response;

    try {
      response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${key}`,
          "Content-Type": "application/json",
          "X-Title": "STAR AI",
        },
        signal: abortController.signal,
        body: JSON.stringify({
          model,
          temperature: 0.2,
          max_tokens: 500,
          messages: [
            {
              role: "system",
              content: `${STAR_SYSTEM_PROMPT} User name: ${state.profile.name}.`,
            },
            ...payloadMessages,
          ],
        }),
      });
    } catch (error) {
      clearTimeout(timeoutId);
      lastError = error?.name === "AbortError" ? "Таймаут запроса к модели" : error.message;
      continue;
    }
    clearTimeout(timeoutId);

    let payload = {};
    try {
      payload = await response.json();
    } catch {
      payload = {};
    }

    if (!response.ok) {
      lastError = payload?.error?.message || payload?.message || `OpenRouter error: HTTP ${response.status}`;
      continue;
    }

    const answer = extractAssistantText(payload?.choices?.[0]?.message?.content);
    if (!answer) {
      lastError = "Пустой ответ от модели";
      continue;
    }

    return answer;
  }

  if (usingVision) {
    throw new Error("Не удалось распознать фото. Попробуй другое изображение или повтори позже.");
  }
  throw new Error(lastError || "Не удалось получить ответ от модели");
}

async function loadChats() {
  if (state.mode === "server") {
    const data = await api("/api/chats");
    state.chats = sortChats(data.chats || []);
    if (!state.chats.length) {
      const created = await api("/api/chats", { method: "POST", body: JSON.stringify({}) });
      state.chats = [created.chat];
    }
  } else {
    syncLocalChatsToState();
    if (!state.chats.length) {
      await createChat();
      return;
    }
  }

  const stored = localStorage.getItem(SELECTED_CHAT_KEY);
  const firstId = state.chats.find((chat) => chat.id === stored)?.id || state.chats[0]?.id;
  state.activeChatId = firstId || null;
  renderChatList();

  if (state.activeChatId) {
    await openChat(state.activeChatId);
  }
}

async function openChat(id) {
  state.activeChatId = id;
  localStorage.setItem(SELECTED_CHAT_KEY, id);
  renderChatList();
  setComposerEnabled(true);
  clearPendingAttachment();

  if (state.mode === "server") {
    const data = await api(`/api/chats/${id}`);
    chatTitle.textContent = data.chat.title || "New chat";
    state.currentMessages = Array.isArray(data.messages) ? data.messages : [];
  } else {
    const all = readLocalChats();
    const chat = all.find((item) => item.id === id);
    if (!chat) throw new Error("Chat not found");
    chatTitle.textContent = chat.title || "New chat";
    state.currentMessages = Array.isArray(chat.messages) ? chat.messages : [];
  }

  renderMessages(state.currentMessages);
  setStatus("Готово");
}

async function createChat() {
  if (state.mode === "server") {
    const data = await api("/api/chats", { method: "POST", body: JSON.stringify({}) });
    state.activeChatId = data.chat.id;
    updateChatInList(data.chat);
    localStorage.setItem(SELECTED_CHAT_KEY, state.activeChatId);
    renderChatList();
    chatTitle.textContent = data.chat.title;
    state.currentMessages = [];
    renderMessages([]);
    clearPendingAttachment();
    setStatus("Новый чат создан");
    return;
  }

  const all = readLocalChats();
  const ts = nowIso();
  const chat = {
    id: generateId(),
    title: "New chat",
    createdAt: ts,
    updatedAt: ts,
    messages: [],
  };
  all.push(chat);
  writeLocalChats(all);
  syncLocalChatsToState();

  state.activeChatId = chat.id;
  localStorage.setItem(SELECTED_CHAT_KEY, state.activeChatId);
  renderChatList();
  chatTitle.textContent = chat.title;
  state.currentMessages = [];
  renderMessages([]);
  clearPendingAttachment();
  setStatus("Новый чат создан");
}

async function deleteChat(id) {
  if (!confirm("Удалить этот чат?")) return;

  if (state.mode === "server") {
    await api(`/api/chats/${id}`, { method: "DELETE" });
    state.chats = state.chats.filter((chat) => chat.id !== id);
  } else {
    const all = readLocalChats().filter((chat) => chat.id !== id);
    writeLocalChats(all);
    syncLocalChatsToState();
  }

  if (!state.chats.length) {
    await createChat();
    return;
  }

  if (state.activeChatId === id) {
    state.activeChatId = state.chats[0].id;
  }

  localStorage.setItem(SELECTED_CHAT_KEY, state.activeChatId);
  renderChatList();
  await openChat(state.activeChatId);
}

async function renameActiveChat() {
  if (!state.activeChatId) return;

  const current = state.chats.find((chat) => chat.id === state.activeChatId);
  const title = prompt("Новое название чата:", current?.title || "New chat");
  if (title === null) return;

  const cleanTitle = sanitizeText(title);
  if (!cleanTitle) return;

  if (state.mode === "server") {
    const data = await api(`/api/chats/${state.activeChatId}`, {
      method: "PATCH",
      body: JSON.stringify({ title: cleanTitle }),
    });
    updateChatInList(data.chat);
    chatTitle.textContent = data.chat.title;
    renderChatList();
    return;
  }

  const all = readLocalChats();
  const chat = all.find((item) => item.id === state.activeChatId);
  if (!chat) return;

  chat.title = cleanTitle.slice(0, 80);
  chat.updatedAt = nowIso();
  writeLocalChats(all);
  syncLocalChatsToState();
  renderChatList();
  chatTitle.textContent = chat.title;
}

async function sendMessage(rawText) {
  if (!state.activeChatId || state.loading) return;

  const text = sanitizeText(rawText);
  const imageDataUrl = state.pendingAttachment?.dataUrl || null;

  if (!text && !imageDataUrl) return;

  state.loading = true;
  setComposerEnabled(true);
  setStatus(imageDataUrl ? "STAR AI анализирует фото..." : "STAR AI печатает...");

  const userMessage = {
    id: generateId(),
    role: "user",
    content: text || "Опиши изображение",
    imageDataUrl,
    createdAt: nowIso(),
  };

  state.currentMessages.push(userMessage);
  state.currentMessages.push({
    id: "pending",
    role: "assistant",
    content: "Печатает",
    createdAt: nowIso(),
    pending: true,
  });

  clearPendingAttachment();
  renderMessages(state.currentMessages);

  try {
    if (state.mode === "server") {
      const data = await api(`/api/chats/${state.activeChatId}/messages`, {
        method: "POST",
        body: JSON.stringify({
          message: text,
          userName: state.profile.name,
          apiKey: state.profile.apiKey,
          imageDataUrl,
        }),
      });

      replacePendingMessage(data.assistantMessage?.content || "");
      renderMessages(state.currentMessages);

      if (data.chat) {
        updateChatInList(data.chat);
        chatTitle.textContent = data.chat.title || "New chat";
        renderChatList();
      }
    } else {
      const answer = await requestClientCompletion(state.currentMessages);
      replacePendingMessage(answer);
      renderMessages(state.currentMessages);
      persistLocalActiveChat();
    }

    setStatus("Готово");
  } catch (error) {
    replacePendingMessage(`Ошибка: ${error.message}`);
    renderMessages(state.currentMessages);
    setStatus("Ошибка ответа");
  } finally {
    state.loading = false;
    setComposerEnabled(true);
  }
}

function openSettings() {
  settingsPanel.classList.remove("hidden");
}

function closeSettings() {
  settingsPanel.classList.add("hidden");
}

function updateProfileUi() {
  const first = (state.profile.name || "S").charAt(0).toUpperCase();
  profileInitial.textContent = first;
  profileName.textContent = `${state.profile.name || "User"} · STAR AI`;
  apiKeyMasked.textContent = maskKey(state.profile.apiKey);
}

async function startApp() {
  authGate.classList.add("hidden");
  appShell.classList.remove("hidden");

  try {
    setComposerEnabled(false);
    await detectMode();
    await loadChats();
    setStatus("Готово");
  } catch (error) {
    messagesEl.innerHTML = `<p class=\"empty\">Ошибка запуска: ${escapeHtml(error.message)}</p>`;
    setStatus("Ошибка запуска");
  }
}

function bindUiEvents() {
  authForm.addEventListener("submit", async (event) => {
    event.preventDefault();

    const name = sanitizeText(nameInput.value).slice(0, 32);
    const apiKey = sanitizeText(apiKeyInput.value);

    if (!isValidName(name)) {
      alert("Имя: минимум 2 символа и хотя бы одна буква");
      return;
    }
    if (!isValidOpenRouterKey(apiKey)) {
      alert("Неверный OpenRouter API key. Формат: sk-or-v1-...");
      return;
    }

    state.profile = { name, apiKey };
    saveProfile();
    updateProfileUi();
    await startApp();
  });

  newChatBtn.addEventListener("click", () => {
    createChat().catch((error) => alert(error.message));
  });

  renameBtn.addEventListener("click", () => {
    renameActiveChat().catch((error) => alert(error.message));
  });

  composer.addEventListener("submit", (event) => {
    event.preventDefault();
    const text = messageInput.value;
    messageInput.value = "";
    messageInput.style.height = "58px";
    sendMessage(text);
  });

  messageInput.addEventListener("input", () => {
    messageInput.style.height = "58px";
    messageInput.style.height = `${Math.min(messageInput.scrollHeight, 150)}px`;
  });

  imageInput.addEventListener("change", async () => {
    const file = imageInput.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      alert("Можно загружать только изображения");
      clearPendingAttachment();
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      alert("Файл слишком большой. Максимум 5 MB");
      clearPendingAttachment();
      return;
    }

    try {
      const dataUrl = await readFileAsDataUrl(file);
      if (!isSafeImageDataUrl(dataUrl)) {
        alert("Неподдерживаемый формат изображения");
        clearPendingAttachment();
        return;
      }
      setPendingAttachment(file.name, dataUrl, file.size);
      setStatus("Фото прикреплено");
    } catch (error) {
      alert(error.message);
      clearPendingAttachment();
    }
  });

  removeAttachmentBtn.addEventListener("click", () => {
    clearPendingAttachment();
    setStatus("Фото удалено");
  });

  profileBtn.addEventListener("click", () => {
    settingsPanel.classList.contains("hidden") ? openSettings() : closeSettings();
  });

  closeSettingsBtn.addEventListener("click", closeSettings);

  changeApiKeyBtn.addEventListener("click", () => {
    const next = prompt("Новый OpenRouter API key:", state.profile.apiKey || "");
    if (next === null) return;
    const cleaned = sanitizeText(next);
    if (!isValidOpenRouterKey(cleaned)) {
      alert("Неверный формат ключа. Нужен sk-or-v1-...");
      return;
    }
    state.profile.apiKey = cleaned;
    saveProfile();
    apiKeyInput.value = cleaned;
    updateProfileUi();
    setStatus("API key обновлен");
  });

  document.querySelectorAll("[data-theme-option]").forEach((node) => {
    node.addEventListener("click", () => {
      state.settings.theme = node.dataset.themeOption === "light" ? "light" : "dark";
      applySettings();
      saveSettings();
    });
  });

  document.querySelectorAll("[data-font-option]").forEach((node) => {
    node.addEventListener("click", () => {
      const value = node.dataset.fontOption;
      state.settings.font = ["classic", "anime", "minecraft"].includes(value)
        ? value
        : "classic";
      applySettings();
      saveSettings();
    });
  });

  document.addEventListener("click", (event) => {
    if (settingsPanel.classList.contains("hidden")) return;
    if (settingsPanel.contains(event.target)) return;
    if (profileBtn.contains(event.target)) return;
    closeSettings();
  });
}

function init() {
  state.settings = loadSettings();
  applySettings();

  state.profile = loadProfile();
  nameInput.value = state.profile.name;
  apiKeyInput.value = state.profile.apiKey;
  updateProfileUi();

  clearPendingAttachment();
  bindUiEvents();

  if (isValidName(state.profile.name) && isValidOpenRouterKey(state.profile.apiKey)) {
    startApp();
  }
}

init();
