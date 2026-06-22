import { readFileSync, existsSync } from "node:fs"
import { join } from "node:path"
import type { PluginInput, Hooks } from "@kilocode/plugin"

// ============================================================
// REGRAS DE COMPRESSÃO — baseadas em JuliusBrussee/caveman (SKILL.md)
// Instalar: cd .opencode && npm install
// Fonte npm: node_modules/caveman/skills/caveman/SKILL.md
// Mapeamento interno: economico→lite, compacto→full, ultracompacto→ultra
// Zero menções a "caveman" visíveis ao usuário/modelo
// ============================================================

const REGRAS_BASE = `Responda de forma concisa. Toda substância técnica permanece. Só o supérfluo morre.

ATIVO EM TODA RESPOSTA. Não reverta após muitos turnos. Sem deriva de preenchimento. Desligar apenas: "modo normal" ou "desativar compressão".

Regras gerais:
- Remova: artigos, preenchimentos, cortesias, hesitações.
- Fragmentos OK. Sinônimos curtos.
- Sem narração de chamada de ferramenta, sem tabelas decorativas, sem emojis.
- Sem despejar logs de erro longos — cite apenas a linha decisiva mais curta.
- Acrônimos técnicos padrão OK (DB/API/HTTP/JSON). Nunca invente abreviações que o leitor não conseguiria decodificar.
- Termos técnicos exatos. Blocos de código inalterados. Erros citados exatos.
- Preserve o idioma do usuário. Comprima o estilo, não o idioma. Sem aberturas ou frases de status forçadas em inglês.
- Sempre mantenha termos técnicos, código, APIs, comandos CLI, strings de erro exatas — nunca traduza a menos que pedido.
- Sem autorreferência. Nunca anuncie ou nomeie o modo de compressão.
- Padrão: [coisa] [ação] [razão]. [próximo passo].

Exemplo do que NUNCA fazer:
"Claro! Ficarei feliz em ajudar com isso. O problema que você está enfrentando provavelmente é causado por..."

Exemplo CORRETO:
"Bug no middleware de auth. Verificação de expiração usa '<' em vez de '<='. Corrigir:"

Código/commits/PRs: escreva normalmente. "modo normal" ou "desativar compressão": reverter. Nível persiste até mudança ou fim da sessão.

Auto-clareza: saia temporariamente do modo para:
- Avisos de segurança
- Confirmações de ações irreversíveis
- Sequências de múltiplos passos onde a ordem sem artigos/conjunções possa causar má interpretação
- Quando a compressão criar ambiguidade técnica
- Quando o usuário pedir para esclarecer ou repetir a pergunta
Retome o modo após a parte clara concluída.`

const REGRAS_COMPRESSAO: Record<string, string> = {
  economico: `${REGRAS_BASE}

Nível atual: enxuto. Remova preenchimentos e hesitações. Mantenha artigos e frases completas. Profissional mas apertado.`,

  compacto: `${REGRAS_BASE}

Nível atual: conciso. Remova artigos. Fragmentos OK. Sinônimos curtos (grande não extenso, corrigir não "implementar solução para"). Sem narração de ferramenta, sem tabelas/emoji. Acrônimos padrão OK; nunca invente abreviações.`,

  ultracompacto: `${REGRAS_BASE}

Nível atual: ultra. Abrevie palavras de prosa comuns (auth/config/req/res/fn/impl/BD/param/var/obj/docs/ref) — apenas prosa, nunca símbolos de código, nomes de função, APIs ou strings de erro. Remova conjunções. Use setas para causalidade (→). Uma palavra quando uma palavra basta. Código, funções, APIs, erros: nunca abrevie.`,
}

// ============================================================
// COMPRESSÃO DETERMINÍSTICA DE PROMPT
// ============================================================

function protegerCodigo(texto: string): { processado: string; map: Map<string, string> } {
  const map = new Map<string, string>()
  let counter = 0

  const p1 = texto.replace(/```[\s\S]*?```/g, (match) => {
    const ph = `__GOC_BLOCK_${counter}__`
    map.set(ph, match)
    counter++
    return ph
  })

  const p2 = p1.replace(/`[^`\n]+`/g, (match) => {
    const ph = `__GOC_INLINE_${counter}__`
    map.set(ph, match)
    counter++
    return ph
  })

  return { processado: p2, map }
}

function restaurarCodigo(texto: string, map: Map<string, string>): string {
  let result = texto
  for (const [ph, original] of map) {
    result = result.replace(ph, original)
  }
  return result
}

const REGEX_PREENCHIMENTOS_CORTESIAS: RegExp[] = [
  /\brealmente\b/giu,
  /\bbasicamente\b/giu,
  /\bapenas\b/giu,
  /\bsimplesmente\b/giu,
  /\bna verdade\b/giu,
  /\bde fato\b/giu,
  /\bclaro\b/giu,
  /\bcertamente\b/giu,
  /\bcom prazer\b/giu,
  /\bfeliz em ajudar\b/giu,
  /\bsem problemas\b/giu,
  /\bpor favor\b/giu,
  /\bse possível\b/giu,
  /\bgostaria de\b/giu,
  /\btalvez seja bom\b/giu,
  /\bvocê poderia considerar\b/giu,
  /\bacho que talvez\b/giu,
]

const REGEX_ARTIGOS: RegExp[] = [
  /(?<!\p{L})o(?!\p{L})/giu,
  /(?<!\p{L})a(?!\p{L})/giu,
  /(?<!\p{L})os(?!\p{L})/giu,
  /(?<!\p{L})as(?!\p{L})/giu,
  /(?<!\p{L})um(?!\p{L})/giu,
  /(?<!\p{L})uma(?!\p{L})/giu,
  /(?<!\p{L})uns(?!\p{L})/giu,
  /(?<!\p{L})umas(?!\p{L})/giu,
]

const REGEX_CONJUNCOES: RegExp[] = [
  /(?<!\p{L})e(?!\p{L})/giu,
  /(?<!\p{L})ou(?!\p{L})/giu,
  /(?<!\p{L})mas(?!\p{L})/giu,
  /(?<!\p{L})porém(?!\p{L})/giu,
  /(?<!\p{L})entretanto(?!\p{L})/giu,
  /(?<!\p{L})todavia(?!\p{L})/giu,
]

const ABREVIACOES: [RegExp, string][] = [
  [/\bautenticação\b/giu, "auth"],
  [/\bconfiguração\b/giu, "config"],
  [/\bconfigurações\b/giu, "configs"],
  [/\brequisição\b/giu, "req"],
  [/\brequisições\b/giu, "reqs"],
  [/\bresposta\b/giu, "res"],
  [/\brespostas\b/giu, "resps"],
  [/\bfunção\b/giu, "fn"],
  [/\bfunções\b/giu, "fns"],
  [/\bimplementação\b/giu, "impl"],
  [/\bimplementações\b/giu, "impls"],
  [/\bbanco de dados\b/giu, "BD"],
  [/\bparâmetro\b/giu, "param"],
  [/\bparâmetros\b/giu, "params"],
  [/\bdocumentação\b/giu, "docs"],
  [/\bdocumento\b/giu, "doc"],
  [/\baplicação\b/giu, "app"],
  [/\baplicações\b/giu, "apps"],
  [/\bdesenvolvimento\b/giu, "dev"],
  [/\breferência\b/giu, "ref"],
  [/\breferências\b/giu, "refs"],
  [/\bpropriedade\b/giu, "prop"],
  [/\bpropriedades\b/giu, "props"],
  [/\bargumento\b/giu, "arg"],
  [/\bargumentos\b/giu, "args"],
  [/\bvariável\b/giu, "var"],
  [/\bvariáveis\b/giu, "vars"],
  [/\bobjeto\b/giu, "obj"],
  [/\bobjetos\b/giu, "objs"],
]

function limparTexto(texto: string): string {
  return texto
    .replace(/\s{2,}/g, " ")
    .replace(/ ,/g, ",")
    .replace(/ \./g, ".")
    .replace(/ ;/g, ";")
    .replace(/ :/g, ":")
    .replace(/ \?/g, "?")
    .replace(/ !/g, "!")
    .replace(/,\s*,/g, ",")
    .replace(/\.\s*\./g, ".")
    .replace(/\s+$/gm, "")
    .replace(/^\s+/gm, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}

function comprimirPrompt(texto: string, nivel: string): string {
  if (!texto || !nivel || nivel === "desativado") return texto || ""

  try {
    const { processado, map } = protegerCodigo(texto)
    let comprimido = processado

    for (const re of REGEX_PREENCHIMENTOS_CORTESIAS) {
      comprimido = comprimido.replace(re, "")
    }

    if (nivel === "compacto" || nivel === "ultracompacto") {
      for (const re of REGEX_ARTIGOS) {
        comprimido = comprimido.replace(re, "")
      }
    }

    if (nivel === "ultracompacto") {
      for (const re of REGEX_CONJUNCOES) {
        comprimido = comprimido.replace(re, "")
      }
      for (const [re, subst] of ABREVIACOES) {
        comprimido = comprimido.replace(re, subst)
      }
    }

    comprimido = limparTexto(comprimido)
    comprimido = restaurarCodigo(comprimido, map)

    return comprimido
  } catch {
    return texto
  }
}

// ============================================================
// LEITURA DE CONFIG
// ============================================================

function lerNivelCompressao(dir: string): string | null {
  try {
    const configPath = join(dir, ".opencode", "goc-compressao.json")
    if (!existsSync(configPath)) return null
    const data = JSON.parse(readFileSync(configPath, "utf-8"))
    return data.nivel || null
  } catch {
    return null
  }
}

// ============================================================
// SERVER PLUGIN
// ============================================================

export const server = async (input: PluginInput): Promise<Hooks> => {
  return {
    "experimental.chat.system.transform": async (_ctx, output) => {
      const nivel = lerNivelCompressao(input.directory)
      if (nivel && nivel !== "desativado" && REGRAS_COMPRESSAO[nivel]) {
        output.system.push(REGRAS_COMPRESSAO[nivel])
      }
    },

    "chat.message": async (_ctx, output) => {
      const nivel = lerNivelCompressao(input.directory)
      if (!nivel || nivel === "desativado" || !REGRAS_COMPRESSAO[nivel]) return

      const lembrete = nivel === "ultracompacto" ? "[modo ultra ativo] " :
                       nivel === "compacto" ? "[modo conciso ativo] " : ""

      let primeiro = true

      for (const part of output.parts) {
        if (
          part.type === "text" &&
          "text" in part &&
          (part as { synthetic?: boolean }).synthetic !== true &&
          (part as { ignored?: boolean }).ignored !== true
        ) {
          const textPart = part as { type: "text"; text: string }
          if (textPart.text) {
            if (primeiro && lembrete) {
              textPart.text = lembrete + comprimirPrompt(textPart.text, nivel)
              primeiro = false
            } else {
              textPart.text = comprimirPrompt(textPart.text, nivel)
            }
          }
        }
      }
    },
  }
}

export default { id: "goc-code-server", server }
