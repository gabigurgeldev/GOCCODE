/** @jsxImportSource @opentui/solid */
import { fileURLToPath } from "node:url"
import { mkdirSync, writeFileSync, existsSync, readFileSync } from "node:fs"
import { join } from "node:path"
import type { TuiPluginApi } from "@kilocode/plugin/tui"

const theme = fileURLToPath(new URL("../themes/goc-code.json", import.meta.url))

// foregroundColor is a runtime-supported prop on <text>/<box> (via the renderable
// fg setter) but is not declared in the published @opentui/solid type aliases.
function fgProps(cor: string): Record<string, unknown> {
  return { foregroundColor: cor }
}

const logo = [
  "  ╔═══╗  ╔═══╗  ╔═══╗",
  "  ║ ╔╗ ║  ║   ║  ║    ",
  "  ║ ║║ ║  ║   ║  ║    ",
  "  ║ ╚╝ ║  ║   ║  ║    ",
  "  ╚═══╝  ╚═══╝  ╚═══╝",
]

const KV_KEY = "goc-code:nivel-compressao"

const CMD_OPEN = "goc-code.modo.compressao"
const CMD_CLOSE = "goc-code.fechar.compressao"

interface NivelCompressao {
  id: string
  titulo: string
  descricao: string
  cor: string
}

const NIVEIS: NivelCompressao[] = [
  {
    id: "desativado",
    titulo: "Desativado",
    descricao: "Respostas normais, sem compressão de tokens.",
    cor: "textMuted",
  },
  {
    id: "economico",
    titulo: "Econômico",
    descricao: "Remove palavras de preenchimento e cortesias. Mantém artigos e frases completas. Profissional e enxuto.",
    cor: "success",
  },
  {
    id: "compacto",
    titulo: "Compacto",
    descricao: "Sem artigos, fragmentos OK, sinônimos curtos. Respostas ultra concisas mantendo precisão técnica total.",
    cor: "warning",
  },
  {
    id: "ultracompacto",
    titulo: "Ultracompacto",
    descricao: "Abreviações de prosa, setas para causalidade. Máxima economia de tokens. Código e termos técnicos intactos.",
    cor: "error",
  },
]

function getNivelLabel(api: TuiPluginApi): { nivel: NivelCompressao; rotulo: string } {
  const nivelId = api.kv.get(KV_KEY, "desativado") as string
  const nivel = NIVEIS.find((n) => n.id === nivelId) || NIVEIS[0]
  return { nivel, rotulo: nivel.titulo }
}

function sincronizarKVDoArquivo(api: TuiPluginApi): void {
  try {
    const dir = api.state.ready ? api.state.path.directory : process.cwd()
    if (!dir) return
    const configPath = join(dir, ".opencode", "goc-compressao.json")
    if (!existsSync(configPath)) return
    const data = JSON.parse(readFileSync(configPath, "utf-8"))
    if (data.nivel && NIVEIS.find((n) => n.id === data.nivel)) {
      api.kv.set(KV_KEY, data.nivel)
    }
  } catch {
    // Silent fallback — mantém default do KV
  }
}

function salvarNivelConfig(directory: string, nivel: string): void {
  try {
    const configDir = join(directory, ".opencode")
    if (!existsSync(configDir)) {
      mkdirSync(configDir, { recursive: true })
    }
    writeFileSync(
      join(configDir, "goc-compressao.json"),
      JSON.stringify({ nivel }, null, 2),
      "utf-8"
    )
  } catch {
    // Silent fallback — server plugin uses desativado
  }
}

function aplicarNivel(api: TuiPluginApi, nivelId: string, titulo: string): void {
  api.kv.set(KV_KEY, nivelId)

  const dir = (api.state.path.directory || process.cwd())
  salvarNivelConfig(dir, nivelId)

  api.ui.toast({
    variant: "success",
    title: "GOC CODE",
    message: `Modo de tokens alterado para: ${titulo}`,
    duration: 3000,
  })

  api.ui.dialog.clear()
}

function abrirDialogoCompressao(api: TuiPluginApi): void {
  const nivelAtual = api.kv.get(KV_KEY, "desativado") as string

  api.ui.dialog.setSize("medium")
  api.ui.dialog.replace(() => (
    <api.ui.DialogSelect
      title="Modo de Economia de Tokens"
      placeholder="Selecione o nível de compressão..."
      current={nivelAtual}
      options={NIVEIS.map((n) => ({
        title: n.titulo,
        value: n.id,
        description: n.descricao,
      }))}
      onSelect={(opcao) => {
        aplicarNivel(api, opcao.value as string, opcao.title)
      }}
    />
  ))
}

function IndicadorCompressao(api: TuiPluginApi, corAtiva: string | unknown) {
  const { nivel, rotulo } = getNivelLabel(api)
  const ativo = nivel.id !== "desativado"
  const cor = (ativo ? corAtiva : "#8B919A") as string

  return (
    <box
      flexDirection="row"
      alignItems="center"
      onMouseDown={() => abrirDialogoCompressao(api)}
    >
      <text foregroundColor={cor}>
        {ativo ? "● " : "○ "}
      </text>
      <text foregroundColor={cor}>
        {rotulo}
      </text>
    </box>
  )
}

const tui = async (api: TuiPluginApi) => {
  await api.theme.install(theme)
  api.theme.set("goc-code")

  sincronizarKVDoArquivo(api)

  api.slots.register({
    slots: {
      home_logo(ctx) {
        return (
          <box flexDirection="column" alignItems="center">
            {logo.map((line) => (
              <text foregroundColor={ctx.theme.current.primary}>{line}</text>
            ))}
            <box marginTop={1}>
              <text foregroundColor={ctx.theme.current.accent}>
                GOC CODE
              </text>
            </box>
            <box marginTop={1}>
              <text foregroundColor={ctx.theme.current.textMuted}>
                Código com inteligência · Terminal nativo
              </text>
            </box>
          </box>
        )
      },
      sidebar_title(ctx) {
        return (
          <text foregroundColor={ctx.theme.current.accent}>
            GOC CODE
          </text>
        )
      },
      home_prompt_right(ctx) {
        return IndicadorCompressao(api, ctx.theme.current.success || "#A8D9A3")
      },
      home_footer(ctx) {
        const { nivel, rotulo } = getNivelLabel(api)
        const ativo = nivel.id !== "desativado"

        return (
          <box flexDirection="column" alignItems="center">
            <text foregroundColor={ctx.theme.current.textMuted}>
              GOC CODE | escuro | branco/prata
            </text>
            <box
              marginTop={1}
              flexDirection="row"
              alignItems="center"
              onMouseDown={() => abrirDialogoCompressao(api)}
            >
              <text foregroundColor={ctx.theme.current.textMuted}>
                Tokens:{" "}
              </text>
              <text
                foregroundColor={
                  ativo
                    ? ctx.theme.current.warning
                    : ctx.theme.current.textMuted
                }
              >
                {rotulo}
              </text>
              <text foregroundColor={ctx.theme.current.textMuted}>
                {" "}(Ctrl+G ou clique para alterar)
              </text>
            </box>
          </box>
        )
      },
      session_prompt_right(ctx) {
        return IndicadorCompressao(api, ctx.theme.current.warning || "#D7B46A")
      },
    },
  })

  const offLayer = api.keymap.registerLayer({
    commands: [
      {
        name: CMD_OPEN,
        title: "GOC CODE: Modo de Economia de Tokens",
        category: "GOC CODE",
        namespace: "palette",
        slashName: "modo-economico",
        slashAliases: ["modo", "economia"],
        desc: "Selecionar nível de compressão de tokens para respostas mais enxutas",
        enabled: () => true,
        run() {
          abrirDialogoCompressao(api)
        },
      },
      {
        name: CMD_CLOSE,
        title: "GOC CODE: Fechar seletor de compressão",
        category: "GOC CODE",
        namespace: "palette",
        hidden: true,
        run() {
          api.ui.dialog.clear()
        },
      },
    ],
    bindings: [
      { key: "ctrl+g", cmd: CMD_OPEN },
      { key: "escape", cmd: CMD_CLOSE },
    ],
  })

  api.lifecycle.onDispose(() => {
    offLayer()
  })
}

export default {
  id: "goc-code",
  tui,
}
