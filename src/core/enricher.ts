import { ApiEndpointInfo, Finding, TaintStep } from "../types";
import { computeBlastRadius } from "../analyzers/surface";

interface SimpleCopy {
  title: string;
  desc: string;
  rec: string;
}

const RULE_SIMPLE_MAP: Record<string, SimpleCopy> = {
  "SAST-001": {
    title: "Banco de dados aceitando comandos digitados por visitantes",
    desc: "Um valor externo foi colado direto dentro de uma consulta ao banco de dados, permitindo ler ou alterar tabelas sem permissão.",
    rec: "Separe o comando do banco e envie os dados como parâmetros protegidos ($1, ?).",
  },
  "SAST-002": {
    title: "Execução de código ou comando de sistema aberto para entradas externas",
    desc: "O programa interpreta texto dinâmico como comando direto no servidor, abrindo brecha grave de controle remoto.",
    rec: "Evite eval()/exec() com texto aberto; use funções fixas ou execFile() com lista de argumentos.",
  },
  "SAST-003": {
    title: "Página inserindo HTML sem filtro (risco de scripts maliciosos no navegador)",
    desc: "Conteúdo externo pode injetar scripts na tela de outros usuários e roubar sessões ativas.",
    rec: "Use textContent em vez de innerHTML ou limpe o texto antes de exibir.",
  },
  "SAST-004": {
    title: "Rota de Webhook aceitando avisos falsos sem conferir assinatura",
    desc: "Qualquer pessoa que descobrir o endereço do webhook pode enviar eventos falsos (ex.: pagamento aprovado) sem bloqueio.",
    rec: "Valide a assinatura criptográfica HMAC enviada no cabeçalho antes de processar o evento.",
  },
  "SAST-005": {
    title: "Comparação de senha ou token vulnerável a medição de tempo",
    desc: "Comparar segredos com '===' permite adivinhar caracteres medindo microssegundos de resposta.",
    rec: "Use crypto.timingSafeEqual() para comparar chaves e tokens em tempo constante.",
  },
  "SAST-006": {
    title: "Código de segurança gerado com sorteio previsível (Math.random) ou hash fraco",
    desc: "Math.random() e MD5/SHA1 podem ser previstos por computadores modernos para descobrir tokens.",
    rec: "Gere códigos secretos com crypto.randomBytes() ou crypto.randomUUID() e use SHA-256+.",
  },
  "SAST-007": {
    title: "Leitura de arquivos do computador controlada pelo visitante",
    desc: "Um usuário pode digitar '../' no nome do arquivo para tentar ler pastas privadas fora do sistema.",
    rec: "Limpe o nome com path.basename() e confirme que o caminho continua dentro da pasta permitida.",
  },
  "SAST-101": {
    title: "Script Python chamando o terminal com shell aberto (shell=True)",
    desc: "Passar comandos com shell=True permite que textos maliciosos rodem programas extras no servidor.",
    rec: "Use lista de argumentos separada e mantenha shell=False.",
  },
  "SAST-102": {
    title: "Carregamento inseguro de dados em Python (pickle / yaml sem trava)",
    desc: "Ler dados externos com pickle ou yaml.load comum permite executar código escondido dentro do arquivo.",
    rec: "Troque por JSON ou use yaml.safe_load().",
  },
  "SAST-103": {
    title: "Consulta ao banco em Python montada colando texto aberto",
    desc: "Colar variáveis direto no texto SQL permite que invasores alterem a pergunta feita ao banco.",
    rec: "Passe os valores separados usando parâmetros (%s ou ?) do driver do banco.",
  },
  "DEP-001": {
    title: "Biblioteca instalada sem versão travada (pode mudar sozinha e quebrar)",
    desc: "Usar '*' ou 'latest' baixa qualquer atualização futura sem revisão prévia.",
    rec: "Trave uma versão específica no package.json (ex.: ^1.2.0).",
  },
  "DEP-002": {
    title: "Pacote executa comandos de internet ou terminal durante a instalação",
    desc: "Um script automático roda comandos externos assim que alguém digita npm install.",
    rec: "Revise os scripts preinstall/postinstall e remova downloads automáticos não auditados.",
  },
  "DEP-003": {
    title: "Biblioteca externa desatualizada com falha de segurança conhecida",
    desc: "Esta versão possui um alerta oficial público e já conta com correção disponível.",
    rec: "Atualize o pacote para a versão segura indicada abaixo.",
  },
  "ARCH-001": {
    title: "Arquivo grande demais concentrando muitas tarefas ao mesmo tempo",
    desc: "Arquivos muito longos ficam difíceis de dar manutenção e escondem erros com facilidade.",
    rec: "Divida este arquivo em módulos menores, cada um cuidando de uma parte clara.",
  },
  "ARCH-002": {
    title: "Página HTML misturando muito código JavaScript e CSS no mesmo arquivo",
    desc: "Misturar tudo no HTML dificulta a proteção contra scripts invasores (CSP) e a organização.",
    rec: "Separe os estilos em arquivos .css e a lógica em arquivos .js dedicados.",
  },
  "ARCH-003": {
    title: "Função com caminhos demais (difícil de entender e testar)",
    desc: "Há muitos 'if/loops' seguidos dentro da mesma função, aumentando a chance de bugs.",
    rec: "Quebre essa função grande em 2 ou 3 funções auxiliares menores.",
  },
  "DUP-001": {
    title: "Trecho de código copiado e colado em dois lugares diferentes",
    desc: "Quando você precisar corrigir um defeito nesse trecho, corre o risco de esquecer a outra cópia.",
    rec: "Reúna esse código repetido em uma única função reaproveitável.",
  },
};

function buildFallbackSimpleCopy(f: Finding): SimpleCopy {
  if (f.category === "secrets") {
    return {
      title: `Chave secreta ou senha deixada visível dentro do arquivo (${f.file})`,
      desc: "Uma credencial real ficou escrita direto no código (já mascarada aqui por segurança) e pode vazar se enviada ao Git.",
      rec: "Mova essa senha para um arquivo .env fora do Git e gere uma nova chave no painel do serviço.",
    };
  }
  return RULE_SIMPLE_MAP[f.ruleId] || {
    title: f.title,
    desc: f.description,
    rec: f.recommendation,
  };
}

function buildDefaultTaintSteps(f: Finding, simple: SimpleCopy): TaintStep[] {
  const highlighted = f.snippet.find((s) => s.highlight) || f.snippet[0];
  const codeLine = highlighted ? highlighted.content.trim().slice(0, 90) : `${f.file}:${f.line}`;

  if (f.category === "secrets") {
    return [
      {
        stage: "source",
        label: `1. Literal Detectado (:${f.line})`,
        simpleLabel: "1. Senha no Código",
        detail: `Padrão de credencial ou alta entropia de Shannon localizado em ${f.file}:${f.line}.`,
        simpleDetail: "Encontramos uma chave escrita diretamente dentro do arquivo.",
        line: f.line,
        code: codeLine,
      },
      {
        stage: "propagation",
        label: "2. Redação Automática",
        simpleLabel: "2. Proteção Local",
        detail: "Valor censurado em memória via maskSecretValue para impedir vazamento em logs.",
        simpleDetail: "O HexWard escondeu o meio da senha automaticamente para te proteger.",
        line: f.line,
        code: "maskSecretValue(...) -> ****",
      },
      {
        stage: "sink",
        label: "3. Risco em Repositório",
        simpleLabel: "3. Risco no Git",
        detail: "Caso versionada no histórico Git, a credencial fica exposta a clones e pipelines.",
        simpleDetail: "Se subir para a internet, qualquer pessoa com acesso poderá usar sua conta.",
        line: f.line,
        code: "process.env.SECRET_KEY",
      },
    ];
  }

  return [
    {
      stage: "source",
      label: `1. Local (${f.file}:${f.line})`,
      simpleLabel: "1. Onde Está",
      detail: `Regra ${f.ruleId}${f.cwe ? ` (${f.cwe})` : ""} acionada na linha ${f.line}.`,
      simpleDetail: `Localizado no arquivo ${f.file} na linha ${f.line}.`,
      line: f.line,
      code: codeLine,
    },
    {
      stage: "propagation",
      label: `2. Padrão (${f.category.toUpperCase()})`,
      simpleLabel: "2. O Que Acontece",
      detail: f.description.slice(0, 125),
      simpleDetail: simple.desc.slice(0, 125),
      line: f.line,
      code: codeLine,
    },
    {
      stage: "sink",
      label: "3. Remediação Segura",
      simpleLabel: "3. Como Blindar",
      detail: f.recommendation.slice(0, 125),
      simpleDetail: simple.rec.slice(0, 125),
      line: f.line,
      code: (f.suggestedPatch || simple.rec).split(/\r?\n/).pop() || simple.rec,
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
  return `-${raw}\n+${indent}// Correcao: ${simple.rec}\n+${raw}`;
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
