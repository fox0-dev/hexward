# Guia de Contribuição

Contribuições com novas regras SAST, assinaturas de credenciais, melhorias de performance ou correções de falsos positivos são bem-vindas.

## Preparando o Ambiente

```bash
git clone https://github.com/fox0-dev/hexward.git
cd hexward
npm install
npm test
```

## Adicionando uma Nova Regra Estática

1. **Regras JavaScript / TypeScript (AST):**
   Adicione a verificação em `src/analyzers/sast/ast-js.ts` inspecionando os nós do `ts.SourceFile` e emitindo o apontamento via `emitFinding(...)` com `ruleId`, `cwe`, `owasp` e `suggestedPatch`.
2. **Regras para Outras Linguagens:**
   Adicione uma entrada tipada no array `POLYGLOT_RULES` em `src/analyzers/sast/polyglot.ts`.
3. **Assinaturas de Segredos:**
   Inclua o padrão e o limite mínimo opcional de entropia (`minEntropy`) em `SIGNATURES` dentro de `src/analyzers/secrets.ts`.

## Critérios de Qualidade Antes do Pull Request

Todo código enviado ao repositório deve manter a auto-auditoria em **100/100 (`A+`)**:

- Nenhum arquivo acima de 450 linhas (`ARCH-001`);
- Nenhuma função com complexidade ciclomática acima de 20 (`ARCH-003`);
- Zero uso de `innerHTML` ou estilos/scripts inline na pasta `public/` (`CSP` estrita);
- Testes unitários cobrindo tanto o caso vulnerável quanto um caso seguro para evitar falsos positivos.

Valide localmente antes de abrir o PR:

```bash
npm test
npm run self-check
```
