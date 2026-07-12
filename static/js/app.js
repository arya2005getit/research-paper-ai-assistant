/**
 * Research Paper Assistant — Frontend Logic
 * Handles: chat, tool forms, projects, dark mode, session persistence
 */

/* ──────────────────────────────────────────
   THEME (dark / light)
─────────────────────────────────────────── */
const THEME_KEY = "rpa_theme";

function applyTheme(theme) {
  document.documentElement.setAttribute("data-bs-theme", theme);
  const icon = document.getElementById("themeIcon");
  if (icon) {
    icon.className = theme === "dark" ? "bi bi-sun-fill" : "bi bi-moon-stars-fill";
  }
  localStorage.setItem(THEME_KEY, theme);
}

function getTheme() {
  return localStorage.getItem(THEME_KEY) ||
    (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light");
}

document.addEventListener("DOMContentLoaded", () => {
  applyTheme(getTheme());

  document.getElementById("themeToggle")?.addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-bs-theme") || "light";
    applyTheme(current === "dark" ? "light" : "dark");
  });
});

/* ──────────────────────────────────────────
   NAVIGATION TABS
─────────────────────────────────────────── */
function showTab(tabId) {
  document.querySelectorAll(".tab-content").forEach(el => el.classList.add("d-none"));
  document.querySelectorAll(".nav-tab-link").forEach(el => el.classList.remove("active"));
  const panel = document.getElementById(`tab-${tabId}`);
  if (panel) { panel.classList.remove("d-none"); panel.classList.add("fade-in"); }
  document.querySelectorAll(`.nav-tab-link[data-tab="${tabId}"]`)
    .forEach(el => el.classList.add("active"));
}

document.addEventListener("DOMContentLoaded", () => {
  document.querySelectorAll(".nav-tab-link").forEach(link => {
    link.addEventListener("click", e => {
      e.preventDefault();
      showTab(link.dataset.tab);
    });
  });
  showTab("chat");
});

/* ──────────────────────────────────────────
   TOAST NOTIFICATIONS
─────────────────────────────────────────── */
function showToast(message, type = "success", duration = 3500) {
  const container = document.getElementById("toastContainer");
  if (!container) return;
  const id = `toast-${Date.now()}`;
  const icon = { success: "bi-check-circle-fill", danger: "bi-x-circle-fill",
                 warning: "bi-exclamation-triangle-fill", info: "bi-info-circle-fill" }[type] || "bi-bell-fill";
  const html = `
    <div id="${id}" class="toast align-items-center text-white bg-${type} border-0" role="alert" aria-live="polite">
      <div class="d-flex align-items-center gap-2 p-3">
        <i class="bi ${icon} flex-shrink-0"></i>
        <div class="flex-grow-1">${message}</div>
        <button type="button" class="btn-close btn-close-white ms-2" data-bs-dismiss="toast"></button>
      </div>
    </div>`;
  container.insertAdjacentHTML("beforeend", html);
  const el = document.getElementById(id);
  const toast = new bootstrap.Toast(el, { delay: duration });
  toast.show();
  el.addEventListener("hidden.bs.toast", () => el.remove());
}

/* ──────────────────────────────────────────
   API HELPER
─────────────────────────────────────────── */
const FLASK_LOCAL_URL = "http://localhost:5000";

function assertFlaskOrigin() {
  const host = window.location.hostname;
  const isLocalHost = host === "localhost" || host === "127.0.0.1" || host === "";
  const isWrongLocalOrigin = window.location.protocol === "file:" ||
    (isLocalHost && window.location.port !== "5000");

  if (isWrongLocalOrigin) {
    throw new Error(
      `This page is running from ${window.location.href}, so /api/chat is being sent to the wrong server. Open ${FLASK_LOCAL_URL} instead.`
    );
  }
}

async function apiPost(endpoint, payload) {
  assertFlaskOrigin();

  let response;
  try {
    response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch {
    throw new Error("Cannot reach the Flask server. Make sure the app is running, then try again.");
  }

  const body = await response.text();
  let data = {};
  if (body.trim()) {
    try {
      data = JSON.parse(body);
    } catch {
      const preview = body.replace(/\s+/g, " ").trim().slice(0, 160);
      throw new Error(
        `Server returned a non-JSON response (HTTP ${response.status}). ${preview || "Check the Flask terminal for details."}`
      );
    }
  }

  if (!response.ok || data.status === "error") {
    const url = new URL(endpoint, window.location.href).href;
    throw new Error(data.message || `Server returned HTTP ${response.status} for POST ${url}. Check the Flask terminal for details.`);
  }
  return data;
}

/* ──────────────────────────────────────────
   HEALTH CHECK
─────────────────────────────────────────── */
async function checkHealth() {
  const dot  = document.getElementById("statusDot");
  const text = document.getElementById("statusText");
  try {
    assertFlaskOrigin();
    const res = await fetch("/health");
    const data = await res.json();
    if (data.status === "ok") {
      dot.className  = "status-dot ok";
      text.textContent = "Connected";
    } else {
      dot.className  = "status-dot warn";
      text.textContent = "Config issue";
      showToast(
        `⚠️ Missing env vars: ${data.missing_env.join(", ")}. Check your .env file.`,
        "warning", 7000
      );
    }
  } catch {
    dot.className  = "status-dot error";
    text.textContent = "Offline";
  }
}

document.addEventListener("DOMContentLoaded", checkHealth);

/* ──────────────────────────────────────────
   CHAT
─────────────────────────────────────────── */
const MAX_HISTORY = 30;
let chatHistory = [];

function renderMarkdown(text) {
  if (typeof marked === "undefined") return text.replace(/\n/g, "<br>");
  return marked.parse(String(text));
}

function appendMessage(role, content) {
  const container = document.getElementById("chatMessages");
  if (!container) return;

  const div = document.createElement("div");
  div.className = role === "user" ? "message user-message" : "message assistant-message";

  if (role === "user") {
    div.innerHTML = `
      <div>
        <div class="msg-bubble">${escapeHtml(content)}</div>
        <div class="msg-time text-muted small mt-1">You</div>
      </div>`;
  } else {
    div.innerHTML = `
      <div class="msg-bubble">${renderMarkdown(content)}</div>
      <div class="msg-time text-muted small mt-1">ResearchMind</div>`;
  }

  container.appendChild(div);
  container.scrollTop = container.scrollHeight;
}

function showTyping() {
  const container = document.getElementById("chatMessages");
  const div = document.createElement("div");
  div.className = "message assistant-message";
  div.id = "typingIndicator";
  div.innerHTML = `
    <div class="msg-bubble">
      <div class="typing-indicator">
        <div class="typing-dot"></div>
        <div class="typing-dot"></div>
        <div class="typing-dot"></div>
      </div>
    </div>`;
  container.appendChild(div);
  container.scrollTop = container.scrollHeight;
}

function hideTyping() {
  document.getElementById("typingIndicator")?.remove();
}

function escapeHtml(str) {
  return str.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;")
            .replace(/"/g,"&quot;").replace(/'/g,"&#039;");
}

async function sendMessage() {
  const input = document.getElementById("chatInput");
  const sendBtn = document.getElementById("sendBtn");
  const message = (input?.value || "").trim();
  if (!message) return;

  appendMessage("user", message);
  chatHistory.push({ role: "user", content: message });
  if (chatHistory.length > MAX_HISTORY) chatHistory = chatHistory.slice(-MAX_HISTORY);

  input.value = "";
  updateCharCount();
  sendBtn.disabled = true;
  showTyping();

  try {
    const data = await apiPost("/api/chat", {
      message,
      history: chatHistory.slice(-12),
    });
    hideTyping();
    const reply = data.result || "I'm sorry, I couldn't generate a response. Please try again.";
    appendMessage("assistant", reply);
    chatHistory.push({ role: "assistant", content: reply });
    if (chatHistory.length > MAX_HISTORY) chatHistory = chatHistory.slice(-MAX_HISTORY);
  } catch (err) {
    hideTyping();
    const isLimitError = /429|rate limit|usage limit|concurrent request/i.test(err.message);
    const isMethodError = /405|method .*not allowed/i.test(err.message);
    const nextStep = isLimitError
      ? "Wait for active requests to finish, then try again. If it keeps happening, reduce simultaneous requests or check your IBM watsonx.ai plan/model limits."
      : isMethodError
        ? "Refresh the page with Ctrl+F5 so the browser loads the latest app code, then try again."
      : "Please check your API configuration or try again.";
    appendMessage("assistant", `❌ **Error:** ${err.message}\n\n${nextStep}`);
    showToast(err.message, "danger");
  } finally {
    sendBtn.disabled = false;
    input.focus();
  }
}

function updateCharCount() {
  const input = document.getElementById("chatInput");
  const counter = document.getElementById("charCount");
  if (!input || !counter) return;
  const len = input.value.length;
  counter.textContent = `${len} / 4000`;
  counter.style.color = len > 3800 ? "var(--bs-danger)" : "";
}

document.addEventListener("DOMContentLoaded", () => {
  const input   = document.getElementById("chatInput");
  const sendBtn = document.getElementById("sendBtn");

  input?.addEventListener("input", updateCharCount);
  input?.addEventListener("keydown", e => {
    if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); }
  });
  sendBtn?.addEventListener("click", sendMessage);

  document.getElementById("clearChatBtn")?.addEventListener("click", () => {
    chatHistory = [];
    const msgs = document.getElementById("chatMessages");
    if (msgs) msgs.innerHTML = "";
    appendMessage("assistant",
      "Chat cleared. How can I help with your research today?");
  });

  // Quick prompts
  document.getElementById("quickPrompts")?.addEventListener("click", e => {
    const btn = e.target.closest(".quick-prompt-btn");
    if (btn && btn.dataset.prompt) {
      const input = document.getElementById("chatInput");
      if (input) { input.value = btn.dataset.prompt; updateCharCount(); sendMessage(); }
    }
  });
});

/* ──────────────────────────────────────────
   TOOLS  — form definitions
─────────────────────────────────────────── */
const TOOL_CONFIGS = {
  outline: {
    title: "📋 Paper Outline Generator",
    endpoint: "/api/outline",
    fields: [
      { id: "topic",      label: "Research Topic *", type: "textarea", rows: 3,
        placeholder: "e.g. The impact of large language models on scientific research productivity" },
      { id: "paper_type", label: "Paper Type", type: "select",
        options: ["research paper","literature review","thesis","dissertation","conference paper","technical report"] },
      { id: "domain",     label: "Research Domain", type: "select",
        options: ["Computer Science & AI","Biomedical & Life Sciences","Social Sciences & Psychology",
                  "Engineering & Technology","Physics & Mathematics","Economics & Business",
                  "Humanities & Arts","Environmental Science","Law & Political Science","Education & Pedagogy"] },
    ],
    requiredField: "topic",
    btnLabel: "Generate Outline",
    btnClass: "btn-primary",
  },
  abstract: {
    title: "📄 Abstract Generator",
    endpoint: "/api/abstract",
    fields: [
      { id: "content",  label: "Paper Summary / Key Points *", type: "textarea", rows: 5,
        placeholder: "Paste your paper content, key findings, or a summary of what your paper covers…" },
      { id: "keywords", label: "Keyword Hints (optional)", type: "input",
        placeholder: "e.g. neural networks, transfer learning, medical imaging" },
    ],
    requiredField: "content",
    btnLabel: "Generate Abstract",
    btnClass: "btn-success",
  },
  litreview: {
    title: "📚 Literature Review Assistant",
    endpoint: "/api/literature-review",
    fields: [
      { id: "topic", label: "Research Topic *", type: "textarea", rows: 3,
        placeholder: "e.g. Federated learning for privacy-preserving healthcare data analysis" },
      { id: "scope", label: "Scope", type: "select",
        options: ["broad","narrow","systematic","scoping","narrative"] },
    ],
    requiredField: "topic",
    btnLabel: "Generate Review Plan",
    btnClass: "btn-info",
  },
  gapfinder: {
    title: "🔍 Research Gap Finder",
    endpoint: "/api/research-gap",
    fields: [
      { id: "topic",   label: "Research Topic *", type: "textarea", rows: 3,
        placeholder: "e.g. Explainability in deep learning-based clinical decision support systems" },
      { id: "context", label: "What you already know (optional)", type: "textarea", rows: 3,
        placeholder: "Briefly describe existing work, papers you have read, or what is already known…" },
    ],
    requiredField: "topic",
    btnLabel: "Find Research Gaps",
    btnClass: "btn-warning",
  },
  summarizer: {
    title: "📝 Paper Summarizer",
    endpoint: "/api/summarize",
    fields: [
      { id: "text",  label: "Paste Academic Text *", type: "textarea", rows: 8,
        placeholder: "Paste the full abstract, introduction, or any section of the paper here (up to ~12,000 characters)…" },
      { id: "style", label: "Summary Style", type: "select",
        options: ["structured","bullet","executive"] },
    ],
    requiredField: "text",
    btnLabel: "Summarize Paper",
    btnClass: "btn-danger",
  },
  keywords: {
    title: "🏷️ Keyword & Title Generator",
    endpoint: "/api/keywords",
    fields: [
      { id: "text", label: "Paper Abstract or Summary *", type: "textarea", rows: 5,
        placeholder: "Paste your abstract or a description of your paper's content here…" },
    ],
    requiredField: "text",
    btnLabel: "Generate Keywords & Titles",
    btnClass: "btn-secondary",
  },
  citation: {
    title: "📖 Citation Formatter",
    endpoint: "/api/citation",
    fields: [
      { id: "source_info", label: "Source Details *", type: "textarea", rows: 4,
        placeholder: "e.g. Author: LeCun, Y., Bengio, Y., Hinton, G. | Year: 2015 | Title: Deep learning | Journal: Nature | Vol: 521 | Pages: 436-444 | DOI: 10.1038/nature14539" },
      { id: "style",       label: "Citation Style", type: "select",
        options: ["APA","MLA","IEEE","Chicago"] },
    ],
    requiredField: "source_info",
    btnLabel: "Format Citation",
    btnClass: "btn-primary",
  },
  introduction: {
    title: "✍️ Introduction Drafter",
    endpoint: "/api/introduction",
    fields: [
      { id: "topic",  label: "Research Topic *", type: "textarea", rows: 3,
        placeholder: "e.g. Quantum computing approaches to drug discovery and molecular simulation" },
      { id: "thesis", label: "Thesis Statement (optional)", type: "input",
        placeholder: "Your main argument or claim…" },
    ],
    requiredField: "topic",
    btnLabel: "Draft Introduction",
    btnClass: "btn-success",
  },
  conclusion: {
    title: "✅ Conclusion Refiner",
    endpoint: "/api/conclusion",
    fields: [
      { id: "content", label: "Key Findings / Paper Summary *", type: "textarea", rows: 5,
        placeholder: "Paste your paper's main findings, methodology, and results here…" },
    ],
    requiredField: "content",
    btnLabel: "Write Conclusion",
    btnClass: "btn-info",
  },
  methodology: {
    title: "🔬 Methodology Guide",
    endpoint: "/api/methodology",
    fields: [
      { id: "topic",    label: "Research Topic *", type: "textarea", rows: 3,
        placeholder: "e.g. Bias detection in automated hiring algorithms across demographic groups" },
      { id: "approach", label: "Research Approach", type: "select",
        options: ["mixed methods","qualitative","quantitative","experimental","case study",
                  "survey-based","computational","systematic review","action research"] },
    ],
    requiredField: "topic",
    btnLabel: "Get Methodology Guide",
    btnClass: "btn-warning",
  },
};

/* ── Render a tool form ── */
function renderToolForm(toolId) {
  const config = TOOL_CONFIGS[toolId];
  if (!config) return;

  const panel = document.getElementById("toolPanel");
  const title = document.getElementById("toolPanelTitle");
  const form  = document.getElementById("toolForm");
  const result = document.getElementById("toolResult");

  title.textContent = config.title;
  result.classList.add("d-none");

  let html = "";
  for (const field of config.fields) {
    html += `<div class="mb-3">`;
    html += `<label class="form-label" for="field-${field.id}">${field.label}</label>`;
    if (field.type === "textarea") {
      html += `<textarea class="form-control" id="field-${field.id}" rows="${field.rows || 3}" placeholder="${field.placeholder || ""}"></textarea>`;
    } else if (field.type === "select") {
      html += `<select class="form-select" id="field-${field.id}">`;
      for (const opt of field.options) {
        html += `<option value="${opt}">${opt.charAt(0).toUpperCase() + opt.slice(1)}</option>`;
      }
      html += `</select>`;
    } else {
      html += `<input type="text" class="form-control" id="field-${field.id}" placeholder="${field.placeholder || ""}">`;
    }
    html += `</div>`;
  }
  html += `<button class="btn ${config.btnClass} rounded-pill px-4" id="runToolBtn">
              <i class="bi bi-stars me-1"></i>${config.btnLabel}
           </button>`;

  form.innerHTML = html;
  panel.classList.remove("d-none");
  panel.scrollIntoView({ behavior: "smooth", block: "start" });

  document.getElementById("runToolBtn")?.addEventListener("click", () => runTool(toolId));
}

/* ── Execute a tool API call ── */
async function runTool(toolId) {
  const config = TOOL_CONFIGS[toolId];
  if (!config) return;

  const btn = document.getElementById("runToolBtn");
  const result = document.getElementById("toolResult");
  const resultContent = document.getElementById("resultContent");

  // Collect field values
  const payload = {};
  for (const field of config.fields) {
    const el = document.getElementById(`field-${field.id}`);
    payload[field.id] = el ? el.value.trim() : "";
  }

  // Validate required field
  if (!payload[config.requiredField]) {
    showToast("Please fill in the required field.", "warning");
    document.getElementById(`field-${config.requiredField}`)?.focus();
    return;
  }

  btn.classList.add("btn-loading");
  btn.disabled = true;
  result.classList.add("d-none");

  try {
    const data = await apiPost(config.endpoint, payload);
    resultContent.innerHTML = renderMarkdown(data.result || "No output generated.");
    result.classList.remove("d-none");
    result.classList.add("fade-in");
    result.scrollIntoView({ behavior: "smooth", block: "start" });
    showToast("Output generated successfully!", "success");
  } catch (err) {
    showToast(`Error: ${err.message}`, "danger", 6000);
  } finally {
    btn.classList.remove("btn-loading");
    btn.disabled = false;
  }
}

/* ── Tool open/close handlers ── */
document.addEventListener("DOMContentLoaded", () => {
  document.querySelectorAll(".open-tool-btn").forEach(btn => {
    btn.addEventListener("click", () => {
      showTab("tools");
      renderToolForm(btn.dataset.tool);
    });
  });

  document.getElementById("closeToolBtn")?.addEventListener("click", () => {
    document.getElementById("toolPanel")?.classList.add("d-none");
  });

  // Copy result
  document.getElementById("copyResultBtn")?.addEventListener("click", () => {
    const text = document.getElementById("resultContent")?.innerText || "";
    navigator.clipboard.writeText(text).then(() => showToast("Copied to clipboard!", "success"))
      .catch(() => showToast("Copy failed. Please select and copy manually.", "warning"));
  });

  // Save to project
  document.getElementById("saveToProjectBtn")?.addEventListener("click", () => {
    const projects = loadProjects();
    if (projects.length === 0) {
      showToast("Create a project first in the Projects tab.", "info");
      return;
    }
    const select = document.getElementById("saveProjectSelect");
    select.innerHTML = projects.map(p =>
      `<option value="${p.id}">${p.title}</option>`).join("");
    const modal = new bootstrap.Modal(document.getElementById("saveToProjectModal"));
    modal.show();
  });

  document.getElementById("confirmSaveBtn")?.addEventListener("click", () => {
    const projectId = document.getElementById("saveProjectSelect")?.value;
    const label     = document.getElementById("saveItemLabel")?.value.trim() || "Untitled output";
    const content   = document.getElementById("resultContent")?.innerText || "";
    const toolTitle = document.getElementById("toolPanelTitle")?.textContent || "Output";

    if (!projectId) return;
    const projects = loadProjects();
    const proj = projects.find(p => p.id === projectId);
    if (!proj) return;

    proj.items = proj.items || [];
    proj.items.push({ id: Date.now().toString(), label, content: content.substring(0, 2000), tool: toolTitle, date: new Date().toISOString() });
    saveProjects(projects);
    bootstrap.Modal.getInstance(document.getElementById("saveToProjectModal"))?.hide();
    showToast(`Saved to "${proj.title}"!`, "success");
    renderProjects();
  });
});

/* ──────────────────────────────────────────
   PROJECTS
─────────────────────────────────────────── */
const PROJECTS_KEY = "rpa_projects";

function loadProjects() {
  try { return JSON.parse(localStorage.getItem(PROJECTS_KEY) || "[]"); }
  catch { return []; }
}

function saveProjects(projects) {
  localStorage.setItem(PROJECTS_KEY, JSON.stringify(projects));
}

function renderProjects() {
  const grid   = document.getElementById("projectsGrid");
  const noMsg  = document.getElementById("noProjectsMsg");
  const projects = loadProjects();

  if (!grid) return;

  if (projects.length === 0) {
    grid.innerHTML = "";
    noMsg?.classList.remove("d-none");
    return;
  }
  noMsg?.classList.add("d-none");

  grid.innerHTML = projects.map(p => {
    const itemCount = (p.items || []).length;
    const dateStr   = new Date(p.createdAt).toLocaleDateString();
    const itemsHtml = (p.items || []).slice(-3).map(item => `
      <div class="project-item">
        <div class="project-item-label">${escapeHtml(item.label)} <span class="text-muted fw-normal small">— ${escapeHtml(item.tool)}</span></div>
        <div class="project-item-content">${escapeHtml(item.content)}</div>
      </div>`).join("");

    return `
    <div class="col-md-6 col-xl-4">
      <div class="card border-0 shadow-sm h-100 project-card">
        <div class="card-body">
          <div class="d-flex justify-content-between align-items-start mb-2">
            <span class="project-domain-badge">${escapeHtml(p.domain)}</span>
            <button class="btn btn-sm btn-outline-danger rounded-pill delete-project-btn" data-id="${p.id}" title="Delete project">
              <i class="bi bi-trash3"></i>
            </button>
          </div>
          <h6 class="fw-bold mb-1">${escapeHtml(p.title)}</h6>
          <p class="text-muted small mb-2">${p.notes ? escapeHtml(p.notes) : "No notes added."}</p>
          <div class="d-flex gap-2 text-muted small mb-3">
            <span><i class="bi bi-calendar3 me-1"></i>${dateStr}</span>
            <span><i class="bi bi-file-earmark me-1"></i>${itemCount} item${itemCount !== 1 ? "s" : ""}</span>
          </div>
          ${itemsHtml || '<p class="text-muted small fst-italic">No saved items yet.</p>'}
        </div>
      </div>
    </div>`;
  }).join("");

  // Delete handlers
  document.querySelectorAll(".delete-project-btn").forEach(btn => {
    btn.addEventListener("click", e => {
      e.stopPropagation();
      const id = btn.dataset.id;
      if (!confirm("Delete this project and all its saved items?")) return;
      const updated = loadProjects().filter(p => p.id !== id);
      saveProjects(updated);
      renderProjects();
      showToast("Project deleted.", "info");
    });
  });
}

document.addEventListener("DOMContentLoaded", () => {
  renderProjects();

  document.getElementById("newProjectBtn")?.addEventListener("click", () => {
    document.getElementById("projectTitle").value = "";
    document.getElementById("projectNotes").value = "";
    const modal = new bootstrap.Modal(document.getElementById("newProjectModal"));
    modal.show();
  });

  document.getElementById("createProjectBtn")?.addEventListener("click", () => {
    const title  = document.getElementById("projectTitle")?.value.trim();
    const domain = document.getElementById("projectDomain")?.value;
    const notes  = document.getElementById("projectNotes")?.value.trim();

    if (!title) {
      showToast("Please enter a project title.", "warning");
      return;
    }

    const projects = loadProjects();
    projects.push({ id: Date.now().toString(), title, domain, notes, createdAt: new Date().toISOString(), items: [] });
    saveProjects(projects);
    bootstrap.Modal.getInstance(document.getElementById("newProjectModal"))?.hide();
    renderProjects();
    showToast(`Project "${title}" created!`, "success");
    showTab("projects");
  });

  // Re-render projects whenever the Projects tab is opened
  document.querySelectorAll('.nav-tab-link[data-tab="projects"]').forEach(link => {
    link.addEventListener("click", () => setTimeout(renderProjects, 50));
  });
});

/* ──────────────────────────────────────────
   TOOLS TAB — open-tool buttons (nav)
─────────────────────────────────────────── */
document.addEventListener("DOMContentLoaded", () => {
  document.querySelectorAll(".open-tool-btn[data-tool]").forEach(btn => {
    btn.addEventListener("click", () => {
      showTab("tools");
      setTimeout(() => renderToolForm(btn.dataset.tool), 80);
    });
  });
});
