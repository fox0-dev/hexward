#!/usr/bin/env node
import fs from "node:fs";
import { runProjectScan } from "../core/scanner";
import { startMcpStdioServer } from "../mcp/server";
import { toCycloneDxSbom, toSvgScoreBadge } from "../reporters/cyclonedx";
import { toHtmlCertificate } from "../reporters/html-certificate";
import { toMarkdownReport, toSarifReport } from "../reporters/sarif";
import { startWebServer } from "../server";
import { cloneGitHubRepoShallow, parseGitHubRepoUrl } from "../utils/git-clone";
import { openBrowserUrl } from "../utils/open-browser";
import { handleDemoCommand } from "./demo";
import { printTerminalReport, shouldFailBuild } from "./terminal-printer";

function printHelp(): void {
  console.log(`
hexward v2.0.0 - Plataforma Autonoma de Engenharia AppSec, AST Taint & IA

Uso:
  hexward serve [--port 4040] [--host 127.0.0.1]
      Inicia o painel web interativo 4-em-1 com Sentinela em Tempo Real.

  hexward demo [--auto] [--offline]
      Executa demonstracao interativa ao vivo (Sandbox + Auto-Patch + Auto-Auditoria).

  hexward mcp
      Inicia o Servidor MCP (Model Context Protocol) via stdio para Cursor, Claude e VS Code.

  hexward scan [caminho_ou_url_github] [opcoes]
      Executa varredura estatica completa via terminal ou pipeline CI.

Opcoes de scan:
  --format <table|json|sarif|md|cyclonedx|html|svg>
                                   Formato de saida (padrao: table)
  --out <arquivo>                  Salva o relatorio no caminho especificado
  --fail-on <critical|high|medium|low|none>
                                   Retorna exit code 1 se houver achados no nivel (padrao: none)
  --offline                        Desativa consulta remota de CVEs no OSV.dev
  -h, --help                       Exibe esta ajuda
`);
}

function getFlagValue(args: string[], flag: string): string | undefined {
  const idx = args.indexOf(flag);
  if (idx >= 0 && idx + 1 < args.length) {
    return args[idx + 1];
  }
  return undefined;
}

async function handleScanCommand(args: string[]): Promise<void> {
  const format = (getFlagValue(args, "--format") || "table").toLowerCase();
  const outFile = getFlagValue(args, "--out");
  const failOn = getFlagValue(args, "--fail-on");
  const offline = args.includes("--offline");

  const positional = args.filter((a, idx) => {
    if (a.startsWith("-")) return false;
    const prev = idx > 0 ? args[idx - 1] : "";
    if (["--format", "--out", "--fail-on"].includes(prev)) return false;
    return true;
  });

  const rawTarget = positional[0] || ".";
  const ghParsed = parseGitHubRepoUrl(rawTarget);

  let report;
  if (ghParsed) {
    const handle = await cloneGitHubRepoShallow(rawTarget);
    try {
      report = await runProjectScan({
        targetPath: handle.localPath,
        targetLabel: handle.repoLabel,
        checkDependenciesOnline: !offline,
      });
      report.targetPath = `https://github.com/${handle.repoLabel}`;
    } finally {
      handle.cleanup();
    }
  } else {
    report = await runProjectScan({
      targetPath: rawTarget,
      checkDependenciesOnline: !offline,
    });
  }

  let serialized = "";
  if (format === "json") serialized = JSON.stringify(report, null, 2);
  else if (format === "sarif") serialized = JSON.stringify(toSarifReport(report), null, 2);
  else if (format === "md") serialized = toMarkdownReport(report);
  else if (format === "cyclonedx") serialized = JSON.stringify(toCycloneDxSbom(report), null, 2);
  else if (format === "html") serialized = toHtmlCertificate(report, "engineer");
  else if (format === "svg") serialized = toSvgScoreBadge(report);

  if (outFile) {
    const content = serialized || JSON.stringify(report, null, 2);
    fs.writeFileSync(outFile, content, "utf8");
    console.log(`[OK] Relatorio salvo em: ${outFile}`);
  } else if (serialized) {
    console.log(serialized);
  } else {
    printTerminalReport(report);
  }

  if (shouldFailBuild(report, failOn)) {
    process.exit(1);
  }
}

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  if (argv.includes("-h") || argv.includes("--help")) {
    printHelp();
    return;
  }

  const command = argv[0] && !argv[0].startsWith("-") ? argv[0] : "serve";
  const rest = argv[0] === command ? argv.slice(1) : argv;

  if (command === "mcp") {
    startMcpStdioServer();
    return;
  }

  if (command === "demo") {
    await handleDemoCommand(rest);
    return;
  }

  if (command === "scan") {
    await handleScanCommand(rest);
    return;
  }

  if (command === "serve") {
    let port = parseInt(getFlagValue(rest, "--port") || process.env.PORT || "4040", 10);
    const host = getFlagValue(rest, "--host") || "127.0.0.1";
    const noOpen = rest.includes("--no-open");

    for (let attempt = 0; attempt < 5; attempt++) {
      try {
        await startWebServer({ port, host });
        break;
      } catch (err: unknown) {
        if ((err as NodeJS.ErrnoException)?.code === "EADDRINUSE" && attempt < 4) {
          port++;
          continue;
        }
        throw err;
      }
    }

    const url = `http://${host}:${port}`;
    console.log(`[hexward 2.0] Painel Web 4-em-1 ativo em ${url}`);
    console.log(`[hexward 2.0] Abrindo navegador automaticamente... (Pressione Ctrl+C para encerrar)`);
    if (!noOpen) {
      openBrowserUrl(url);
    }
    return;
  }

  await handleScanCommand(argv);
}

main().catch((err) => {
  console.error(`[ERRO] ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
