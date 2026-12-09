import { computeBlastRadius } from "../analyzers/surface";
import { ApiEndpointInfo, Finding, TaintStep } from "../types";

interface SimpleCopy {
  title: string;
  desc: string;
  rec: string;
}

const RULE_SIMPLE_MAP: Record<string, SimpleCopy> = {
  "SAST-001": {
    title: "Banco de dados aceitando comandos digitados por visitantes",
    desc: "Um valor externo foi colado direto dentro de uma consulta ao banco de dados, permitindo ler ou alterar dados sem permissão.",
    rec: "Separe o comando do banco e envie os dados como parâmetros protegidos ($1, ?).",
  },
  "SAST-002": {
    title: "Execução de comando de sistema aberta para textos externos",
    desc: "O programa interpreta texto dinâmico como comando direto no servidor.",
    rec: "Substitua eval()/exec() por funções fixas ou execFile() com lista fechada de argumentos.",
  },
  "SAST-003": {
    title: "Página inserindo HTML sem filtro (risco de script no navegador)",
    desc: "Conteúdo externo pode injetar scripts na tela de outros usuários.",
    rec: "Prefira textContent em vez de innerHTML ou limpe o texto antes de exibir.",
  },
  "SAST-004": {
    title: "Endereço de Webhook aceitando avisos sem conferir assinatura",
    desc: "Qualquer pessoa que descobrir essa rota pode enviar eventos falsos sem bloqueio.",
    rec: "Confira a assinatura HMAC enviada no cabeçalho antes de aceitar a requisição.",
  },
  "SAST-005": {
    title: "Comparação de senha ou chave vulnerável a medição de tempo",
    desc: "Comparar segredos com '===' permite deduzir caracteres medindo o tempo de resposta.",
    rec: "Compare chaves usando crypto.timingSafeEqual() em tempo constante.",
  },
  "SAST-006": {
    title: "Código secreto gerado com sorteio simples (Math.random) ou hash antigo",
    desc: "Math.random() e MD5/SHA1 podem ser previstos por computadores modernos.",
    rec: "Use crypto.randomUUID() ou crypto.randomBytes() e hash SHA-256.",
  },
  "SAST-007": {
    title: "Conexão HTTPS aceitando certificados sem verificação de segurança",
    desc: "Desativar a conferência do certificado permite interceptação de dados na rede.",
    rec: "Mantenha rejectUnauthorized como true nas conexões externas.",
  },
  "SAST-008": {
    title: "Leitura de arquivos do computador controlada pelo visitante",
    desc: "Um usuário pode enviar '../' no nome do arquivo para tentar abrir pastas privadas fora do sistema.",
    rec: "Valide o caminho final com path.resolve() garantindo que ele permaneça dentro da pasta permitida.",
  },
  "SAST-101": {
    title: "Script Python chamando o terminal aberto (shell=True)",
    desc: "Passar comandos com shell=True permite executar instruções extras indesejadas.",
    rec: "Passe os argumentos em lista e mantenha shell=False.",
  },
  "SAST-102": {
    title: "Carregamento inseguro de dados em Python (pickle ou yaml sem trava)",
    desc: "Ler dados externos sem SafeLoader permite rodar código oculto no arquivo.",
    rec: "Prefira JSON ou utilize yaml.safe_load().",
  },
  "SAST-103": {
    title: "Consulta ao banco em Python montada com texto colado",
    desc: "Colar variáveis direto no SQL permite alterar a consulta feita ao banco.",
    rec: "Envie os valores separados usando parâmetros (%s ou ?) do driver.",
  },
  "SAST-104": {
    title: "Script PowerShell executando texto livre como comando (Invoke-Expression)",
    desc: "Qualquer texto recebido é rodado como script direto no sistema.",
    rec: "Use chamadas diretas de comandos com parâmetros tipados.",
  },
  "SAST-105": {
    title: "Download da internet executado direto no terminal sem conferência",
    desc: "Baixar e rodar um script direto (curl | sh) executa o arquivo sem verificar se foi adulterado.",
    rec: "Baixe o arquivo primeiro, confira o hash SHA-256 oficial e só depois execute.",
  },
  "SAST-106": {
    title: "Container Docker usando versão aberta (:latest) ou usuário irrestrito",
    desc: "Usar ':latest' pode puxar mudanças inesperadas em produção.",
    rec: "Fixe uma versão exata da imagem e defina um usuário sem privilégio root.",
  },
  "DEP-001": {
    title: "Biblioteca instalada sem versão fixa no projeto",
    desc: "Deixar '*' ou 'latest' instala qualquer versão futura sem revisão.",
    rec: "Defina uma versão fixa no package.json (ex.: ^1.2.0).",
  },
  "DEP-002": {
    title: "Biblioteca roda comandos externos automaticamente durante a instalação",
    desc: "O pacote dispara terminal ou rede assim que alguém roda npm install.",
    rec: "Revise os scripts preinstall/postinstall antes de manter essa dependência.",
  },
  "DEP-003": {
    title: "Biblioteca externa desatualizada com falha conhecida",
    desc: "Esta versão possui alerta público de segurança e já tem atualização oficial.",
    rec: "Atualize o pacote para a versão corrigida sugerida.",
  },
  "ARCH-001": {
    title: "Arquivo muito extenso concentrando várias responsabilidades",
    desc: "Arquivos longos dificultam leitura rápida e manutenção segura.",
    rec: "Divida este arquivo em módulos menores e independentes.",
  },
  "ARCH-002": {
    title: "Arquivo HTML concentrando muito JavaScript e CSS misturados",
    desc: "Misturar lógica e estilo grandes no HTML dificulta organização e proteção CSP.",
    rec: "Separe o estilo em arquivo .css e o código em módulo .js externo.",
  },
  "ARCH-003": {
    title: "Função com muitas ramificações seguidas (difícil de testar)",
    desc: "Existem muitos blocos condicionais aninhados na mesma função.",
    rec: "Extraia partes dessa lógica em funções auxiliares menores.",
  },
  "ARCH-004": {
    title: "Dois arquivos importando um ao outro em círculo",
    desc: "Essa dependência circular pode gerar falhas sutis ao carregar módulos.",
    rec: "Mova os itens compartilhados para um terceiro arquivo separado.",
  },
  "DUP-001": {
    title: "Trecho de código repetido em dois arquivos diferentes",
    desc: "Manter cópias idênticas aumenta o risco de corrigir um lado e esquecer o outro.",
    rec: "Extraia o trecho comum para uma função compartilhada.",
  },
};

function buildFallbackSimpleCopy(f: Finding): SimpleCopy {
  if (f.category === "secrets") {
    return {
      title: `Chave ou senha deixada visível no arquivo (${f.file})`,
      desc: "Uma credencial real foi encontrada no código (mascarada automaticamente aqui) e não deve ir para o Git.",
      rec: "Mova esse valor para variáveis de ambiente (.env) e gere uma nova chave no serviço.",
    };
  }
  return RULE_SIMPLE_MAP[f.ruleId] || {
    title: f.simpleTitle || f.title,
    desc: f.simpleDescription || f.description,
    rec: f.simpleRecommendation || f.recommendation,
  };
}

function buildDefaultTaintSteps(f: Finding, simple: SimpleCopy): TaintStep[] {
  const highlighted = f.snippet.find((s) => s.highlight) || f.snippet[0];
  const codeLine = highlighted ? highlighted.content.trim().slice(0, 72) : `${f.file}:${f.line}`;

  if (f.category === "secrets") {
    return [
      {
        stage: "source",
        label: `1. Literal Detectado (:${f.line})`,
        simpleLabel: "1. Chave no Arquivo",
        detail: `Credencial ou token de alta entropia localizado em ${f.file}:${f.line}.`,
        simpleDetail: "Encontramos uma senha ou chave escrita diretamente nessa linha.",
        line: f.line,
        code: codeLine,
      },
      {
        stage: "propagation",
        label: "2. Mascaramento Local",
        simpleLabel: "2. Valor Ocultado",
        detail: "Trecho sensível redigido em memória via maskSecretValue.",
        simpleDetail: "Ocultamos parte do valor na tela para evitar exposição acidental.",
        line: f.line,
        code: "maskSecretValue() -> ****",
      },
      {
        stage: "sink",
        label: "3. Isolamento em Env",
        simpleLabel: "3. Mover para .env",
        detail: "Substituir literal hardcoded por leitura de variável de ambiente.",
        simpleDetail: "Guarde a chave no .env fora do controle de versão.",
        line: f.line,
        code: "process.env.SECRET_KEY",
      },
    ];
  }

  const patchPlusLine = (f.suggestedPatch || "")
    .split(/\r?\n/)
    .find((l) => l.startsWith("+") && !l.startsWith("+++"));

  return [
    {
      stage: "source",
      label: `1. Local (${f.file}:${f.line})`,
      simpleLabel: "1. Onde Está",
      detail: `Regra ${f.ruleId}${f.cwe ? ` (${f.cwe})` : ""} identificada na linha ${f.line}.`,
      simpleDetail: `Localizado em ${f.file} na linha ${f.line}.`,
      line: f.line,
      code: codeLine,
    },
    {
      stage: "propagation",
      label: `2. Causa (${f.category.toUpperCase()})`,
      simpleLabel: "2. Por Que Ocorre",
      detail: f.description.slice(0, 130),
      simpleDetail: simple.desc.slice(0, 130),
      line: f.line,
      code: codeLine,
    },
    {
      stage: "sink",
      label: "3. Correção Recomendada",
      simpleLabel: "3. Como Resolver",
      detail: f.recommendation.slice(0, 130),
      simpleDetail: simple.rec.slice(0, 130),
      line: f.line,
      code: (patchPlusLine ? patchPlusLine.slice(1).trim() : simple.rec).slice(0, 72),
    },
  ];
}

function synthesizeFallbackDiff(f: Finding, simple: SimpleCopy): string {
  if (f.suggestedPatch) return f.suggestedPatch;
  const target = f.snippet.find((s) => s.highlight) || f.snippet[0];
  const raw = target ? target.content : `// ${f.file}:${f.line}`;
  const indent = /^(\s*)/.exec(raw)?.[1] || "";

  if (f.category === "secrets") {
    const varMatch = /^(\s*(?:const|let|var|export\s+const)?\s*[A-Za-z0-9_]+)\s*[:=]/.exec(raw);
    if (varMatch) {
      const envName = varMatch[1].trim().split(/\s+/).pop()?.replace(/([a-z])([A-Z])/g, "$1_$2").toUpperCase() || "APP_SECRET";
      return `-${raw}\n+${varMatch[1]} = process.env.${envName} || "";`;
    }
  }
  return `-${raw}\n+${indent}// Ajuste recomendado: ${simple.rec}\n+${raw}`;
}

export function enrichFindingsForV2(
  findings: Finding[],
  reverseImports: Map<string, Set<string>>,
  routesByFile: Map<string, ApiEndpointInfo[]>
): Finding[] {
  return findings.map((f) => {
    const copy = buildFallbackSimpleCopy(f);
    const blast = computeBlastRadius(f.file, reverseImports, routesByFile);
    const diff = synthesizeFallbackDiff(f, copy);

    return {
      ...f,
      simpleTitle: f.simpleTitle || copy.title,
      simpleDescription: f.simpleDescription || copy.desc,
      simpleRecommendation: f.simpleRecommendation || copy.rec,
      suggestedPatch: diff,
      taintFlow: f.taintFlow && f.taintFlow.length >= 3 ? f.taintFlow : buildDefaultTaintSteps(f, copy),
      blastRadius: blast,
    };
  });
}
