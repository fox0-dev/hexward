import { fetchDirectoryList, loadAiConfig, pingAiProviderApi, saveAiConfig } from "./api.js";
import { clearNode, el, showToast } from "./dom.js";
import { icon } from "./icons.js";

export const THEMES_CATALOG = [
  { id: "dark", name: "Midnight Aurora", short: "Aurora", sub: "Índigo profundo & luz cósmica" },
  { id: "obsidian", name: "Obsidian & Ouro", short: "Ouro", sub: "Carbono fosco & champanhe" },
  { id: "emerald", name: "Matrix Jade", short: "Jade", sub: "Esmeralda bioluminescente" },
  { id: "velvet", name: "Tokyo Velvet", short: "Velvet", sub: "Ameixa, rosé & ametista" },
  { id: "nord", name: "Arctic Frost", short: "Frost", sub: "Azul glacial & titânio" },
  { id: "light", name: "Paper Studio", short: "Paper", sub: "Marfim arquitetural claro" },
];

export function renderThemeStudioModal(modalEl, gridEl, activeTheme, onSelect) {
  clearNode(gridEl);
  for (const t of THEMES_CATALOG) {
    gridEl.appendChild(
      el(
        "button",
        {
          type: "button",
          className: `theme-swatch-card${activeTheme === t.id ? " active" : ""}`,
          onClick: () => {
            onSelect(t.id);
            renderThemeStudioModal(modalEl, gridEl, t.id, onSelect);
          },
        },
        el("span", { className: `theme-orb t-${t.id}` }),
        el(
          "div",
          {},
          el("div", { className: "welcome-mode-title" }, t.name),
          el("div", { className: "welcome-mode-hint" }, t.sub)
        )
      )
    );
  }
  modalEl.classList.remove("hidden");
}

export function refreshAiHeaderBadge(labelEl, healthState = "auto") {
  const cfg = loadAiConfig();
  const dotEl = document.querySelector("#btn-header-ai .ai-status-dot");
  if (!labelEl) return;

  dotEl?.classList.remove("unconfigured", "error");
  if (!cfg || !cfg.provider || cfg.provider === "none") {
    labelEl.textContent = "Configurar IA";
    dotEl?.classList.add("unconfigured");
    return;
  }
  if (healthState === "error") {
    labelEl.textContent = `IA (${cfg.provider.toUpperCase()}) · Falha`;
    dotEl?.classList.add("error");
    return;
  }
  labelEl.textContent = `IA: ${cfg.provider.toUpperCase()}`;
}

function setModalAlert(kind, text) {
  const statusEl = document.getElementById("ai-ping-status");
  if (!statusEl) return;
  if (!text) {
    statusEl.className = "hidden";
    statusEl.textContent = "";
    return;
  }
  statusEl.className = `ai-modal-alert ${kind}`;
  statusEl.textContent = text;
}

export function syncAiModalProviderUi(provider) {
  const selectEl = document.getElementById("ai-provider");
  if (selectEl) selectEl.value = provider;

  document.querySelectorAll("#ai-provider-pills [data-prov]").forEach((btn) => {
    btn.classList.toggle("active", btn.getAttribute("data-prov") === provider);
  });

  const isOff = !provider || provider === "none";
  const isOllama = provider === "ollama";
  const isOpenAi = provider === "openai";
  const isGemini = provider === "gemini";

  document.getElementById("ai-presets-wrap")?.classList.toggle("hidden", !isOpenAi);
  document.getElementById("field-ai-model")?.classList.toggle("hidden", isOff);
  document.getElementById("field-ai-baseurl")?.classList.toggle("hidden", isOff || isGemini);
  document.getElementById("field-ai-apikey")?.classList.toggle("hidden", isOff || isOllama);
  document.getElementById("btn-ai-ping")?.classList.toggle("hidden", isOff);

  const modelInput = document.getElementById("ai-model");
  if (modelInput) {
    if (isOllama) modelInput.placeholder = "Ex.: qwen2.5-coder:7b ou llama3.2";
    else if (isOpenAi) modelInput.placeholder = "Ex.: gpt-4o-mini ou llama-3.3-70b-versatile";
    else if (isGemini) modelInput.placeholder = "Ex.: gemini-2.5-flash";
  }

  if (isOff) {
    setModalAlert(
      "warn",
      "Nenhuma IA selecionada: os botões 'Gerar com IA' exibirão aviso e usarão apenas as sugestões estáticas offline. Escolha Ollama, OpenAI/Groq ou Gemini acima para ativar sua IA."
    );
  } else {
    setModalAlert("warn", "Preencha os dados acima e clique em 'Testar Conexão' ou 'Salvar Configuração'.");
  }
}

export function bindAiModalInteractiveControls() {
  document.querySelectorAll("#ai-provider-pills [data-prov]").forEach((btn) => {
    btn.addEventListener("click", () => {
      syncAiModalProviderUi(btn.getAttribute("data-prov") || "none");
    });
  });

  const presets = {
    openai: { url: "https://api.openai.com/v1", model: "gpt-4o-mini" },
    groq: { url: "https://api.groq.com/openai/v1", model: "llama-3.3-70b-versatile" },
    openrouter: { url: "https://openrouter.ai/api/v1", model: "openai/gpt-4o-mini" },
    lmstudio: { url: "http://127.0.0.1:1234/v1", model: "local-model" },
  };

  document.querySelectorAll("#ai-presets-wrap [data-preset]").forEach((chip) => {
    chip.addEventListener("click", () => {
      const p = presets[chip.getAttribute("data-preset")];
      if (!p) return;
      document.getElementById("ai-baseurl").value = p.url;
      document.getElementById("ai-model").value = p.model;
      setModalAlert("ok", `Preset aplicado (${p.url}). Adicione sua chave abaixo.`);
    });
  });
}

function readDraftAiConfigFromForm() {
  const provider = document.getElementById("ai-provider").value;
  if (!provider || provider === "none") return undefined;
  return {
    provider,
    model: document.getElementById("ai-model").value.trim(),
    baseUrl: document.getElementById("ai-baseurl").value.trim() || undefined,
    apiKey: document.getElementById("ai-apikey").value.trim() || undefined,
  };
}

export function openAiConfigModal(aiModalEl) {
  const cfg = loadAiConfig();
  const prov = cfg?.provider || "none";
  document.getElementById("ai-model").value = cfg?.model || "";
  document.getElementById("ai-baseurl").value = cfg?.baseUrl || "";
  document.getElementById("ai-apikey").value = cfg?.apiKey || "";
  syncAiModalProviderUi(prov);
  if (cfg) setModalAlert("ok", `Motor ${prov.toUpperCase()} configurado nesta sessão.`);
  aiModalEl.classList.remove("hidden");
}

export async function handleAiPingClick(labelEl) {
  const btn = document.getElementById("btn-ai-ping");
  if (!btn) return;
  btn.disabled = true;
  setModalAlert("warn", "Testando comunicação com o provedor de IA...");
  try {
    const draft = readDraftAiConfigFromForm();
    const res = await pingAiProviderApi(draft);
    setModalAlert(res.ok ? "ok" : "err", `${res.message}${res.ok ? ` (${res.latencyMs}ms)` : ""}`);
    if (draft && labelEl) refreshAiHeaderBadge(labelEl, res.ok ? "ok" : "error");
  } catch (err) {
    setModalAlert("err", err instanceof Error ? err.message : "Erro ao testar conexão.");
  } finally {
    btn.disabled = false;
  }
}

export async function handleAiConfigSubmit(ev, aiModalEl, labelEl, onUpdated) {
  ev.preventDefault();
  const draft = readDraftAiConfigFromForm();

  if (!draft) {
    saveAiConfig(null);
    aiModalEl.classList.add("hidden");
    refreshAiHeaderBadge(labelEl);
    onUpdated("unconfigured");
    showToast("Modo offline mantido (sem IA ativa).");
    return;
  }

  const isLocalCustom = draft.baseUrl && /^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?/i.test(draft.baseUrl);
  if ((draft.provider === "gemini" || (draft.provider === "openai" && !isLocalCustom)) && !draft.apiKey) {
    setModalAlert("err", "Adicione sua Chave de API acima. Sem ela, este provedor de IA não vai funcionar.");
    return;
  }

  setModalAlert("warn", "Validando se a sua IA está respondendo...");
  const check = await pingAiProviderApi(draft);
  saveAiConfig(draft);

  if (!check.ok) {
    refreshAiHeaderBadge(labelEl, "error");
    setModalAlert("err", `Salvo, porém sua IA não respondeu: ${check.message}`);
    onUpdated("error", check.message);
    return;
  }

  aiModalEl.classList.add("hidden");
  refreshAiHeaderBadge(labelEl, "ok");
  onUpdated("ok");
  showToast(`IA (${draft.provider.toUpperCase()}) conectada (${check.latencyMs}ms)!`);
}

export async function openFolderPickerModal(modalEl, bodyEl, initialPath, callbacks) {
  modalEl.classList.remove("hidden");

  async function loadDir(dirPath) {
    clearNode(bodyEl);
    bodyEl.appendChild(el("div", { className: "empty-placeholder" }, "Lendo unidades e pastas do computador..."));

    try {
      const data = await fetchDirectoryList(dirPath);
      clearNode(bodyEl);

      const driveChips = (data.drives || []).map((drv) =>
        el(
          "button",
          {
            type: "button",
            className: `chip-btn${data.currentPath.toUpperCase().startsWith(drv.toUpperCase()) ? " active" : ""}`,
            onClick: () => void loadDir(drv),
          },
          `Disco ${drv}`
        )
      );
      const shortcutChips = data.shortcuts.map((sc) =>
        el(
          "button",
          {
            type: "button",
            className: `chip-btn${sc.fullPath === data.currentPath ? " active" : ""}`,
            onClick: () => void loadDir(sc.fullPath),
          },
          sc.label
        )
      );

      const currentBar = el(
        "div",
        { className: "folder-current-bar" },
        el("span", {}, data.currentPath),
        el(
          "div",
          { className: "toolbar-row" },
          data.parentPath ? el("button", { type: "button", className: "btn btn-ghost btn-sm", onClick: () => void loadDir(data.parentPath) }, "Subir (..)") : null,
          el(
            "button",
            {
              type: "button",
              className: "btn btn-primary btn-sm",
              onClick: () => {
                modalEl.classList.add("hidden");
                callbacks.onPickAndScan(data.currentPath);
              },
            },
            "Analisar esta pasta"
          )
        )
      );

      const filterInput = el("input", { type: "search", className: "input-ctrl", placeholder: "Filtrar subpastas...", autocomplete: "off" });
      const listBox = el("div", { className: "folder-list-scroll" });

      const paintRows = (query) => {
        clearNode(listBox);
        const q = (query || "").trim().toLowerCase();
        const visible = q ? data.dirs.filter((d) => d.name.toLowerCase().includes(q)) : data.dirs;
        if (!visible.length) {
          listBox.appendChild(el("div", { className: "empty-placeholder" }, "Nenhuma subpasta correspondente."));
          return;
        }
        for (const d of visible) {
          listBox.appendChild(
            el(
              "div",
              { className: "folder-row" },
              el(
                "button",
                { type: "button", className: "folder-open-btn", onClick: () => void loadDir(d.fullPath) },
                icon("folder", 15),
                el("span", {}, d.name),
                d.isProject ? el("span", { className: "badge-sev badge-ok" }, "PROJETO") : null
              ),
              el(
                "button",
                {
                  type: "button",
                  className: d.isProject ? "btn btn-primary btn-sm" : "btn btn-secondary btn-sm",
                  onClick: () => {
                    modalEl.classList.add("hidden");
                    callbacks.onPickAndScan(d.fullPath);
                  },
                },
                "Analisar"
              )
            )
          );
        }
      };

      filterInput.addEventListener("input", () => paintRows(filterInput.value));
      paintRows("");

      bodyEl.appendChild(el("div", { className: "folder-shortcuts" }, ...driveChips, ...shortcutChips));
      bodyEl.appendChild(currentBar);
      if (data.dirs.length > 5) bodyEl.appendChild(filterInput);
      bodyEl.appendChild(listBox);
    } catch (err) {
      clearNode(bodyEl);
      bodyEl.appendChild(el("div", { className: "empty-placeholder" }, err instanceof Error ? err.message : "Erro ao abrir pastas."));
    }
  }

  await loadDir(initialPath);
}
