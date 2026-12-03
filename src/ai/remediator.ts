import { AiProviderConfig, Finding, RemediationSuggestion } from "../types";

function buildDeterministicRemediation(finding: Finding): RemediationSuggestion {
  const highlighted = finding.snippet.filter((l) => l.highlight).map((l) => l.content).join("\n");
  const fallbackDiff =
    finding.suggestedPatch ||
    (highlighted
      ? `- ${highlighted}\n+ // Aplique a correcao: ${finding.recommendation}`
      : `// Consulte ${finding.file}:${finding.line}\n// ${finding.recommendation}`);

  return {
    explanation: `${finding.description}\n\nDiretriz tecnica: ${finding.recommendation}`,
    diff: fallbackDiff,
    source: "rule",
  };
}

function buildPrompt(finding: Finding): string {
  const codeBlock = finding.snippet
    .map((l) => `${l.lineNumber}: ${l.content}`)
    .join("\n");

  return [
    "Voce e um engenheiro especialista em Application Security (AppSec) e refatoracao segura.",
    "Analise o achado estatico abaixo e responda ESTRITAMENTE em JSON valido com as chaves \"explanation\" (string objetiva em portugues, sem emojis) e \"diff\" (patch unified diff contendo apenas as linhas removidas com '-' e adicionadas com '+').",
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

function parseModelJson(rawText: string): { explanation: string; diff: string } | null {
  const cleaned = rawText
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");

  try {
    const parsed = JSON.parse(cleaned) as { explanation?: string; diff?: string };
    if (parsed.explanation && parsed.diff) {
      return { explanation: String(parsed.explanation), diff: String(parsed.diff) };
    }
  } catch {
    const start = cleaned.indexOf("{");
    const end = cleaned.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        const sub = JSON.parse(cleaned.slice(start, end + 1)) as { explanation?: string; diff?: string };
        if (sub.explanation && sub.diff) {
          return { explanation: String(sub.explanation), diff: String(sub.diff) };
        }
      } catch {
        return null;
      }
    }
  }
  return null;
}

function validateSafeLocalBaseUrl(rawUrl: string | undefined, defaultUrl: string): string {
  if (!rawUrl) return defaultUrl;
  const parsed = new URL(rawUrl);
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Protocolo de URL invalido para provedor de IA.");
  }
  return parsed.origin;
}

async function callOllama(config: AiProviderConfig, prompt: string): Promise<RemediationSuggestion | null> {
  const base = validateSafeLocalBaseUrl(config.baseUrl, "http://127.0.0.1:11434");
  const model = config.model || "qwen2.5-coder:7b";

  const res = await fetch(`${base}/api/generate`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      prompt,
      format: "json",
      stream: false,
    }),
  });

  if (!res.ok) return null;
  const data = (await res.json()) as { response?: string };
  const parsed = data.response ? parseModelJson(data.response) : null;
  if (!parsed) return null;

  return { ...parsed, source: "ai", model: `ollama/${model}` };
}

async function callOpenAiCompatible(config: AiProviderConfig, prompt: string): Promise<RemediationSuggestion | null> {
  const apiKey = config.apiKey || process.env.OPENAI_API_KEY;
  if (!apiKey) return null;

  const base = validateSafeLocalBaseUrl(config.baseUrl, "https://api.openai.com");
  const model = config.model || "gpt-4o-mini";

  const res = await fetch(`${base}/v1/chat/completions`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${apiKey}`,
    },
    body: JSON.stringify({
      model,
      temperature: 0.1,
      response_format: { type: "json_object" },
      messages: [{ role: "user", content: prompt }],
    }),
  });

  if (!res.ok) return null;
  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const text = data.choices?.[0]?.message?.content;
  const parsed = text ? parseModelJson(text) : null;
  if (!parsed) return null;

  return { ...parsed, source: "ai", model };
}

async function callGemini(config: AiProviderConfig, prompt: string): Promise<RemediationSuggestion | null> {
  const apiKey = config.apiKey || process.env.GEMINI_API_KEY;
  if (!apiKey) return null;

  const model = config.model || "gemini-2.0-flash";
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        temperature: 0.1,
        responseMimeType: "application/json",
      },
    }),
  });

  if (!res.ok) return null;
  const data = (await res.json()) as {
    candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  };
  const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
  const parsed = text ? parseModelJson(text) : null;
  if (!parsed) return null;

  return { ...parsed, source: "ai", model };
}

export async function generateRemediation(
  finding: Finding,
  aiConfig?: AiProviderConfig
): Promise<RemediationSuggestion> {
  if (!aiConfig) {
    return buildDeterministicRemediation(finding);
  }

  const prompt = buildPrompt(finding);

  try {
    let result: RemediationSuggestion | null = null;
    if (aiConfig.provider === "ollama") {
      result = await callOllama(aiConfig, prompt);
    } else if (aiConfig.provider === "openai") {
      result = await callOpenAiCompatible(aiConfig, prompt);
    } else if (aiConfig.provider === "gemini") {
      result = await callGemini(aiConfig, prompt);
    }

    if (result) return result;
  } catch {
    // Em caso de indisponibilidade do modelo, retorna correcao deterministica da regra
  }

  return buildDeterministicRemediation(finding);
}

export async function probeLocalOllamaModels(baseUrl = "http://127.0.0.1:11434"): Promise<string[]> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 1200);
  try {
    const cleanBase = validateSafeLocalBaseUrl(baseUrl, "http://127.0.0.1:11434");
    const res = await fetch(`${cleanBase}/api/tags`, { signal: controller.signal });
    if (!res.ok) return [];
    const data = (await res.json()) as { models?: Array<{ name?: string }> };
    return (data.models || []).map((m) => m.name || "").filter(Boolean);
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}
