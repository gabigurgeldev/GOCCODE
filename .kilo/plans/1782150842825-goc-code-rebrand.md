# Plano: Reformulação GOC CODE — Rebranding, Correção de Bug e Melhorias Visuais

## Arquivos afetados
- `opencode.json`
- `tui.json`
- `.opencode/themes/goc-code.json`
- `.opencode/plugins/goc-code.tsx`
- `.opencode/plugins/goc-code-server.ts`

---

## Tarefa 1: Corrigir bug do atalho Ctrl+G (modo de compressão)

**Arquivo:** `.opencode/plugins/goc-code.tsx`

**Problema:** No método `api.keymap.registerLayer()`, o callback `onSelect` está no objeto `bindings` em vez de estar no objeto `commands`. A API espera `onSelect` no comando; o binding serve apenas para mapear teclas → comando. O `onSelect` no binding é ignorado silenciosamente.

**Ação:**
- Mover `onSelect: () => { abrirDialogoCompressao(api) }` do array `bindings` para o objeto dentro do array `commands`
- Remover `onSelect` do binding (deixar apenas `command` e `keys`)

**Antes (linhas 193-213):**
```ts
api.keymap.registerLayer({
    commands: [
      {
        title: "GOC CODE: Modo de economia de tokens",
        value: "goc-code.modo.compressao",
        category: "GOC CODE",
        description: "Selecionar nivel de compressao de tokens para respostas mais enxutas",
      },
    ],
    bindings: [
      {
        command: "goc-code.modo.compressao",
        keys: [{ key: "g", ctrl: true }],
        onSelect: () => { abrirDialogoCompressao(api) },
      },
    ],
})
```

**Depois:**
```ts
api.keymap.registerLayer({
    commands: [
      {
        title: "GOC CODE: Modo de economia de tokens",
        value: "goc-code.modo.compressao",
        category: "GOC CODE",
        description: "Selecionar nível de compressão de tokens para respostas mais enxutas",
        onSelect: () => { abrirDialogoCompressao(api) },
      },
    ],
    bindings: [
      {
        command: "goc-code.modo.compressao",
        keys: [{ key: "g", ctrl: true }],
      },
    ],
})
```

---

## Tarefa 2: Trocar imports de `@opencode-ai/plugin` → `@kilocode/plugin`

**Arquivos:**
- `.opencode/plugins/goc-code.tsx`
- `.opencode/plugins/goc-code-server.ts`

**Ação:** Substituir `@opencode-ai/plugin` por `@kilocode/plugin` nos imports. As APIs são idênticas (verificado nos `.d.ts`), e o host é Kilo Code.

**goc-code.tsx:**
- `import type { TuiPluginApi } from "@opencode-ai/plugin"` → `import type { TuiPluginApi } from "@kilocode/plugin"`

**goc-code-server.ts:**
- `import type { PluginInput, Hooks } from "@opencode-ai/plugin"` → `import type { PluginInput, Hooks } from "@kilocode/plugin"`

---

## Tarefa 3: Remover referências visíveis a "opencode"

**Arquivos:** `opencode.json`, `tui.json`, `.opencode/themes/goc-code.json`

**Ação:** As URLs `$schema` são metadados opcionais. Substituir os 3 `$schema` apontando para `opencode.ai` por URLs da marca GOC CODE ou remover a propriedade.

**Alternativa (recomendada):** Remover `$schema` das 3 ocorrências, mantendo os arquivos limpos.

**Caminhos `.opencode/` internos** (ex: `join(dir, ".opencode", "goc-compressao.json")`) permanecem — são exigidos pela ferramenta e não são visíveis ao usuário.

---

## Tarefa 4: Refinar logo ASCII GOC CODE

**Arquivo:** `.opencode/plugins/goc-code.tsx`

**Ação:** Substituir a arte ASCII atual por uma versão com caracteres Unicode box-drawing, mais limpa e moderna.

**Novo logo (exemplo com box-drawing):**
```
  ╔════╗  ╔═══╗  ╔════╗
  ║ ╔╗ ║  ║ ║ ║  ║    
  ║ ║║ ║  ║ ║ ║  ║    
  ║ ╚╝ ║  ║ ║ ║  ║    
  ╚════╝  ╚═══╝  ╚════╝
       G  O  C    C O D E
```

Manter cores atuais via `ctx.theme.current.primary` e `ctx.theme.current.text`.

---

## Tarefa 5: Melhorias de design visual (mantendo paleta de cores)

**Arquivos:** `.opencode/plugins/goc-code.tsx` + `.opencode/themes/goc-code.json`

### 5a. Tema (goc-code.json)
- Adicionar cor `compressao_ativa` e `compressao_indicador` se ainda não existirem (já existem)
- Ajustar `thinkingOpacity` para melhor legibilidade se necessário

### 5b. Componentes TUI (goc-code.tsx)
- **Home logo:** Refinar espaçamento, adicionar borda sutil ou separador abaixo do logo
- **Home footer:** Adicionar borda superior sutil (`borderTop`), melhorar alinhamento
- **Sidebar title:** Adicionar padding e possível ícone ou indicador de status
- **Indicador de compressão (IndicadorCompressao):** Adicionar texto mais informativo, mudança visual quando ativo (cor + indicador visual)
- **Diálogo de compressão:** Melhorar título e descrições
- **Toast:** Manter consistência com tema GOC CODE
- **Separadores visuais:** Adicionar `<rule>` ou bordas entre seções nos slots

### 5c. Ajustes de espaçamento
- `marginTop`/`marginBottom` nos componentes para melhor hierarquia visual
- `paddingLeft`/`paddingRight` no sidebar e footer

---

## Tarefa 6: Auditar e refinar traduções PT-BR

**Arquivos:** `.opencode/plugins/goc-code.tsx` e `.opencode/plugins/goc-code-server.ts`

**Ações:**
- Verificar acentuação em todas as strings (ex: "nível" em vez de "nivel", "econômico" em vez de "economico")
- Garantir consistência terminológica (ex: "compressão" vs "economia de tokens")
- Revisar descrições dos níveis de compressão para clareza
- Textos do server plugin (REGRAS_COMPRESSAO) — verificar acentos e clareza

---

## Ordem de execução recomendada
1. Tarefa 2 (trocar imports) — base para as demais
2. Tarefa 1 (corrigir bug Ctrl+G) — funcionalidade crítica
3. Tarefa 3 (remover $schema opencode) — limpeza de referências
4. Tarefa 6 (auditar PT-BR) — refinar textos
5. Tarefa 4 (refinar logo) — elemento visual principal
6. Tarefa 5 (melhorias visuais) — polimento final

---

## Validação pós-implementação
- [ ] `Ctrl+G` abre o diálogo de compressão e a seleção funciona
- [ ] Indicador de nível de compressão atualiza após seleção
- [ ] Logo renderiza corretamente no terminal (caracteres Unicode)
- [ ] Nenhum texto "opencode" visível na UI
- [ ] Tema mantém consistência visual (cores não alteradas)
- [ ] Todos os textos em português com acentuação correta
- [ ] Plugin carrega sem erros (imports de `@kilocode/plugin` funcionam)