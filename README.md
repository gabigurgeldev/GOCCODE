# GOC CODE

**Código com inteligência · Terminal nativo**

Plugin de compressão de tokens para [Kilo Code](https://kilo.ai) baseado na filosofia [Caveman](https://github.com/JuliusBrussee/caveman) (75k+ estrelas). Reduz ~65-75% dos tokens de saída e ~15-32% dos tokens de entrada sem perder precisão técnica.

```
╔═══╗  ╔═══╗  ╔═══╗
║ ╔╗ ║  ║   ║  ║
║ ║║ ║  ║   ║  ║
║ ╚╝ ║  ║   ║  ║
╚═══╝  ╚═══╝  ╚═══╝
    G  O  C    C O D E
```

---

## Filosofia

> *"Why use many token when few do trick?"*

O modelo fala menos, diz o mesmo. Remove preenchimentos, cortesias, hesitações e artigos. Preserva 100% do código, comandos, erros e termos técnicos. Comprime o estilo, não o idioma.

**Regras battle-tested** do repositório [JuliusBrussee/caveman](https://github.com/JuliusBrussee/caveman), adaptadas para português e integradas como plugin nativo do Kilo Code.

| Modo | Nome na UI | Comportamento |
|------|-----------|---------------|
| **Econômico** | Lite | Remove preenchimentos/hesitações. Mantém artigos. Profissional e enxuto. |
| **Compacto** | Full | Remove artigos. Fragmentos OK. Sinônimos curtos. Clássico. |
| **Ultracompacto** | Ultra | Abrevia prosa (auth/config/req). Setas para causalidade. Máxima compressão. |

---

## Recursos

- **3 modos de compressão** — econômico, compacto, ultracompacto
- **Atalho `Ctrl+G`** — abre seletor de modo na interface
- **Indicador visual** — modo atual visível na sidebar e footer
- **Compressão de prompt do usuário** — entrada comprimida antes de enviar ao modelo
- **Proteção de código** — blocos \`\`\` e código inline \` nunca alterados
- **Lembrete por mensagem** — reforço do modo ativo a cada interação
- **Zero menções internas** — usuário nunca vê "caveman" ou termos técnicos internos
- **Persistência** — modo salvo em arquivo, ativo entre sessões

---

## Pré-requisitos

- [Kilo Code](https://kilo.ai) instalado
- [Node.js](https://nodejs.org/) ≥ 18
- Git (para clone e instalação de dependências)
- Terminal com suporte a Unicode (Windows Terminal, iTerm2, Kitty, etc.)

---

## Instalação rápida

```bash
# Clone o repositório
git clone https://github.com/gabigurgeldev/GOCCODE.git
cd GOCCODE

# Instale as dependências (inclui Caveman)
cd .opencode && npm install && cd ..
```

O Kilo Code detecta automaticamente os plugins na pasta `.opencode/plugins/`.

---

## Instalação manual (qualquer projeto existente)

```bash
# 1. Copie os arquivos do plugin para seu projeto
cp -r GOCCODE/.opencode/plugins/   seu-projeto/.opencode/plugins/
cp -r GOCCODE/.opencode/themes/    seu-projeto/.opencode/themes/
cp    GOCCODE/opencode.json        seu-projeto/
cp    GOCCODE/tui.json             seu-projeto/

# 2. Adicione as dependências ao package.json do .opencode/
cd seu-projeto/.opencode
npm install @kilocode/plugin@7.3.50
npm install github:JuliusBrussee/caveman

# 3. Crie o arquivo de configuração inicial
echo '{"nivel": "compacto"}' > .opencode/goc-compressao.json
```

### Novo projeto (começando do zero)

```bash
# Crie a estrutura do .opencode/
mkdir -p .opencode/plugins .opencode/themes

# Copie apenas os arquivos essenciais
curl -o .opencode/plugins/goc-code-server.ts https://raw.githubusercontent.com/gabigurgeldev/GOCCODE/main/.opencode/plugins/goc-code-server.ts
curl -o .opencode/plugins/goc-code.tsx https://raw.githubusercontent.com/gabigurgeldev/GOCCODE/main/.opencode/plugins/goc-code.tsx
curl -o .opencode/themes/goc-code.json https://raw.githubusercontent.com/gabigurgeldev/GOCCODE/main/.opencode/themes/goc-code.json

# Instale as dependências
cd .opencode
npm init -y
npm install @kilocode/plugin@7.3.50
npm install github:JuliusBrussee/caveman
cd ..

# Configure o Kilo Code
echo '{"plugin":["./.opencode/plugins/goc-code-server.ts"]}' > opencode.json
echo '{"theme":"goc-code","plugin":["./.opencode/plugins/goc-code.tsx"]}' > tui.json
echo '{"nivel":"compacto"}' > .opencode/goc-compressao.json
```

---

## Como usar

### Atalhos

| Atalho | Ação |
|--------|------|
| `Ctrl+G` | Abrir seletor de modo de compressão |
| `Esc` | Fechar seletor |

### Comandos na paleta (`Ctrl+K` / `Ctrl+Shift+P`)

- **GOC CODE: Modo de Economia de Tokens** — abre o seletor de modo

### Modos disponíveis

1. Pressione `Ctrl+G` ou use a paleta de comandos
2. Selecione o modo desejado:
   - **Desativado** — respostas normais
   - **Econômico** — enxuto, profissional
   - **Compacto** — conciso, sem artigos
   - **Ultracompacto** — máxima economia

O modo é salvo automaticamente no arquivo `.opencode/goc-compressao.json` e persiste entre sessões.

### Indicador visual

O modo atual aparece em dois locais da interface:
- **Sidebar** — indicador com bolinha (○ desativado / ● ativo) e nome do modo
- **Footer** — linha "Tokens: [modo] (Ctrl+G ou clique para alterar)"

---

## Estrutura do projeto

```
GOCCODE/
├── opencode.json              # Config do Kilo Code (plugin server)
├── tui.json                   # Config do Kilo Code (plugin TUI + tema)
├── test-compressao.js         # Suite de testes
├── .kilo/                     # Metadados do Kilo Code (planos)
├── .opencode/
│   ├── package.json           # Dependências npm
│   ├── package-lock.json
│   ├── .gitignore
│   ├── goc-compressao.json    # Config do modo atual (criado em runtime)
│   ├── plugins/
│   │   ├── goc-code-server.ts # Plugin server — hooks de compressão
│   │   └── goc-code.tsx       # Plugin TUI — interface visual
│   └── themes/
│       └── goc-code.json      # Tema escuro personalizado
```

### Plugins

| Arquivo | Função |
|---------|--------|
| `goc-code-server.ts` | Hooks `experimental.chat.system.transform` (injetar regras) e `chat.message` (comprimir prompt). Regras Caveman embedadas. |
| `goc-code.tsx` | Interface: logo, indicador de modo, seletor `Ctrl+G`, tema. |

---

## Testes

```bash
node test-compressao.js
```

A suite cobre:
- Leitura/escrita do arquivo de configuração
- Injeção de regras no system prompt
- Compressão determinística de prompt (3 níveis)
- Proteção de código (blocos \`\`\` e inline \`)
- Edge cases (arquivo ausente, JSON inválido, strings vazias)
- Análise de economia de tokens

---

## Atualizando as regras Caveman

As regras de compressão são baseadas no [SKILL.md](https://github.com/JuliusBrussee/caveman/blob/main/skills/caveman/SKILL.md) do repositório Caveman. Para atualizar:

```bash
cd .opencode && npm update caveman
```

O arquivo estará em `.opencode/node_modules/caveman/skills/caveman/SKILL.md`. As regras embedadas no plugin (`goc-code-server.ts`) devem ser atualizadas manualmente a partir desta fonte.

---

## Créditos

- **Regras de compressão**: [JuliusBrussee/caveman](https://github.com/JuliusBrussee/caveman) (MIT) — "why use many token when few do trick"
- **Tema escuro**: paleta personalizada GOC CODE
- **Plataforma**: [Kilo Code](https://kilo.ai)

---

## Licença

MIT
