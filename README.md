# hexward

[![CI](https://github.com/fox0-dev/hexward/actions/workflows/ci.yml/badge.svg)](https://github.com/fox0-dev/hexward/actions)
![License](https://img.shields.io/badge/license-MIT-blue.svg)
![Node](https://img.shields.io/badge/node-%3E%3D18.18-339933.svg)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6.svg)

Ferramenta de analise estatica de seguranca (**SAST**), deteccao de credenciais expostas, auditoria de dependencias (**OSV.dev**) e avaliacao de qualidade arquitetural, disponivel via **CLI** e **Web Studio local**.

Projetada para rodar localmente sem banco de dados externo e com apenas o compilador TypeScript em arvore de producao (`0` subdependencias transitivas), permitindo inspecionar projetos locais ou repositorios publicos do GitHub em poucos segundos.

---

## Principais Capacidades

- **Inspecao AST para JavaScript e TypeScript**: utiliza a API sintatica do TypeScript (`ts.createSourceFile`) para identificar padroes reais de *SQL Injection*, *Command Injection*, *DOM XSS*, endpoints de *Webhook* sem verificacao HMAC, *Path Traversal*, *Timing Attacks* e primitivas criptograficas fracas sem falsos positivos em comentarios ou literais.
- **Regras Poliglotas Adicionais**: cobertura estatica para scripts **Python** (`subprocess` com `shell=True`, `pickle`, SQL em f-strings), **PowerShell** (`Invoke-Expression`), **Shell** (`curl | sh`) e **Dockerfile**.
- **Caca a Segredos e Entropia de Shannon**: combina assinaturas conhecidas (AWS, GitHub PAT, Tokens e Webhooks Discord, Stripe, OpenAI, Gemini, Slack, chaves privadas PEM e URIs de banco) com calculo matematico de entropia ($H(X) = -\sum p(x)\log_2 p(x)$) para flagrar tokens customizados hardcoded.
- **Qualidade Arquitetural e Duplicacao**: mede **complexidade ciclomatica** por funcao, aponta arquivos monoliticos, detecta acoplamento excessivo de JS/CSS inline em documentos HTML e localiza blocos duplicados entre arquivos por *sliding window hashing*.
- **Supply-Chain e CVEs em Tempo Real**: audita `package.json`, `package-lock.json` e `requirements.txt` contra pacotes sem versao fixa (`*`), scripts `postinstall` suspeitos e vulnerabilidades publicas via batch na API do **OSV.dev**.
- **Remediacao em Unified Diff (Deterministica + LLM Opcional)**: gera exemplos de correcao em formato *diff* offline por padrao, com integracao opcional para **Ollama local** (`127.0.0.1:11434`), **OpenAI** ou **Google Gemini**.
- **Integracao CI/CD Nativa**: exporta relatorios em **SARIF 2.1.0** (compativel com GitHub Code Scanning), **JSON** e **Markdown**, com controle de codigo de saida (`--fail-on`).

---

## Inicio Rapido

### Requisitos
- **Node.js** `18.18+` (recomendado `20 LTS` ou `22 LTS`)
- **Git** *(opcional, necessario apenas para clonar URLs remotas do GitHub pela interface)*

### Instalacao e Execucao do Painel Web

```bash
git clone https://github.com/fox0-dev/hexward.git
cd hexward
npm install
npm start
```

Acesse **`http://127.0.0.1:4040`** no navegador. Na tela inicial voce pode:
1. Informar o caminho de qualquer projeto local na sua maquina;
2. Colar a URL de um repositorio publico (`https://github.com/usuario/projeto`);
3. Clicar em **Testar Alvo Vulneravel (Demo)** para inspecionar o ambiente de demonstracao incluso;
4. Clicar em **Auditar o Proprio Hexward** para validar a pontuacao `100/100 [A+]` do proprio codigo-fonte.

---

## Uso via Linha de Comando (CLI)

```bash
# Compila o projeto (caso ainda nao tenha rodado npm start)
npm run build

# Escaneia o diretorio atual exibindo tabela no terminal
node dist/cli/index.js scan .

# Escaneia um repositorio publico do GitHub diretamente
node dist/cli/index.js scan https://github.com/usuario/repositorio

# Exporta relatorio SARIF 2.1.0 e falha o pipeline se houver achados HIGH ou CRITICAL
node dist/cli/index.js scan ./meu-servico --format sarif --out results.sarif --fail-on high

# Executa em ambiente totalmente isolado da rede (sem consulta ao OSV.dev)
node dist/cli/index.js scan ./meu-servico --offline
```

Caso instale globalmente ou vincule via `npm link`, o binario `hexward` fica disponivel diretamente no terminal (`hexward scan .` / `hexward serve`).

---

## Arquitetura do Projeto

```mermaid
flowchart LR
    subgraph Input["Entrada"]
        CLI["CLI (src/cli)"]
        Web["Web Studio (public/ + src/server)"]
    end

    subgraph Core["Nucleo de Analise (src/)"]
        Walk["Coletor Confinado (fs-walk.ts)"]
        Sec["Segredos + Entropia (secrets.ts)"]
        Ast["SAST AST + Poliglota (sast/*)"]
        Arch["Complexidade + Monolitos (architecture.ts)"]
        Dup["Janela de Duplicacao (duplication.ts)"]
        Dep["Supply-Chain + OSV API (dependencies.ts)"]
        Score["Motor de Score + SARIF (core/ + reporters/)"]
        AI["Remediacao Diff / LLM (ai/remediator.ts)"]
    end

    CLI --> Walk
    Web --> Walk
    Walk --> Sec & Ast & Arch & Dup & Dep --> Score
    Score --> AI
```

```text
hexward/
├── src/
│   ├── analyzers/
│   │   ├── sast/
│   │   │   ├── ast-js.ts         # Inspecao sintatica AST (JS/JSX/TS/TSX)
│   │   │   ├── polyglot.ts       # Regras Python, PowerShell, Shell e Dockerfile
│   │   │   └── index.ts
│   │   ├── architecture.ts       # Complexidade ciclomatica e deteccao de monolitos
│   │   ├── dependencies.ts       # Inspecao de manifestos e batch query OSV.dev
│   │   ├── duplication.ts        # Deteccao de codigo duplicado por hash de blocos
│   │   └── secrets.ts            # Assinaturas de credenciais e entropia de Shannon
│   ├── ai/
│   │   └── remediator.ts         # Patches deterministicos e conectores Ollama/OpenAI/Gemini
│   ├── core/
│   │   ├── scanner.ts            # Orquestracao e consolidacao de metricas
│   │   └── scoring.ts            # Calculo ponderado por dominio (0-100 / A+..F)
│   ├── reporters/
│   │   └── sarif.ts              # Serializacao SARIF 2.1.0 e Markdown
│   ├── server/
│   │   ├── http-helpers.ts       # CSP estrita, Anti-CSRF e servidor estatico confinado
│   │   ├── routes.ts             # Endpoints REST locais (/api/scan, /api/remediate, /api/export)
│   │   └── index.ts
│   ├── cli/
│   │   ├── terminal-printer.ts   # Formatacao ANSI para terminal
│   │   └── index.ts              # Entrada CLI
│   ├── utils/
│   │   ├── fs-walk.ts            # Varredura segura respeitando .gitignore e limites
│   │   ├── git-clone.ts          # Clone raso seguro (execFile sem shell)
│   │   └── text.ts               # Entropia, mascaramento e extracao de contexto
│   └── tests/                    # Testes unitarios e de integracao HTTP (node:test)
├── public/                       # Interface Web modular (sem scripts ou estilos inline)
└── examples/vulnerable-target/   # Sandbox intencionalmente vulneravel para demonstracao
```

---

## Catalogo de Regras

| ID | Dominio | Descricao Resumida | Severidade Padrao |
| :--- | :--- | :--- | :---: |
| `SEC-000` | Segredos | Arquivo `.env` real presente na arvore do projeto | `high` |
| `SEC-001..009` | Segredos | Chaves PEM, AWS, GitHub, Discord, Stripe, OpenAI, Gemini e Slack | `critical` / `high` |
| `SEC-010` | Segredos | String de conexao de banco de dados com senha embutida | `high` |
| `SEC-011` | Segredos | Literal de alta entropia de Shannon atribuido a variavel sensivel | `high` |
| `SAST-001` | SAST (AST) | Construcao dinamica de query SQL (concatenacao / template string) | `critical` |
| `SAST-002` | SAST (AST) | Execucao dinamica de codigo/shell (`eval`, `new Function`, `exec`) | `critical` |
| `SAST-003` | SAST (AST) | Escrita dinamica em `innerHTML` / `outerHTML` ou `document.write` | `medium` |
| `SAST-004` | SAST (AST) | Rota de Webhook sem middleware de auth ou validacao HMAC | `high` |
| `SAST-005` | SAST (AST) | Comparacao de segredo/assinatura vulneravel a *Timing Attack* | `medium` |
| `SAST-006` | SAST (AST) | Hash obsoleto (`md5`/`sha1`) ou `Math.random()` em token/segredo | `high` / `medium` |
| `SAST-007` | SAST (AST) | Verificacao de certificado TLS desativada (`rejectUnauthorized: false`) | `medium` |
| `SAST-008` | SAST (AST) | Operacao de arquivo recebendo entrada direta da requisicao HTTP | `high` |
| `SAST-101..106` | Poliglota | `shell=True`, `pickle.loads`, SQL Python, `Invoke-Expression`, `curl \| sh` | `critical`..`low` |
| `ARCH-001` | Arquitetura | Arquivo monolitico acima do limite de linhas recomendado | `high` / `medium` |
| `ARCH-002` | Arquitetura | Acoplamento excessivo de `<script>` ou `<style>` inline em HTML | `high` / `medium` |
| `ARCH-003` | Arquitetura | Funcao com complexidade ciclomatica elevada (> 20) | `high` / `medium` |
| `DUP-001` | Duplicacao | Bloco de codigo repetido entre modulos distintos | `low` |
| `DEP-001..002` | Dependencias | Versao aberta (`*`/`latest`) ou hook `postinstall` executando shell/rede | `high` / `medium` |
| `DEP-003` | Dependencias | Vulnerabilidade publica registrada na base OSV.dev | Variavel |

Para suprimir intencionalmente um falso positivo pontual em uma linha auditada, adicione o comentario `// hexward-ignore` (ou `# hexward-ignore`).

---

## Qualidade e Testes Automatizados

O proprio `hexward` executa sob `Content-Security-Policy` estrita (`script-src 'self'; style-src 'self'`, sem `'unsafe-inline'`) e inclui testes automatizados nativos (`node:test`) que validam os motores estaticos, a seguranca do servidor HTTP e exigem pontuacao **100/100 (`A+`)** na auto-auditoria do repositorio:

```bash
npm test
npm run self-check
```

---

## Licenca

Distribuido sob a licenca [MIT](./LICENSE). Desenvolvido por [Fox0](https://github.com/fox0-dev).
