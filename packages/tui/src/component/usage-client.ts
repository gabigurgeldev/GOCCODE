import { createMemo, createResource, createRoot, type Accessor } from "solid-js"
import { useLocal } from "../context/local"
import { useSDK } from "../context/sdk"
import { useTuiConfig } from "../config"
import type { UsageResult } from "./usage-data"
import { resolveUsageProvider, type UsageScope } from "./usage-provider"

type UsageResource = {
  data: Accessor<UsageResult | undefined>
  refetch: () => void
  scope: () => UsageScope
  provider: () => string | null
}

export async function fetchUsage(
  sdk: ReturnType<typeof useSDK>,
  params: {
    provider?: string
    refresh?: boolean
  },
): Promise<UsageResult> {
  const response = await sdk.client.usage.get(params)
  if (response.error) {
    throw new Error(responseErrorMessage(response.error))
  }
  const data = response.data as UsageResult | undefined
  return {
    results: data?.results ?? [],
  }
}

function responseErrorMessage(error: unknown) {
  if (typeof error === "string") return error
  if (error && typeof error === "object" && "message" in error && typeof error.message === "string")
    return error.message
  return "Usage request failed"
}

// Keep one resource across sidebar slot re-renders to avoid duplicate fetches.
let cached: UsageResource | null = null

export function useUsageResource(): UsageResource {
  if (cached) return cached

  const local = useLocal()
  const sdk = useSDK()
  const tuiConfig = useTuiConfig()

  const resource = createRoot(() => {
    const scope = createMemo<UsageScope>(() => tuiConfig.show_usage_provider_scope ?? "current")
    const provider = createMemo(() =>
      resolveUsageProvider({
        scope: scope(),
        modelProviderID: local.model.current()?.providerID ?? null,
      }),
    )

    const [data, { refetch }] = createResource(
      () => `${scope()}\u0000${provider() ?? ""}`,
      async () => {
        const currentScope = scope()
        const currentProvider = provider()
        if (currentScope === "current" && !currentProvider) {
          return { results: [] }
        }
        return fetchUsage(sdk, { provider: currentProvider ?? undefined, refresh: false })
      },
      { initialValue: { results: [] } },
    )

    return { data, refetch, scope, provider }
  })

  cached = resource
  return resource
}

export function refetchUsageResource() {
  cached?.refetch()
}
