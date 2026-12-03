<div align="center">
  <img src="./docs/assets/banner.svg" alt="hexward banner" width="100%">

  <p>
    <a href="https://github.com/fox0-dev/hexward/actions"><img src="https://github.com/fox0-dev/hexward/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
    <img src="https://img.shields.io/badge/node-%3E%3D18.18-339933.svg" alt="Node.js">
    <img src="https://img.shields.io/badge/TypeScript-5.7-3178C6.svg" alt="TypeScript">
    <img src="https://img.shields.io/badge/SARIF-2.1.0-0ea5e9.svg" alt="SARIF 2.1.0">
    <a href="./LICENSE"><img src="https://img.shields.io/badge/license-MIT-blue.svg" alt="MIT License"></a>
  </p>

  <p>
    <a href="#visão-geral">Visão Geral</a> ·
    <a href="#instalação-e-uso-rápido">Uso Rápido</a> ·
    <a href="#workbench-interativo">Workbench Web</a> ·
    <a href="#interface-de-linha-de-comando-cli">CLI &amp; CI/CD</a> ·
    <a href="#catálogo-de-regras">Regras</a> ·
    <a href="./CONTRIBUTING.md">Contribuindo</a>
  </p>
</div>

---

## Visão Geral

**hexward** é uma ferramenta open-source de auditoria estática voltada a desenvolvedores e equipes de segurança de aplicações (**AppSec**). Ela unifica em um único binário leve:

1. **SAST baseado em AST** (`ts.createSourceFile`) para JavaScript/JSX/TypeScript/TSX e analisadores estáticos para Python, PowerShell, Shell e Dockerfile;
2. **Detecção de credenciais expostas** combinando assinaturas de provedores de nuvem/mensageria com cálculo matemático de **entropia de Shannon**;
3. **Análise de manutenibilidade arquitetural**, medindo **complexidade ciclomática** por função, arquivos monolíticos, acoplamento inline em HTML e **blocos de código duplicados** por *sliding window hashing*;
4. **Inspeção de Supply-Chain e CVEs**, auditando scripts de instalação (`preinstall`/`postinstall`) e consultando vulnerabilidades conhecidas em lote na API pública do **[OSV.dev](https://osv.dev/)**.

O projeto não exige banco de dados externo nem configuração prévia, possui **zero subdependências transitivas** em produção (`npm audit` limpo) e inclui tanto uma **CLI** pronta para pipelines de integração contínua quanto um **Workbench Web local** interativo.

<div align="center">
  <img src="./docs/assets/workbench-preview.svg" alt="Interface do Hexward Workbench" width="100%">
</div>

---

## Instalação e Uso Rápido

Requisitos: **Node.js `18.18+`** (recomendado `20 LTS` ou `22 LTS`) e **Git** (opcional, usado apenas ao clonar URLs remotas do GitHub).

```bash
git clone https://github.com/fox0-dev/hexward.git
cd hexward
npm install
npm start
```

Abra **`http://127.0.0.1:4040`** no navegador. Nenhuma chave de API ou serviço externo é obrigatório para executar análises completas.

---

## Workbench Interativo

O painel local (`hexward serve`) foi construído em módulos ES nativos sob `Content-Security-Policy` estrita (`script-src 'self'; style-src 'self'`, sem `'unsafe-inline'`):

- **Visão Executiva & Simulador What-If**: exibe o gráfico Radar de 5 eixos, distribuição proporcional de linguagens e permite marcar apontamentos para calcular em tempo real o impacto na nota e no conceito (`F` a `A+`).
- **Inspetor com Diff Lado a Lado e Triagem**: alterna entre visualização *Side-by-Side* e *Unified Diff*, permite classificar achados (`Aberto`, `Em Análise`, `Mitigado`) e sintetizar correções contextuais via **Ollama local** (`127.0.0.1:11434`), **OpenAI** ou **Google Gemini**.
- **Explorador de Código Integrado**: árvore completa dos arquivos analisados (locais ou clonados do GitHub) com leitura integral do código-fonte e marcadores interativos nas linhas vulneráveis.
- **Mapa de Calor (*Treemap*) & Comparador de Clones**: visualização proporcional de linhas de código vs. complexidade ciclomática por módulo e comparação lado a lado de trechos duplicados.
- **Paleta de Comandos (`Ctrl+K`) & Temas**: navegação rápida por teclado entre arquivos, visões, exportações (`SARIF`, `Markdown`, `JSON`) e alternância entre os temas *Graphite Dark* e *Paper Light*.

---

## Interface de Linha de Comando (CLI)

```bash
# Compila o TypeScript para dist/
npm run build

# Analisa um diretório local exibindo relatório no terminal
node dist/cli/index.js scan ./caminho-do-projeto

# Analisa diretamente qualquer repositório público do GitHub
node dist/cli/index.js scan https://github.com/usuario/repositorio

# Gera arquivo SARIF 2.1.0 e retorna exit code 1 se houver achados HIGH ou CRITICAL
node dist/cli/index.js scan . --format sarif --out hexward.sarif --fail-on high

# Executa 100% offline (desativa consulta de CVEs no OSV.dev)
node dist/cli/index.js scan . --offline
```

### Exemplo de Uso no GitHub Actions (Code Scanning)

```yaml
- name: Executar auditoria estática com hexward
  run: |
    npx --yes github:fox0-dev/hexward scan . --format sarif --out hexward.sarif --fail-on high

- name: Publicar SARIF na aba Security do GitHub
  uses: github/codeql-action/upload-sarif@v3
  if: always()
  with:
    sarif_file: hexward.sarif
```

---

## Arquitetura Interna

```mermaid
flowchart LR
    subgraph Entrada["Interfaces"]
        CLI["CLI (src/cli)"]
        HTTP["Servidor Local (src/server)"]
        UI["Workbench ES Modules (public/)"]
    end

    subgraph Analisadores["Motores de Inspeção (src/analyzers)"]
        AST["SAST AST + Poliglota"]
        SEC["Segredos + Entropia Shannon"]
        ARCH["Complexidade + Monólitos"]
        DUP["Detector de Clones"]
        DEP["Manifestos + OSV.dev"]
    end

    subgraph Saida["Consolidação"]
        SCORE["Score Ponderado (0-100)"]
        SARIF["Exportador SARIF / MD / JSON"]
        LLM["Patches Offline / Ollama / API"]
    end

    UI <--> HTTP
    CLI & HTTP --> AST & SEC & ARCH & DUP & DEP --> SCORE
    SCORE --> SARIF & LLM
```

---

## Catálogo de Regras

| Código | Categoria | Verificação | Severidade |
| :--- | :--- | :--- | :---: |
| `SEC-000` | Segredos | Arquivo `.env` versionado ou presente na árvore de distribuição | `high` |
| `SEC-001..009` | Segredos | Chaves privadas PEM, AWS, GitHub, Discord, Stripe, OpenAI, Gemini e Slack | `critical` / `high` |
| `SEC-010` | Segredos | URI de banco de dados (`postgres`, `mysql`, `mongodb`, `redis`) com senha | `high` |
| `SEC-011` | Segredos | Literal de alta entropia ($H \ge 3.75$ bits/char) em variável sensível | `high` |
| `SAST-001` | SAST (AST) | Query SQL montada via concatenação ou *template string* interpolada | `critical` |
| `SAST-002` | SAST (AST) | Execução dinâmica de código/shell (`eval`, `new Function`, `exec`) | `critical` |
| `SAST-003` | SAST (AST) | Escrita dinâmica não sanitizada em `innerHTML` / `outerHTML` / `document.write` | `medium` |
| `SAST-004` | SAST (AST) | Endpoint de Webhook sem autenticação ou validação criptográfica HMAC | `high` |
| `SAST-005` | SAST (AST) | Comparação direta (`===`) de token/assinatura sujeita a *Timing Attack* | `medium` |
| `SAST-006` | SAST (AST) | Hash obsoleto (`md5`/`sha1`) ou uso de `Math.random()` para gerar segredos | `high` / `medium` |
| `SAST-007` | SAST (AST) | Desativação explícita de verificação X.509 (`rejectUnauthorized: false`) | `medium` |
| `SAST-008` | SAST (AST) | Acesso a sistema de arquivos com parâmetro direto da requisição HTTP | `high` |
| `SAST-101..106` | Poliglota | `shell=True`, `pickle.loads`, SQL em f-string, `Invoke-Expression`, `curl \| sh` | `critical`..`low` |
| `ARCH-001` | Arquitetura | Arquivo monolítico acima do limite de linhas recomendado (`> 450` LOC) | `high` / `medium` |
| `ARCH-002` | Arquitetura | Documento HTML com excesso de `<script>` ou `<style>` embutidos inline | `high` / `medium` |
| `ARCH-003` | Arquitetura | Função/método com complexidade ciclomática superior a `20` | `high` / `medium` |
| `DUP-001` | Duplicação | Bloco de instruções idênticas repetido entre módulos | `low` |
| `DEP-001..002` | Supply-Chain | Dependência sem versão fixa (`*`/`latest`) ou script `postinstall` de rede | `high` / `medium` |
| `DEP-003` | Supply-Chain | Vulnerabilidade conhecida publicada na base OSV.dev | Variável |

Falsos positivos pontuais em linhas específicas podem ser suprimidos com o comentário `// hexward-ignore` (ou `# hexward-ignore`).

---

## Verificação e Auto-Auditoria

A suíte de testes (`node:test`) valida os analisadores estáticos, os controles HTTP (CSP, Anti-CSRF e Path Traversal) e executa o `hexward` contra a sua própria base de código exigindo nota **100/100 (`A+`)**:

```bash
npm test
npm run self-check
```

---

## Licença

Distribuído sob a licença [MIT](./LICENSE). Criado e mantido por [Fox0](https://github.com/fox0-dev).
