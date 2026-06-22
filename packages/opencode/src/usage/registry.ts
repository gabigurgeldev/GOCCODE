import type { Auth } from "@/auth"
import { fetchAntigravityUsageWithAuth } from "./providers/antigravity"
import { fetchClaudeUsage } from "./providers/anthropic"
import { fetchCopilotUsage } from "./providers/github-copilot"
import { fetchChatgptUsageWithAuth } from "./providers/openai"
import type { UsageFetchResult } from "./types"

type OAuthAuth = Extract<Auth.Info, { type: "oauth" }>

export type UsageProviderInfo = {
  authKeys: readonly string[]
  cacheIdentity?: (auth: OAuthAuth) => readonly string[]
  displayName: string
  fetch: (authKey: string, auth: OAuthAuth) => Promise<UsageFetchResult>
  allowMissingAccess?: boolean
  oauthRequiredMessage?: string
  requiresOAuth: boolean
  usageTokenRequiredMessage?: string
}

// Providers are listed in alphabetical order by company name. Display order
// follows this declaration order end-to-end (see usage/usage.ts getAuthenticatedProviders
// and the HttpApi usage handler response mapping, both preserve order).
export const usageProviders = {
  anthropic: {
    authKeys: ["anthropic"],
    displayName: "Anthropic Claude",
    fetch: fetchClaudeUsage,
    oauthRequiredMessage:
      "Claude usage requires Anthropic OAuth credentials. Anthropic API key auth cannot access Claude usage; authenticate with an OAuth-capable Claude plugin.",
    requiresOAuth: true,
  },
  "github-copilot": {
    authKeys: ["github-copilot"],
    displayName: "GitHub Copilot",
    cacheIdentity: (auth: OAuthAuth) => [
      auth.accountId ?? "",
      auth.enterpriseUrl ?? "",
      auth.access,
      auth.usage ?? "",
      auth.refresh,
    ],
    fetch: (_authKey: string, auth: OAuthAuth) =>
      fetchCopilotUsage({
        access: auth.access,
        refresh: auth.refresh,
        usage: auth.usage ?? "",
        enterpriseUrl: auth.enterpriseUrl,
      }),
    requiresOAuth: true,
    usageTokenRequiredMessage: "Copilot usage requires a GitHub OAuth device token. Run: opencode auth login",
  },
  google: {
    authKeys: ["google"],
    displayName: "Google Antigravity",
    allowMissingAccess: true,
    fetch: fetchAntigravityUsageWithAuth,
    oauthRequiredMessage:
      "Google Antigravity usage requires OAuth credentials. API key auth cannot access Antigravity usage; authenticate with an OAuth-capable Antigravity auth plugin.",
    requiresOAuth: true,
  },
  openai: {
    authKeys: ["openai"],
    displayName: "OpenAI ChatGPT",
    fetch: fetchChatgptUsageWithAuth,
    requiresOAuth: true,
  },
} as const

export type UsageProviderId = keyof typeof usageProviders

export function isUsageProvider(provider: string): provider is UsageProviderId {
  return Object.hasOwn(usageProviders, provider)
}

export function getUsageProviderInfo(provider: string): UsageProviderInfo | null {
  if (!isUsageProvider(provider)) return null
  return usageProviders[provider]
}

export function listUsageProviders(): Array<{ id: UsageProviderId } & UsageProviderInfo> {
  const providers = Object.keys(usageProviders) as UsageProviderId[]
  return providers.map((id) => ({ id, ...usageProviders[id] }))
}
