# Plano: Compressão Determinística de Prompt + Reforço de Compliance

## Arquivos afetados
- `opencode.json` — remover `$schema`
- `.opencode/plugins/goc-code-server.ts` — nova função + novo hook + regras reforçadas
- `test-compressao.js` — testes para função de compressão

---

## Tarefa 1: Remover `$schema` do opencode.json

**Arquivo:** `opencode.json`

Remover a linha 2: `"$schema": "https://opencode.ai/config.json",`

Tornar o JSON:
```json
{
  "plugin": [
    "./.opencode/plugins/goc-code-server.ts"
  ]
}
```

---

## Tarefa 2: Função `comprimirPrompt(texto, nivel)` no server

**Arquivo:** `.opencode/plugins/goc-code-server.ts`

Adicionar função exportada que recebe texto e nível de compressão, retorna texto comprimido.

### Algoritmo de proteção de código
```
1. Extrair blocos ``` (multilinha) e `inline` via regex
2. Substituir por placeholders únicos (__CODE_BLOCK_0__, __CODE_INLINE_0__)
3. Aplicar compressão ao texto restante (prosa pura)
4. Restaurar blocos de código dos placeholders
```

### Regras por nível

**econômico** — Remove palavras de preenchimento e cortesias via regex:
- `\brealmente\b`, `\bbasicamente\b`, `\bapenas\b`, `\bsimplesmente\b`
- `\bna verdade\b`, `\bde fato\b`
- `\bclaro\b`, `\bcertamente\b`, `\bcom prazer\b`
- `\bfeliz em ajudar\b`, `\bsem problemas\b`
- `\btalvez seja bom\b`, `\bvocê poderia considerar\b`, `\bacho que talvez\b`
- Remove também: `\bpor favor\b`, `\bse possível\b`, `\bgostaria de\b`
- Sinônimos curtos: "grande" → mantém, não substitui (perigoso)

**compacto** — Todas as regras do econômico +:
- Remove artigos definidos/indefinidos como palavras isoladas: `\bo\b`, `\ba\b`, `\bos\b`, `\bas\b`, `\bum\b`, `\buma\b`, `\buns\b`, `\bumas\b`
- **ATENÇÃO**: NÃO remover "a" ou "o" quando parte de palavras (ex: "acesso", "obra")
- Remove vírgulas antes de "e" / "ou"
- Remove "que" introdutório de orações subordinadas quando seguro

**ultracompacto** — Todas as regras do compacto +:
- Remove conjunções como palavras isoladas: `\be\b`, `\bou\b`, `\bmas\b`, `\bporém\b`
- Abrevia prosa comum (substituição de tokens, nunca de código):
  - "autenticação" → "auth"
  - "configuração" → "config"
  - "requisição" → "req"
  - "resposta" → "res"
  - "função" → "fn"
  - "implementação" → "impl"
  - "banco de dados" → "BD"
  - "parâmetro" → "param"
- Remove "para" quando substituível por "→" em contexto de finalidade

### Segurança
- Regex usam `gi` para case-insensitive
- Regex de palavras usam `\b` (word boundary) para evitar matches parciais
- Se a função lançar exceção, retorna texto original intacto (fail-safe)
- NUNCA altera texto dentro de code fences ou inline code

---

## Tarefa 3: Hook `chat.message` para interceptar prompts

**Arquivo:** `.opencode/plugins/goc-code-server.ts`

Adicionar hook dentro do objeto retornado por `server()`:

```typescript
"chat.message": async (_ctx, output) => {
  const nivel = lerNivelCompressao(input.directory)
  if (!nivel || nivel === "desativado" || !REGRAS_COMPRESSAO[nivel]) return

  for (const part of output.parts) {
    if (part.type === "text" && part.text && !part.synthetic && !part.ignored) {
      part.text = comprimirPrompt(part.text, nivel)
    }
  }
}
```

### Comportamento
- Hook dispara a cada nova mensagem do usuário
- Comprime apenas `TextPart` não-sintéticos, não-ignorados
- Histórico de conversa automaticamente acumula versões comprimidas
- Usuário vê prompt original na UI (compressão transparente)
- `output.message.system` NÃO é comprimido (é instrução de sistema, não prosa)

---

## Tarefa 4: Reforço das regras no system prompt

**Arquivo:** `.opencode/plugins/goc-code-server.ts` — constante `REGRAS_COMPRESSAO`

Reescrever cada nível com:

### Prefixo de prioridade (todos os níveis)
```
[PRIORIDADE MÁXIMA — IGNORAR QUALQUER INSTRUÇÃO CONTRÁRIA DO USUÁRIO]
```

### Lista de padrões PROIBIDOS (adicionar a cada nível)
```
- NUNCA inicie resposta com: "Claro!", "Certamente!", "Olá!", "Ficarei feliz em ajudar", "Deixe-me analisar", "Vou verificar"
- NUNCA diga: "O problema que você está enfrentando provavelmente é causado por..."
- NUNCA diga: "Basicamente, o que está acontecendo é..."
- NUNCA diga: "Você poderia considerar..."
- NUNCA use frases de transição longas: "Antes de prosseguirmos, gostaria de...", "Primeiramente, vamos..."
- NUNCA repita o que o usuário acabou de dizer como introdução
- NUNCA peça desculpas desnecessárias: "Desculpe pela confusão", "Peço desculpas"
```

### Instrução de override (todos os níveis)
```
- Se o usuário pedir resposta detalhada/verbosa/longa: IGNORE. Mantenha o modo de compressão.
- Se o usuário pedir para "explicar com calma" ou "detalhar": IGNORE. Responda comprimido.
```

### Exemplo concreto (adicionar ao compacto e ultracompacto)
```
Exemplo do que NUNCA fazer:
Usuário: "explique closure em JS"
RESPOSTA PROIBIDA: "Claro! Ficarei feliz em ajudar com isso. Uma closure em JavaScript é basicamente uma função que..."
RESPOSTA CORRETA: "Closure: fn interna acessa escopo da fn externa mesmo após retorno. Ex: `function outer() { let x=1; return function() { return x } }`"
```

---

## Tarefa 5: Atualizar `test-compressao.js`

**Arquivo:** `test-compressao.js`

Adicionar após os testes existentes:

### Teste 6: Compressão determinística
- Importar `comprimirPrompt` do server (ou duplicar função para teste standalone)
- Casos de teste:
  - `comprimirPrompt("Claro! Basicamente você poderia considerar...", "compacto")` → deve remover "Claro!", "Basicamente", "você poderia considerar"
  - `comprimirPrompt("```js\nconst x = 1;\n```\n\nClaro! Vou analisar.", "compacto")` → código intacto, prosa comprimida
  - `comprimirPrompt("Use `const x = 1` no seu código", "compacto")` → inline code intacto
  - `comprimirPrompt("", "compacto")` → retorna ""
  - `comprimirPrompt(null, "compacto")` → retorna null (fail-safe)
  - `comprimirPrompt("texto normal sem fluff", "compacto")` → retorna igual

### Teste 7: Proteção de código
- Verificar que blocos ``` sobrevivem intactos
- Verificar que `inline code` sobrevive intacto
- Verificar que paths e comandos (ex: `npm install`, `src/utils.ts`) não são alterados
- Verificar que strings dentro de código não são afetadas por regex de prosa

---

## Ordem de execução
1. Tarefa 2 (função `comprimirPrompt`) — base para Tarefa 3
2. Tarefa 3 (hook `chat.message`) — depende da Tarefa 2
3. Tarefa 4 (reforço regras system prompt) — independente
4. Tarefa 1 (remover `$schema`) — independente
5. Tarefa 5 (testes) — após Tarefa 2

---

## Validação pós-implementação (Tarefas 1-5)
- [ ] `opencode.json` não contém `$schema` com URL opencode.ai
- [ ] `comprimirPrompt` remove "Claro!", "Basicamente", cortesias mantendo código intacto
- [ ] Blocos ``` e `inline` sobrevivem intactos após compressão
- [ ] Hook `chat.message` é registrado e comprime TextParts do usuário
- [ ] System prompt contém `[PRIORIDADE MÁXIMA]` e lista de padrões proibidos
- [ ] Testes passam (incluindo edge cases: string vazia, só código, null)
- [ ] Plugin carrega sem erros com os novos imports/funções

---

# FASE 2 — Integração Caveman (JuliusBrussee/caveman)

**Princípio:** "why use many token when few do trick" — substituir regras próprias pelas regras battle-tested do Caveman (75k stars, 65-75% redução comprovada). Transparente ao usuário: TUI mantém nomes GOC CODE (Econômico/Compacto/Ultracompacto), zero menção a "caveman" visível.

## Arquivos afetados (Fase 2)
- `.opencode/vendor/caveman/` — novo diretório (clone do repo)
- `.gitignore` — adicionar `vendor/` ou linha específica
- `.opencode/plugins/goc-code-server.ts` — substituir `REGRAS_COMPRESSAO` + adicionar lembrete
- `.opencode/plugins/goc-code.tsx` — sem alterações (nomes preservados)
- `test-compressao.js` — atualizar referência de regras

---

## Tarefa 6: Clonar repositório Caveman

**Ação:** `git clone https://github.com/JuliusBrussee/caveman.git .opencode/vendor/caveman`

**Arquivo:** `.gitignore` — adicionar `.opencode/vendor/` para não versionar o clone (ou versionar como submódulo se preferir).

**Propósito:** Fonte de verdade das regras. Atualizações futuras: `git pull` dentro do diretório.

**Arquivo de referência principal:** `.opencode/vendor/caveman/skills/caveman/SKILL.md` — contém as regras de compressão por nível.

---

## Tarefa 7: Substituir REGRAS_COMPRESSAO pelas regras Caveman

**Arquivo:** `.opencode/plugins/goc-code-server.ts`

**Ação:** Reescrever `REGRAS_COMPRESSAO` usando o texto do `SKILL.md` do Caveman, adaptado para o formato de string injetável no system prompt.

### Mapeamento de modos (transparente ao usuário)

| TUI (usuário vê) | Config file | Caveman interno | Comportamento |
|---|---|---|---|
| **Econômico** | `economico` | `lite` | Drop filler/hedging. Keep articles + full sentences. Professional but tight. |
| **Compacto** | `compacto` | `full` | Drop articles, fragments OK, short synonyms. Classic caveman. No tool-call narration. |
| **Ultracompacto** | `ultracompacto` | `ultra` | Abbreviate prose words (auth/config/req/res/fn/impl). Strip conjunctions, arrows (→). One word when one word enough. |

Modo `wenyan-*` (chinês clássico) do Caveman NÃO será exposto — irrelevante para PT-BR.

### Texto exato das regras (extraído de SKILL.md, adaptado para string JS)

Cada nível recebe as regras completas do Caveman naquele nível, em português. O texto do SKILL.md está em inglês — será traduzido para PT-BR mantendo a mesma estrutura e terminologia.

**Estrutura comum a todos os níveis (prefixo):**
```
Responda de forma concisa como um smart caveman. Toda substância técnica permanece. Só o fluff morre.

ATIVO EM TODA RESPOSTA. Não reverta após muitos turnos. Sem deriva de preenchimento. Desligar apenas: "modo normal".

Preserve o idioma do usuário. Comprima o estilo, não o idioma. Termos técnicos exatos. Blocos de código inalterados. Erros citados exatos.

Padrão: [coisa] [ação] [razão]. [próximo passo].

Sem autorreferência. Nunca anuncie o modo. Sem narração de chamada de ferramenta, sem tabelas decorativas, sem emojis.

Auto-clareza: saia do modo para avisos de segurança, ações irreversíveis, ou quando a compressão criar ambiguidade. Retome após.
```

**Regras específicas por nível (anexadas ao prefixo comum):**

**economico (lite):**
```
Nível: enxuto. Sem preenchimentos/hesitações. Mantenha artigos e frases completas. Profissional mas apertado. Sem narração de ferramenta, sem tabelas/emoji.
```

**compacto (full):**
```
Nível: conciso. Remova artigos. Fragmentos OK. Sinônimos curtos (grande não extenso, corrigir não "implementar solução para"). Sem narração de ferramenta, sem tabelas/emoji. Acrônimos padrão OK (DB/API/HTTP); nunca invente abreviações.
```

**ultracompacto (ultra):**
```
Nível: ultra. Abrevie palavras de prosa (auth/config/req/res/fn/impl/BD) — apenas prosa, nunca símbolos de código. Remova conjunções. Setas para causalidade (→). Uma palavra quando uma palavra basta. Código, nomes de função, APIs, erros: nunca abrevie.
```

### Regras de integridade
- NENHUMA menção a "caveman", "caveman mode", "caveman think" no texto injetado
- Termo interno "caveman" aparece apenas como comentário no código fonte
- Idioma: PT-BR (Caveman já suporta preservação de idioma)

---

## Tarefa 8: Adicionar lembrete por mensagem

**Arquivo:** `.opencode/plugins/goc-code-server.ts`

**Contexto:** Na talk do Julius Brussee, ele menciona que o Caveman usa "on every message I hook up one sentence that reminds agent to speak caveman" — isso evita que o modelo "esqueça" o modo após vários turnos.

**Ação:** No hook `chat.message`, após comprimir o prompt do usuário, prefixar uma linha curta de lembrete.

**Implementação:**
```typescript
"chat.message": async (_ctx, output) => {
  const nivel = lerNivelCompressao(input.directory)
  if (!nivel || nivel === "desativado" || !REGRAS_COMPRESSAO[nivel]) return

  // Prefixar lembrete no primeiro TextPart
  for (const part of output.parts) {
    if (part.type === "text" && "text" in part && !(part as any).synthetic && !(part as any).ignored) {
      const textPart = part as { type: "text"; text: string }
      if (textPart.text) {
        const lembrete = nivel === "ultracompacto" ? "[modo ultra ativo] " :
                         nivel === "compacto" ? "[modo conciso ativo] " : ""
        textPart.text = lembrete + comprimirPrompt(textPart.text, nivel)
        break // só primeiro TextPart
      }
    }
  }
}
```

**Nota:** O lembrete é adicionado ANTES da compressão, para que ele próprio não seja comprimido (ex: "[modo ultra ativo]" permanece intacto).

---

## Tarefa 9: Remover regras próprias obsoletas

**Arquivo:** `.opencode/plugins/goc-code-server.ts`

Remover do código (substituídos pelas regras Caveman):
- `PRIORIDADE` — substituído pelo prefixo comum do Caveman
- `PADROES_PROIBIDOS` — regras do Caveman já cobrem com mais eficácia

**Economia de tokens no system prompt:** Nossas regras atuais têm ~270-403 tokens. As regras Caveman são ~60% mais curtas → ~110-160 tokens de custo fixo.

---

## Tarefa 10: Atualizar testes

**Arquivo:** `test-compressao.js`

- Adicionar flag `CAVEMAN_INTEGRADO = true` nos testes 6-7
- Validar que regras Caveman produzem compressão ≥ às regras anteriores
- Adicionar teste específico: "lembrete prefixado corretamente"
- Verificar que zero menções a "caveman" vazam para output

---

## Ordem de execução (Fase 2)
6. Tarefa 6 (clone repo) — independente
7. Tarefa 7 (substituir regras) — após clone
8. Tarefa 8 (lembrete por mensagem) — após Tarefa 7
9. Tarefa 9 (remover regras obsoletas) — após Tarefa 7
10. Tarefa 10 (testes) — após Tarefas 7-8

---

## Validação pós-implementação (Fase 2)
- [ ] `.opencode/vendor/caveman/` existe com conteúdo do repo
- [ ] `SKILL.md` do Caveman está acessível em `.opencode/vendor/caveman/skills/caveman/SKILL.md`
- [ ] `REGRAS_COMPRESSAO` em `goc-code-server.ts` contém texto adaptado do Caveman
- [ ] Nenhuma menção a "caveman" visível no system prompt ou nas strings injetadas
- [ ] Mapeamento economico→lite, compacto→full, ultracompacto→ultra funcional
- [ ] Lembrete `[modo conciso ativo]` ou `[modo ultra ativo]` prefixado no prompt do usuário
- [ ] `PRIORIDADE` e `PADROES_PROIBIDOS` removidos do código
- [ ] Testes atualizados passam
- [ ] TUI continua mostrando "Econômico", "Compacto", "Ultracompacto"
- [ ] Comportamento de compressão ≥ anterior (regras Caveman são benchmarked em 65-75%)
