import readline from "node:readline";
import { applyVerifiedPatchToDisk, rollbackLastPatch } from "../core/patcher";
import { runProjectScan } from "../core/scanner";
import { installGitPreCommitHook, toCycloneDxSbom } from "../reporters/cyclonedx";

export interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

const MCP_TOOLS = [
  {
    name: "hexward_scan",
    description:
      "Audita estaticamente um projeto local (AST Taint Tracking, Segredos, Superficie de Rotas HTTP, Ciclos e Dependencias OSV) retornando nota 0-100 e correcoes.",
    inputSchema: {
      type: "object",
      properties: {
        targetPath: { type: "string", description: "Caminho do diretorio local a ser auditado." },
        offline: { type: "boolean", description: "Se verdadeiro, executa sem consultar OSV.dev." },
      },
      required: ["targetPath"],
    },
  },
  {
    name: "hexward_apply_fix",
    description:
      "Aplica um patch verificado pelo compilador TypeScript em um achado especifico (com backup automatico) ou desfaz o ultimo patch via Rollback.",
    inputSchema: {
      type: "object",
      properties: {
        targetPath: { type: "string", description: "Diretorio raiz do projeto local." },
        ruleId: { type: "string", description: "Codigo da regra (ex: SAST-001) a corrigir." },
        line: { type: "number", description: "Linha aproximada do achado." },
        rollback: { type: "boolean", description: "Se verdadeiro, reverte o ultimo patch aplicado." },
      },
      required: ["targetPath"],
    },
  },
  {
    name: "hexward_guardrails",
    description:
      "Gera o manifesto SBOM CycloneDX 1.5 ou instala o Guardiao Git Pre-Commit no projeto local.",
    inputSchema: {
      type: "object",
      properties: {
        targetPath: { type: "string", description: "Diretorio raiz do projeto local." },
        installPreCommit: { type: "boolean", description: "Se verdadeiro, instala .git/hooks/pre-commit." },
      },
      required: ["targetPath"],
    },
  },
];

async function executeMcpTool(name: string, args: Record<string, unknown>): Promise<unknown> {
  const targetPath = String(args.targetPath || ".");

  if (name === "hexward_scan") {
    const report = await runProjectScan({
      targetPath,
      checkDependenciesOnline: !Boolean(args.offline),
    });
    return {
      score: report.score,
      summary: report.summary,
      surface: report.surface,
      topFindings: report.findings.slice(0, 15).map((f) => ({
        ruleId: f.ruleId,
        severity: f.severity,
        file: f.file,
        line: f.line,
        title: f.title,
        simpleTitle: f.simpleTitle,
        blastRadius: f.blastRadius,
        taintFlow: f.taintFlow,
        suggestedPatch: f.suggestedPatch,
      })),
    };
  }

  if (name === "hexward_apply_fix") {
    if (args.rollback) {
      return rollbackLastPatch(targetPath);
    }
    const report = await runProjectScan({ targetPath, checkDependenciesOnline: false });
    const ruleFilter = args.ruleId ? String(args.ruleId) : "";
    const lineFilter = typeof args.line === "number" ? args.line : null;
    const match = report.findings.find(
      (f) => (!ruleFilter || f.ruleId === ruleFilter) && (!lineFilter || f.line === lineFilter)
    );
    if (!match) {
      return { ok: false, error: "Achado correspondente nao localizado para auto-correcao." };
    }
    return applyVerifiedPatchToDisk(targetPath, match);
  }

  if (name === "hexward_guardrails") {
    if (args.installPreCommit) {
      return installGitPreCommitHook(targetPath);
    }
    const report = await runProjectScan({ targetPath, checkDependenciesOnline: false });
    return toCycloneDxSbom(report);
  }

  throw new Error(`Ferramenta MCP desconhecida: ${name}`);
}

export async function handleMcpRpcMessage(msg: JsonRpcRequest): Promise<Record<string, unknown> | null> {
  if (!msg || typeof msg.method !== "string") {
    return { jsonrpc: "2.0", id: null, error: { code: -32600, message: "Invalid Request" } };
  }

  if (msg.method.startsWith("notifications/")) {
    return null;
  }

  if (msg.method === "initialize") {
    return {
      jsonrpc: "2.0",
      id: msg.id ?? 1,
      result: {
        protocolVersion: "2024-11-05",
        capabilities: { tools: {} },
        serverInfo: { name: "hexward-mcp", version: "2.0.0" },
      },
    };
  }

  if (msg.method === "tools/list") {
    return {
      jsonrpc: "2.0",
      id: msg.id ?? 1,
      result: { tools: MCP_TOOLS },
    };
  }

  if (msg.method === "tools/call") {
    const toolName = String(msg.params?.name || "");
    const toolArgs = (msg.params?.arguments as Record<string, unknown>) || {};
    try {
      const output = await executeMcpTool(toolName, toolArgs);
      return {
        jsonrpc: "2.0",
        id: msg.id ?? 1,
        result: {
          content: [{ type: "text", text: JSON.stringify(output, null, 2) }],
        },
      };
    } catch (err) {
      return {
        jsonrpc: "2.0",
        id: msg.id ?? 1,
        result: {
          isError: true,
          content: [{ type: "text", text: err instanceof Error ? err.message : "Erro ao executar ferramenta." }],
        },
      };
    }
  }

  return {
    jsonrpc: "2.0",
    id: msg.id ?? null,
    error: { code: -32601, message: `Method not found: ${msg.method}` },
  };
}

export function startMcpStdioServer(): void {
  const rl = readline.createInterface({ input: process.stdin, terminal: false });

  rl.on("line", async (line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("Content-Length:")) return;
    try {
      const req = JSON.parse(trimmed) as JsonRpcRequest;
      const response = await handleMcpRpcMessage(req);
      if (response) {
        process.stdout.write(`${JSON.stringify(response)}\n`);
      }
    } catch {
      process.stdout.write(
        `${JSON.stringify({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } })}\n`
      );
    }
  });
}
