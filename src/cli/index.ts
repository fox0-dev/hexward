#!/usr/bin/env node
import fs from "node:fs";
import { runProjectScan } from "../core/scanner";
import { toMarkdownReport, toSarifReport } from "../reporters/sarif";
import { startWebServer } from "../server";
import { cloneGitHubRepoShallow, parseGitHubRepoUrl } from "../utils/git-clone";
import { openBrowserUrl } from "../utils/open-browser";
import { handleDemoCommand } from "./demo";
import { printTerminalReport, shouldFailBuild } from "./terminal-printer";

function printHelp(): void {
  console.log(`
hexward v1.0.0 - Auditor de Seguranca (SAST), Segredos e Arquitetura

Uso:
  hexward serve [--port 4040] [--host 127.0.0.1]
      Inicia o painel web interativo local.

  hexward demo [--auto] [--offline]
      Executa apresentacao interativa ao vivo no terminal (Sandbox + Diff + Auto-Auditoria).

  hexward scan [caminho_ou_url_github] [opcoes]
      Executa varredura estatica via terminal ou pipeline CI.

Opcoes de scan:
  --format <table|json|sarif|md>   Formato de saida (padrao: table)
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
  if (format === "json") {
    serialized = JSON.stringify(report, null, 2);
  } else if (format === "sarif") {
    serialized = JSON.stringify(toSarifReport(report), null, 2);
  } else if (format === "md") {
    serialized = toMarkdownReport(report);
  }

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
    console.log(`[hexward] Painel Web ativo em ${url}`);
    console.log(`[hexward] Abrindo navegador automaticamente... (Pressione Ctrl+C para encerrar)`);
    if (!noOpen) {
      openBrowserUrl(url);
    }
    return;
  }

  // Caso o usuario passe diretamente um caminho (ex.: hexward ./meu-app)
  await handleScanCommand(argv);
}

main().catch((err) => {
  console.error(`[ERRO] ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
