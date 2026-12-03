# Política de Segurança

## Escopo e Garantias de Design

Por ser uma ferramenta que analisa código-fonte potencialmente não confiável (incluindo repositórios externos), o **hexward** adota os seguintes controles internos:

- **Sem execução do código analisado:** toda inspeção ocorre de forma puramente estática sobre o texto e a árvore sintática (AST), sem avaliar ou importar arquivos do projeto alvo.
- **Clone remoto isolado:** repositórios do GitHub são baixados com `child_process.execFile("git", ...)` sem invocação de shell, com `core.symlinks=false`, `protocol.file.allow=never` e remoção imediata do diretório temporário após a leitura.
- **Bind restrito ao loopback:** o comando `hexward serve` escuta exclusivamente em `127.0.0.1` por padrão e valida o cabeçalho `Origin` em requisições `POST` (proteção contra CSRF local).
- **Content-Security-Policy estrita:** a interface Web opera sob `default-src 'self'; script-src 'self'; style-src 'self'` sem `'unsafe-inline'`, construindo elementos DOM via `createElement` e `textContent`.

## Reportando Vulnerabilidades

Caso identifique alguma falha de segurança no próprio `hexward` (ex.: bypass de confinamento de caminho, SSRF ou XSS na renderização de trechos de código), abra um relato privado via [GitHub Security Advisories](https://github.com/fox0-dev/hexward/security/advisories) antes da divulgação pública.
