import { AiProviderConfig, Finding, RemediationSuggestion } from "../types";

const AI_TIMEOUT_MS = 12_000;

function buildDeterministicRemediation(finding: Finding, fallbackReason?: string): RemediationSuggestion {
  const highlighted = finding.snippet.filter((l) => l.highlight).map((l) => l.content).join("\n");
  const fallbackDiff =
    finding.suggestedPatch ||
    (highlighted
      ? `-${highlighted}\n+// Aplique a correcao: ${finding.recommendation}`
      : `// Consulte ${finding.file}:${finding.line}\n// ${finding.recommendation}`);

  return {
    explanation: `${finding.description}\n\nDiretriz tecnica: ${finding.recommendation}`,
    simpleExplanation: `${finding.simpleDescription || finding.description}\n\nComo resolver: ${finding.simpleRecommendation || finding.recommendation}`,
    diff: fallbackDiff,
    source: "rule",
    aiFallbackReason: fallbackReason,
  };
}

function buildPrompt(finding: Finding): string {
  const codeBlock = finding.snippet
    .map((l) => `${l.lineNumber}: ${l.content}`)
    .join("\n");

  return [
    "Voce e um engenheiro especialista em Application Security (AppSec) e refatoracao segura.",
    "Analise o achado estatico abaixo e responda ESTRITAMENTE em JSON valido com as chaves \"explanation\" (explicacao tecnica objetiva em portugues, sem emojis), \"simpleExplanation\" (explicacao simples para iniciantes, sem jargoes) e \"diff\" (patch unified diff contendo apenas as linhas removidas com '-' e adicionadas com '+').",
    "",
    `Regra: ${finding.ruleId} - ${finding.title}`,
    `Severidade: ${finding.severity}`,
    `Arquivo: ${finding.file}:${finding.line}`,
    `Contexto: ${finding.description}`,
    "",
    "Trecho de codigo:",
    codeBlock,
  ].join("\n");
}

function parseModelJson(rawText: string): { explanation: string; simpleExplanation?: string; diff: string } | null {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");

  const tryExtract = (candidate: string) => {
    const parsed = JSON.parse(candidate) as { explanation?: string; simpleExplanation?: string; diff?: string };
    if (parsed.explanation && parsed.diff) {
      return {
        explanation: String(parsed.explanation),
        simpleExplanation: parsed.simpleExplanation ? String(parsed.simpleExplanation) : undefined,
        diff: String(parsed.diff),
      };
    }
    return null;
  };

  try {
    return tryExtract(cleaned);
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return tryExtract(cleaned.slice(start, end + 1));
      } catch {
        return null;
      }
    }
  }
  return null;
}

export function normalizeProviderBaseUrl(rawUrl: string | undefined, defaultUrl: string): string {
  if (!rawUrl || !rawUrl.trim()) return defaultUrl;
  const parsed = new URL(rawUrl.trim());
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Protocolo de URL invalido para provedor de IA.");
  }
  const cleanPath = parsed.pathname.replace(/\/+$/, "").replace(/\/chat\/completions$/i, "");
  return `${parsed.origin}${cleanPath}`;
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs = AI_TIMEOUT_MS): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function callOllama(config: AiProviderConfig, prompt: string): Promise<RemediationSuggestion> {
  const base = normalizeProviderBaseUrl(config.baseUrl, "http://127.0.0.1:11434");
  const model = config.model || "qwen2.5-coder:7b";

  const res = await fetchWithTimeout(`${base}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ model, prompt, format: "json", stream: false }),
  });

  if (!res.ok) throw new Error(`Ollama retornou HTTP ${res.status}`);
  const data = (await res.json()) as { response?: string };
  const parsed = data.response ? parseModelJson(data.response) : null;
  if (!parsed) throw new Error("Resposta JSON invalida do modelo Ollama.");

  return { ...parsed, source: "ai", model: `ollama/${model}` };
}

async function callOpenAiCompatible(config: AiProviderConfig, prompt: string): Promise<RemediationSuggestion> {
  const apiKey = config.apiKey || process.env.OPENAI_API_KEY;
  const base = normalizeProviderBaseUrl(config.baseUrl, "https://api.openai.com");
  const isLocalServer = /^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?/i.test(base);
  if (!apiKey && !isLocalServer) {
    throw new Error("Informe a chave de API para o provedor OpenAI/compativel.");
  }

  const model = config.model || "gpt-4o-mini";
  const v1Prefix = base.endsWith("/v1") ? base : `${base}/v1`;
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (apiKey) headers.Authorization = `Bearer ${apiKey}`;

  const res = await fetchWithTimeout(`${v1Prefix}/chat/completions`, {
    method: "POST",
    headers,
    body: JSON.stringify({
      model,
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages: [{ role: "user", content: prompt }],
    }),
  });

  if (!res.ok) throw new Error(`Endpoint OpenAI-compativel retornou HTTP ${res.status}`);
  const data = (await res.json()) as { choices?: Array<{ message?: { content?: string } }> };
  const text = data.choices?.[0]?.message?.content;
  const parsed = text ? parseModelJson(text) : null;
  if (!parsed) throw new Error("Modelo nao retornou JSON estruturado valido.");

  return { ...parsed, source: "ai", model };
}

async function callGemini(config: AiProviderConfig, prompt: string): Promise<RemediationSuggestion> {
  const apiKey = config.apiKey || process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("Informe a chave de API do Google Gemini.");

  const model = config.model || "gemini-2.5-flash";
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const res = await fetchWithTimeout(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.1, responseMimeType: "application/json" },
    }),
  });

  if (!res.ok) throw new Error(`API Gemini retornou HTTP ${res.status}`);
  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  const parsed = text ? parseModelJson(text) : null;
  if (!parsed) throw new Error("Resposta Gemini fora do formato esperado.");

  return { ...parsed, source: "ai", model };
}

function humanizeAiError(provider: string, err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err);
  if (/chave de API|ausente/i.test(raw)) return raw;
  if (/401|403/.test(raw) || (provider === "gemini" && /400/.test(raw))) {
    return "Sua chave de API foi recusada (inválida ou expirada). Revise a chave em Configurar IA.";
  }
  if (/429/.test(raw)) {
    return "Limite de uso ou saldo da sua conta de IA esgotado (HTTP 429).";
  }
  if (/404/.test(raw)) {
    return "Modelo não encontrado no provedor. Confira o nome do modelo digitado em Configurar IA.";
  }
  if (/abort|timeout/i.test(raw)) {
    return "A IA configurada não respondeu dentro do tempo limite.";
  }
  if (provider === "ollama" && /fetch failed|ECONNREFUSED/i.test(raw)) {
    return "Ollama local não está respondendo em 127.0.0.1:11434. Abra o Ollama ou adicione uma chave de API.";
  }
  return `A IA configurada não funcionou (${raw}).`;
}

export async function generateRemediation(
  finding: Finding,
  aiConfig?: AiProviderConfig
): Promise<RemediationSuggestion> {
  if (!aiConfig) {
    return buildDeterministicRemediation(
      finding,
      "Você ainda não adicionou sua IA (Ollama, OpenAI/Groq ou Gemini). Sem configurar, a geração por IA não funciona — exibindo apenas a sugestão estática padrão."
    );
  }

  const prompt = buildPrompt(finding);
  try {
    if (aiConfig.provider === "ollama") return await callOllama(aiConfig, prompt);
    if (aiConfig.provider === "openai") return await callOpenAiCompatible(aiConfig, prompt);
    if (aiConfig.provider === "gemini") return await callGemini(aiConfig, prompt);
  } catch (err) {
    return buildDeterministicRemediation(finding, humanizeAiError(aiConfig.provider, err));
  }

  return buildDeterministicRemediation(finding, "Provedor de IA não reconhecido.");
}

export async function pingAiProvider(config?: AiProviderConfig): Promise<{
  ok: boolean;
  latencyMs: number;
  message: string;
}> {
  const t0 = Date.now();
  if (!config) {
    return {
      ok: false,
      latencyMs: 1,
      message: "Nenhuma IA adicionada ainda. Escolha Ollama, OpenAI ou Gemini acima para ativar a geração por IA.",
    };
  }

  try {
    if (config.provider === "ollama") {
      const base = normalizeProviderBaseUrl(config.baseUrl, "http://127.0.0.1:11434");
      const res = await fetchWithTimeout(`${base}/api/tags`, { method: "GET" }, 3500);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as { models?: Array<{ name?: string }> };
      const count = (data.models || []).length;
      if (count === 0) {
        return {
          ok: false,
          latencyMs: Date.now() - t0,
          message: "Ollama está aberto, mas nenhum modelo foi baixado (rode 'ollama pull qwen2.5-coder:7b').",
        };
      }
      return { ok: true, latencyMs: Date.now() - t0, message: `Ollama conectado (${count} modelo(s) prontos).` };
    }

    if (config.provider === "openai") {
      const base = normalizeProviderBaseUrl(config.baseUrl, "https://api.openai.com");
      const isLocal = /^http:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?/i.test(base);
      if (!config.apiKey && !isLocal) {
        throw new Error("Você não adicionou sua Chave de API. Sem ela, este provedor de IA não vai funcionar.");
      }
      const v1 = base.endsWith("/v1") ? base : `${base}/v1`;
      const headers: Record<string, string> = {};
      if (config.apiKey) headers.Authorization = `Bearer ${config.apiKey}`;
      const res = await fetchWithTimeout(`${v1}/models`, { method: "GET", headers }, 4500);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return { ok: true, latencyMs: Date.now() - t0, message: "Conexão e chave de API validadas com sucesso." };
    }

    if (config.provider === "gemini") {
      if (!config.apiKey) {
        throw new Error("Você não adicionou sua Chave de API do Google Gemini. Sem ela, a IA não vai funcionar.");
      }
      const url = `https://generativelanguage.googleapis.com/v1beta/models?key=${encodeURIComponent(config.apiKey)}`;
      const res = await fetchWithTimeout(url, { method: "GET" }, 4500);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return { ok: true, latencyMs: Date.now() - t0, message: "Google Gemini autenticado e pronto." };
    }

    return { ok: false, latencyMs: Date.now() - t0, message: "Provedor desconhecido." };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - t0,
      message: humanizeAiError(config.provider, err),
    };
  }
}

export async function probeLocalOllamaModels(baseUrl = "http://127.0.0.1:11434"): Promise<string[]> {
  try {
    const cleanBase = normalizeProviderBaseUrl(baseUrl, "http://127.0.0.1:11434");
    const res = await fetchWithTimeout(`${cleanBase}/api/tags`, { method: "GET" }, 1200);
    if (!res.ok) return [];
    const data = (await res.json()) as { models?: Array<{ name?: string }> };
    return (data.models || []).map((m) => m.name || "").filter(Boolean);
  } catch {
    return [];
  }
}
