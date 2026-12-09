<div align="center">

<img src="./docs/assets/banner.svg" alt="HEXWARD — AppSec & Architecture Workbench" width="100%" />

<br />

<p>
  <a href="https://github.com/fox0-dev/hexward/actions">
    <img src="https://github.com/fox0-dev/hexward/actions/workflows/ci.yml/badge.svg" alt="Status da Pipeline CI" />
  </a>
  <img src="https://img.shields.io/badge/Versao-2.0.0-6366f1?style=flat-square&labelColor=121722" alt="HexWard 2.0.0" />
  <img src="https://img.shields.io/badge/Node.js-%3E%3D18.18-10b981?style=flat-square&labelColor=121722" alt="Node.js >= 18.18" />
  <img src="https://img.shields.io/badge/TypeScript-5.7_AST_Taint-3b82f6?style=flat-square&labelColor=121722" alt="TypeScript 5.7 AST Taint" />
  <img src="https://img.shields.io/badge/Subdependencias-Zero-38bdf8?style=flat-square&labelColor=121722" alt="Zero subdependências" />
  <img src="https://img.shields.io/badge/Padroes-SARIF_2.1_%2B_CycloneDX_1.5-eab308?style=flat-square&labelColor=121722" alt="SARIF 2.1.0 & CycloneDX 1.5" />
  <img src="https://img.shields.io/badge/MCP_Server-Integrado-a855f7?style=flat-square&labelColor=121722" alt="MCP Server Nativo" />
  <a href="./LICENSE">
    <img src="https://img.shields.io/badge/Licenca-MIT-e8eef7?style=flat-square&labelColor=121722" alt="Licença MIT" />
  </a>
</p>

<p>
  <a href="#por-que-o-hexward-existe">Propósito</a> ·
  <a href="#como-instalar-e-usar">Como Instalar</a> ·
  <a href="#workbench-web-autoinformativo">Workbench Interativo</a> ·
  <a href="#uso-via-cli-e-github-actions">CLI &amp; CI/CD</a> ·
  <a href="#engenharia-do-motor-e-fórmulas">Engenharia &amp; Matemática</a> ·
  <a href="#catálogo-de-regras">Regras</a>
</p>

</div>

---

## Por que o HEXWARD existe

Ferramentas corporativas de segurança estática costumam exigir servidores pesados, contas em nuvem ou configurações extensas antes de mostrar o primeiro alerta — enquanto linters comuns ignoram vazamentos de credenciais por entropia, vulnerabilidades em dependências (`CVEs`) e degradação arquitetural.

O **HEXWARD 2.0** unifica **segurança de aplicações (AppSec)**, **rastreamento de fluxo de dados por compilador (`AST Taint Tracking`)**, **auto-cura verificada com IA** e **qualidade arquitetural** em uma plataforma local, autônoma e imediata:

- **AST Taint Tracking Inter-Variáveis + Detector de Riscos de IA**: rastreia o caminho completo `Fonte -> Variáveis Intermediárias -> Sink` (eliminando falsos positivos quando há sanitizadores como `parseInt`/`Number`), detecta *LLM Prompt Injection*, `jwt.decode` sem verificação, SSRF e inspeciona Python, PowerShell, Shell e Dockerfiles.
- **Auto-Cura em Circuito Fechado + Cortina Visual Antes/Depois**: valida a sintaxe via compilador TypeScript na memória antes de aplicar correções no disco, cria snapshot automático com **Rollback em 1 clique** e suporta **Ollama Local**, **OpenAI/Groq/OpenRouter** e **Google Gemini** (com teste de Ping ao vivo).
- **Modo Sentinela em Tempo Real (`SSE`) + Máquina do Tempo Git**: monitora `Ctrl+S` no seu editor atualizando nota e radar automaticamente em milissegundos, além de um *Time-Scrubber* interativo a 60fps.
- **Interface Bilíngue (`Linguagem Simples` <-> `Modo Engenheiro`)**: tela de apresentação inicial onde qualquer iniciante ou engenheiro sênior escolhe o nível de explicação, unindo *Inline Peek* (estilo Linear), caminho interativo (estilo Wiz) e cortina comparadora.
- **Raio-X de Superfície de API, Ciclos, SBOM CycloneDX 1.5 & Servidor MCP Nativo**: mapeia rotas HTTP expostas, calcula o *Blast Radius* de cada falha, instala *Git Pre-Commit Hook* em 1 clique, exporta **CycloneDX 1.5 / Certificado HTML / Badge SVG / SARIF 2.1.0** e roda como **MCP Server (`npx hexward mcp`)** para Cursor, VS Code e Claude Code — mantendo **zero subdependências** e nota **100/100 `A+`** na própria auto-auditoria.

<p align="center">
  <img src="./docs/assets/pipeline-flow.svg" alt="Fluxo de inspeção em 4 estágios do Hexward" width="100%" />
</p>

---

## Como Instalar e Usar

### 1. Pré-requisitos (caso ainda não tenha no computador)
- **Node.js `18.18+`** (`20 LTS` ou `22 LTS` recomendados):
  - **Mais fácil:** baixe e instale pelo site oficial [nodejs.org](https://nodejs.org/) (clique no botão **LTS** e avance até concluir).
  - *Ou via terminal Windows (`winget`):* `winget install OpenJS.NodeJS.LTS`
- **Git** *(opcional — necessário apenas se quiser clonar pelo terminal ou analisar links do GitHub)*:
  - Baixe em [git-scm.com](https://git-scm.com/downloads) ou rode no Windows: `winget install Git.Git`

### 2. Baixar e Abrir o HexWard (3 comandos)
Abra o terminal (**PowerShell**, **CMD** ou **Terminal**) e rode:

```bash
git clone https://github.com/fox0-dev/hexward.git
cd hexward
npm install
npm start
```

> **Sem Git instalado?** Clique no botão verde **`<> Code` -> `Download ZIP`** no topo desta página, extraia a pasta, abra o terminal dentro dela e rode apenas `npm install` e depois `npm start`.

Assim que rodar `npm start`, **o site abre sozinho no seu navegador** (`http://127.0.0.1:4040`) — sem precisar criar conta nem configurar chave de API. Se quiser ver uma demonstração rápida direto com projeto de teste, basta clicar em **Projeto Demo** na tela inicial (ou rodar `npm run demo`).

---

## Workbench Web Autoinformativo

<p align="center">
  <img src="./docs/assets/workbench-preview.svg" alt="Prévia visual do Hexward Workbench" width="100%" />
</p>

Projetado em módulos ES nativos sob `Content-Security-Policy` rigorosa (`script-src 'self'; style-src 'self'`, zero `'unsafe-inline'`), o painel foi pensado para ser **intuitivo desde o primeiro acesso**, mesmo para quem nunca operou uma ferramenta de SAST:

1. **Tour Interativo Guiado & Glossário Integrado**: um assistente passo a passo percorre as 5 áreas da plataforma explicando na prática o significado de `AST`, `Entropia de Shannon`, `CWE`, `OWASP`, `Complexidade Ciclomática` e `SARIF`.
2. **Radar Animado & Simulador de Impacto (*What-If*)**: marque qualquer vulnerabilidade como corrigida na Visão Executiva e veja instantaneamente quantos pontos seu projeto ganhará e para qual conceito (`F` até `A+`) ele subirá.
3. **Inspetor com *Split Diff* e Triagem Local**: compare o código vulnerável com a proposta de correção lado a lado usando o **gerador determinístico offline** ou conectando opcionalmente seu **Ollama local (`127.0.0.1:11434`)**, **OpenAI** ou **Google Gemini**.
4. **Mapa de Calor (*Treemap*) & Explorador de Código**: visualize os módulos mais complexos ou críticos proporcionalmente e clique em qualquer bloco para ler o código-fonte completo com marcação nas linhas afetadas.
5. **Paleta de Comandos Rápida (`Ctrl+K`)**: salte entre arquivos, alterne entre os temas *Graphite Dark* e *Paper Light* ou dispare exportações sem tirar as mãos do teclado.

<details>
<summary><strong>Comparativo ao vivo: o que o comando <code>npm run demo</code> demonstra na prática (clique para expandir)</strong></summary>
<br />

| Alvo Analisado | Tempo Médio | Achados Capturados | Pontuação & Conceito |
| :--- | :---: | :--- | :---: |
| `examples/vulnerable-target` (Sandbox) | `~35 ms` | SQL Injection (`SAST-001`), Command Injection (`SAST-002`), Segredo de alta entropia, `shell=True` em Python, script `postinstall` suspeito e CVEs reais no OSV.dev | **Baixa (`F` / `D`)** |
| Repositório do próprio `hexward` (`Self-Audit`) | `~80 ms` | `0` vulnerabilidades, `0` segredos expostos, `0` clones de código, todos os módulos abaixo de 450 linhas e complexidade controlada | **`100/100 (A+)`** |

</details>

---

## Uso via CLI e GitHub Actions

Além do painel visual, o binário `hexward` atua como *quality gate* rápido em terminais locais e esteiras de integração contínua:

```bash
# Compila o projeto TypeScript
npm run build

# Escaneia uma pasta local exibindo tabela formatada no terminal
node dist/cli/index.js scan ./meu-projeto

# Clona de forma isolada e audita qualquer repositorio publico do GitHub
node dist/cli/index.js scan https://github.com/usuario/repositorio

# Exporta relatorio SARIF 2.1.0 e reprova o pipeline (exit 1) se houver risco HIGH ou CRITICAL
node dist/cli/index.js scan . --format sarif --out hexward.sarif --fail-on high

# Execucao 100% isolada de rede (ignora consulta de CVEs no OSV.dev)
node dist/cli/index.js scan . --offline
```

<details>
<summary><strong>Ver workflow pronto para integrar com a aba Security (Code Scanning) do GitHub Actions</strong></summary>
<br />

```yaml
name: Auditoria AppSec Hexward

on:
  push:
    branches: ["main"]
  pull_request:
    branches: ["main"]

permissions:
  contents: read
  security-events: write

jobs:
  appsec-scan:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v4

      - uses: actions/setup-node@v4
        with:
          node-version: 22

      - name: Executar varredura estática e gerar SARIF 2.1.0
        run: |
          npx --yes github:fox0-dev/hexward scan . --format sarif --out hexward.sarif --fail-on high

      - name: Publicar apontamentos no GitHub Security
        uses: github/codeql-action/upload-sarif@v3
        if: always()
        with:
          sarif_file: hexward.sarif
```

</details>

---

## Engenharia do Motor e Fórmulas

```mermaid
flowchart LR
    subgraph Entrada["Camada de Entrada"]
        CLI["CLI & Demo Interativa (src/cli)"]
        SRV["Servidor HTTP Seguro (src/server)"]
        WEB["Workbench ES Modules (public/)"]
    end

    subgraph Motores["Analisadores Estaticos (src/analyzers)"]
        AST["AST TS/JS + Poliglota"]
        SEC["Assinaturas + Shannon"]
        ARC["Complexidade + Monolitos"]
        DUP["Hashes de Clones"]
        DEP["Manifestos + OSV.dev"]
    end

    subgraph Saidas["Consolidacao & Remediacao"]
        SCR["Score Ponderado (0-100)"]
        OUT["SARIF 2.1.0 / Markdown / JSON"]
        REM["Patches Offline / Ollama / API"]
    end

    WEB <--> SRV
    CLI & SRV --> AST & SEC & ARC & DUP & DEP --> SCR
    SCR --> OUT & REM
```

<details>
<summary><strong>Entenda o cálculo matemático de Entropia de Shannon e da Nota Geral (clique para expandir)</strong></summary>
<br />

### 1. Detecção de Segredos por Entropia de Shannon (`src/analyzers/secrets.ts`)
Chaves e tokens gerados criptograficamente possuem distribuição de caracteres muito mais uniforme do que palavras humanas ou caminhos de arquivos. Para cada literal atribuído a identificadores sensíveis, o motor calcula:

$$H(X) = -\sum_{i=1}^{n} p(x_i) \log_2 p(x_i)$$

Onde $p(x_i)$ representa a frequência relativa do caractere $x_i$ na string avaliada. Literais com $H(X) \ge 3.75\text{ bits/caractere}$ (descartando UUIDs, hashes públicos de integridade e placeholders) são sinalizados como potenciais credenciais hardcoded (`SEC-011`) e mascarados na interface.

### 2. Nota Ponderada por Domínio (`src/core/scoring.ts`)
Cada apontamento deduz pontos dentro de sua respectiva dimensão (`critical = 26`, `high = 14`, `medium = 6`, `low = 2`), e o índice global combina os quatro pilares:

$$\text{Score} = \text{round}(0.38 \cdot S_{\text{SAST}} + 0.30 \cdot S_{\text{Segredos}} + 0.18 \cdot S_{\text{Arquitetura}} + 0.14 \cdot S_{\text{Deps}})$$

</details>

<details>
<summary><strong>Comparativo direto com outras categorias de ferramentas</strong></summary>
<br />

| Recurso | HEXWARD | Ferramentas SAST SaaS | Linters de Código (`ESLint` / `Pylint`) |
| :--- | :---: | :---: | :---: |
| **Execução 100% local sem cadastro** | **Sim** | Não (exige conta/upload) | Sim |
| **SAST via AST + Caça a Segredos por Entropia** | **Sim** | Sim | Parcial (sem entropia nativa) |
| **Consulta de CVEs reais (OSV.dev) + Supply-Chain** | **Sim** | Pago / Separado | Não |
| **Complexidade Ciclomática + Detector de Clones** | **Sim** | Raramente | Parcial |
| **Workbench Web com Simulador What-If & Tour Guiado** | **Sim** | Somente na nuvem | Não |
| **Patches Lado a Lado Offline + Suporte a Ollama** | **Sim** | Apenas nuvem proprietária | Não |

</details>

---

## Catálogo de Regras

<details open>
<summary><strong>Tabela completa das regras verificadas pelo motor (clique para recolher/expandir)</strong></summary>
<br />

| Código | Domínio | O que é inspecionado | Severidade |
| :--- | :--- | :--- | :---: |
| `SEC-000` | Segredos | Arquivo `.env` versionado ou esquecido no pacote distribuído | `high` |
| `SEC-001..009` | Segredos | Chaves privadas PEM, AWS, GitHub, Discord, Stripe, OpenAI, Gemini e Slack | `critical` / `high` |
| `SEC-010` | Segredos | String de conexão (`postgres`, `mysql`, `mongodb`, `redis`) com senha embutida | `high` |
| `SEC-011` | Segredos | Literal de alta entropia ($H \ge 3.75$ bits/char) atribuído a variável sensível | `high` |
| `SAST-001` | SAST (AST) | Query SQL construída por concatenação ou *template literal* interpolado (`CWE-89`) | `critical` |
| `SAST-002` | SAST (AST) | Execução arbitrária de código ou comando de sistema (`eval`, `Function`, `exec`) | `critical` |
| `SAST-003` | SAST (AST) | Injeção em DOM via `innerHTML`, `outerHTML` ou `document.write` (`CWE-79`) | `medium` |
| `SAST-004` | SAST (AST) | Rota de Webhook recebendo payload sem validação criptográfica HMAC | `high` |
| `SAST-005` | SAST (AST) | Comparação direta (`===`) de segredo/token vulnerável a *Timing Attack* | `medium` |
| `SAST-006` | SAST (AST) | Uso de `md5`/`sha1` ou `Math.random()` em contexto de segurança | `high` / `medium` |
| `SAST-007` | SAST (AST) | Desativação de verificação de certificado TLS (`rejectUnauthorized: false`) | `medium` |
| `SAST-008` | SAST (AST) | Leitura/escrita em disco concatenando parâmetros da requisição (`Path Traversal`) | `high` |
| `SAST-101..106` | Poliglota | `subprocess(..., shell=True)`, `pickle.loads`, SQL em f-string, `Invoke-Expression`, `curl \| sh` | `critical`..`low` |
| `ARCH-001` | Arquitetura | Arquivo monolítico acima de `450` linhas recomendadas | `high` / `medium` |
| `ARCH-002` | Arquitetura | HTML acoplando excesso de `<script>` ou `<style>` inline | `high` / `medium` |
| `ARCH-003` | Arquitetura | Função ou método com complexidade ciclomática acima de `20` | `high` / `medium` |
| `DUP-001` | Duplicação | Bloco de código repetido entre módulos distintos (*sliding window*) | `low` |
| `DEP-001..002` | Supply-Chain | Versão coringa (`*`/`latest`) ou script `postinstall` executando download externo | `high` / `medium` |
| `DEP-003` | Supply-Chain | Vulnerabilidade conhecida publicada na base OSV.dev para a versão instalada | Variável |

</details>

Falsos positivos pontuais ou casos intencionais documentados podem ser suprimidos na linha correspondente com `// hexward-ignore` (ou `# hexward-ignore`).

---

## Qualidade, Testes e Auto-Auditoria

A suíte automatizada (`node:test`) valida os analisadores estáticos, os cabeçalhos de segurança HTTP (`CSP`, proteção Anti-CSRF e bloqueio de *Path Traversal*) e executa o próprio `hexward` contra sua base de código exigindo pontuação máxima:

```bash
npm test
npm run self-check
```

## Documentação Complementar e Licença

- Guia de contribuição e arquitetura para novos analisadores: [CONTRIBUTING.md](./CONTRIBUTING.md)
- Política de reporte responsável e garantias de privacidade local: [SECURITY.md](./SECURITY.md)
- Distribuído sob a licença [MIT](./LICENSE) — desenvolvido por [Fox0](https://github.com/fox0-dev).
