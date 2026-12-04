import path from "node:path";
import { runProjectScan } from "../core/scanner";
import { startWebServer } from "../server";
import { ScanReport } from "../types";
import { openBrowserUrl } from "../utils/open-browser";

const C = {
  reset: "\x1b[0m",
  bold: "\x1b[1m",
  dim: "\x1b[2m",
  red: "\x1b[31m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  blue: "\x1b[34m",
  magenta: "\x1b[35m",
  cyan: "\x1b[36m",
};

function renderScoreBar(label: string, val: number): string {
  const filled = Math.round((val / 100) * 18);
  const empty = 18 - filled;
  const color = val >= 90 ? C.green : val >= 65 ? C.yellow : C.red;
  const bar = `${color}${"#".repeat(filled)}${C.dim}${".".repeat(empty)}${C.reset}`;
  return `  ${label.padEnd(14)} [${bar}] ${String(val).padStart(3)}/100`;
}

function printBanner(): void {
  console.log("");
  console.log(`${C.blue}${C.bold}  _   _ _______  ____        ____    ____  ____  ${C.reset}`);
  console.log(`${C.blue}${C.bold} | | | | ____\\ \\/ /\\ \\      / / \\  |  _ \\|  _ \\ ${C.reset}`);
  console.log(`${C.cyan}${C.bold} | |_| |  _|  \\  /  \\ \\ /\\ / / _ \\ | |_) | | | |${C.reset}`);
  console.log(`${C.cyan}${C.bold} |  _  | |___ /  \\   \\ V  V / ___ \\|  _ <| |_| |${C.reset}`);
  console.log(`${C.blue}${C.bold} |_| |_|_____/_/\\_\\   \\_/\\_/_/   \\_\\_| \\_\\____/ ${C.reset}`);
  console.log(`${C.dim}  Apresentacao Rapida & Interativa · SAST AST, Segredos, OSV e Arquitetura${C.reset}`);
  console.log("");
}

function printStepOne(vulnReport: ScanReport): void {
  const s = vulnReport.summary;
  console.log(`${C.bold}[ETAPA 1/3] Auditoria do Laboratorio Vulneravel (${vulnReport.targetName})${C.reset}`);
  console.log(`${C.dim}Tempo de execucao: ${s.durationMs}ms · ${s.totalFiles} arquivos · ${s.totalLines} linhas${C.reset}`);
  console.log("");
  console.log(renderScoreBar("Geral", vulnReport.score.overall) + `  Conceito: ${C.bold}${C.red}${vulnReport.score.grade}${C.reset}`);
  console.log(renderScoreBar("SAST / OWASP", vulnReport.score.security));
  console.log(renderScoreBar("Segredos", vulnReport.score.secrets));
  console.log(renderScoreBar("Arquitetura", vulnReport.score.architecture));
  console.log(renderScoreBar("Supply-Chain", vulnReport.score.dependencies));
  console.log("");

  const sample = vulnReport.findings.slice(0, 5);
  console.log(`  Principais riscos capturados (${vulnReport.findings.length} no total):`);
  for (const f of sample) {
    const tag = f.severity.toUpperCase().padEnd(8);
    const col = f.severity === "critical" ? C.magenta : f.severity === "high" ? C.red : C.yellow;
    console.log(`   - ${col}${C.bold}${tag}${C.reset} ${C.bold}${f.ruleId}${C.reset} ${f.title} ${C.dim}(${f.file}:${f.line})${C.reset}`);
  }
  console.log("");
}

function printStepTwo(vulnReport: ScanReport): void {
  console.log(`${C.bold}[ETAPA 2/3] Sintese Instantanea de Patch (Diff Deterministico Offline)${C.reset}`);
  const withPatch = vulnReport.findings.find((f) => Boolean(f.suggestedPatch));
  if (!withPatch || !withPatch.suggestedPatch) {
    console.log(`  ${C.dim}Nenhum patch de exemplo disponivel.${C.reset}\n`);
    return;
  }
  console.log(`  Alvo: ${C.bold}${withPatch.ruleId}${C.reset} em ${withPatch.file}:${withPatch.line}`);
  for (const line of withPatch.suggestedPatch.split(/\r?\n/)) {
    if (line.startsWith("-")) console.log(`    ${C.red}${line}${C.reset}`);
    else if (line.startsWith("+")) console.log(`    ${C.green}${line}${C.reset}`);
    else console.log(`    ${C.dim}${line}${C.reset}`);
  }
  console.log("");
}

function printStepThree(selfReport: ScanReport): void {
  console.log(`${C.bold}[ETAPA 3/3] Auto-Auditoria do Proprio Codigo do Hexward (Dogfooding)${C.reset}`);
  console.log(
    `  Escopo: ${selfReport.summary.totalFiles} arquivos (${selfReport.summary.totalLines} linhas) analisados em ${selfReport.summary.durationMs}ms`
  );
  console.log(
    `  Resultado: ${C.bold}${C.green}${selfReport.score.overall}/100 [${selfReport.score.grade}]${C.reset} · ${selfReport.findings.length} vulnerabilidades · ${selfReport.duplicates.length} blocos duplicados`
  );
  console.log("");
}

async function launchDemoBrowser(): Promise<void> {
  const host = "127.0.0.1";
  let port = 4040;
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

  const demoUrl = `http://${host}:${port}/?demo=1`;
  console.log(`${C.green}${C.bold}[PAINEL WEB ATIVO]${C.reset} Abrindo apresentacao interativa no navegador: ${C.bold}${demoUrl}${C.reset}`);
  console.log(`${C.dim}O Tour Guiado de 5 passos sera iniciado automaticamente na aba. Pressione Ctrl+C para encerrar.${C.reset}`);
  openBrowserUrl(demoUrl);
}

export async function handleDemoCommand(args: string[]): Promise<void> {
  const autoOnly = args.includes("--auto") || args.includes("--no-open");
  const offline = args.includes("--offline");
  const rootDir = path.resolve(__dirname, "..", "..");
  const sandboxDir = path.join(rootDir, "examples", "vulnerable-target");

  printBanner();

  const vulnReport = await runProjectScan({
    targetPath: sandboxDir,
    targetLabel: "sandbox-vulneravel",
    checkDependenciesOnline: !offline,
  });
  printStepOne(vulnReport);
  printStepTwo(vulnReport);

  const selfReport = await runProjectScan({
    targetPath: rootDir,
    targetLabel: "hexward-core",
    checkDependenciesOnline: false,
  });
  printStepThree(selfReport);

  if (!autoOnly) {
    await launchDemoBrowser();
  }
}
