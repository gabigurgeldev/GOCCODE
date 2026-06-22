import { Auth } from "@/auth"
import { Storage } from "@/storage/storage"
import { LayerNode } from "@opencode-ai/core/effect/layer-node"
import { serviceUse } from "@opencode-ai/core/effect/service-use"
import { Context, Effect, Layer } from "effect"
import { createHash } from "node:crypto"
import { getUsageProviderInfo, isUsageProvider, listUsageProviders, type UsageProviderInfo } from "./registry"
import type { Snapshot, UsageFetchResult } from "./types"

const USAGE_CACHE_TTL_MS = 5 * 60 * 1000

type OAuthAuth = Extract<Auth.Info, { type: "oauth" }>

export type Query = {
  provider?: string
  refresh?: boolean
}

export type ResultStatus = "ok" | "stale" | "unavailable" | "unauthenticated" | "unsupported"
export type ResultErrorCode =
  | "fetch_failed"
  | "missing_auth"
  | "missing_oauth"
  | "missing_usage_token"
  | "refresh_failed"
  | "unsupported_provider"

export type ResultError = {
  code: ResultErrorCode
  message: string
  retryable: boolean
}

export type Result = {
  provider: string
  displayName: string
  status: ResultStatus
  snapshot: Snapshot | null
  error?: ResultError
}

export type Response = {
  results: Result[]
}

type FetchEntryResult = {
  provider: string
  result: Result
}

export interface Interface {
  readonly getResponse: (query: Query) => Effect.Effect<Response, Auth.AuthError>
}

export class Service extends Context.Service<Service, Interface>()("@opencode/Usage") {}
export const use = serviceUse(Service)

export const layer = Layer.effect(
  Service,
  Effect.gen(function* () {
    const auth = yield* Auth.Service
    const storage = yield* Storage.Service
    const inflight = new Map<string, Effect.Effect<UsageFetchResult, Auth.AuthError>>()

    const writeSnapshot = Effect.fn("Usage.writeSnapshot")(function* (
      provider: string,
      identity: string,
      snapshot: Snapshot,
    ) {
      yield* storage
        .write(storageKey(provider, identity), snapshot)
        .pipe(Effect.catch((error) => Effect.logDebug("usage write failed", { provider, error })))
    })

    const resolveProvider = (input: string) => {
      const normalized = input.trim().toLowerCase()
      if (isUsageProvider(normalized)) return normalized
      return null
    }

    const getProviderInfo = (provider: string) => getUsageProviderInfo(provider)

    const getAuthenticatedProviders = Effect.fn("Usage.getAuthenticatedProviders")(function* (
      input?: Record<string, Auth.Info>,
    ) {
      const entries = input ?? (yield* auth.all())
      return listUsageProviders()
        .filter((provider) =>
          provider.authKeys.some((key) => {
            const providerAuth = entries[key]
            if (!providerAuth) return false
            if (provider.requiresOAuth && providerAuth.type !== "oauth") return false
            return true
          }),
        )
        .map((provider) => provider.id)
    })

    const getProviderAuth = Effect.fn("Usage.getProviderAuth")(function* (
      provider: string,
      input?: Record<string, Auth.Info>,
    ) {
      const info = getUsageProviderInfo(provider)
      if (!info) return null
      const entries = input ?? (yield* auth.all())

      for (const key of info.authKeys) {
        const providerAuth = entries[key]
        if (!providerAuth) continue
        return { key, auth: providerAuth }
      }

      return null
    })

    const fetchProviderUsageUncached = Effect.fn("Usage.fetchProviderUsageUncached")(function* (input: {
      info: UsageProviderInfo
      oauth: OAuthAuth
      authKey: string
    }) {
      const result = yield* Effect.promise(() => input.info.fetch(input.authKey, input.oauth))

      if (!result.auth) return result
      return yield* auth.set(result.auth.key, result.auth.info).pipe(
        Effect.as(result),
        Effect.catch((error) =>
          Effect.succeed({
            ...result,
            error: [result.error, `Failed to persist refreshed auth: ${error.message}`].filter(Boolean).join("\n"),
          }),
        ),
      )
    })

    const fetchProviderUsage = Effect.fn("Usage.fetchProviderUsage")(function* (input: {
      provider: string
      info: UsageProviderInfo
      oauth: OAuthAuth
      authKey: string
      cacheIdentity: string
    }) {
      const key = `${input.provider}:${input.cacheIdentity}`
      const existing = inflight.get(key)
      if (existing) return yield* existing

      let task: Effect.Effect<UsageFetchResult, Auth.AuthError>
      task = yield* Effect.cached(
        fetchProviderUsageUncached(input).pipe(
          Effect.ensuring(
            Effect.sync(() => {
              if (inflight.get(key) === task) inflight.delete(key)
            }),
          ),
        ),
      )
      inflight.set(key, task)
      return yield* task
    })

    const fetchEntry = Effect.fn("Usage.fetchEntry")(function* (
      provider: string,
      entries: Record<string, Auth.Info>,
      refresh: boolean,
    ) {
      const info = getProviderInfo(provider)
      if (!info) {
        return {
          provider,
          result: makeResult(provider, provider, "unsupported", null, {
            code: "unsupported_provider",
            message: `Provider "${provider}" does not support usage tracking.`,
            retryable: false,
          }),
        } satisfies FetchEntryResult
      }

      const authEntry = yield* getProviderAuth(provider, entries)
      if (!authEntry) {
        return {
          provider,
          result: makeResult(provider, info.displayName, "unauthenticated", null, {
            code: "missing_auth",
            message: `Not authenticated with ${info.displayName}. Run: opencode auth login`,
            retryable: false,
          }),
        } satisfies FetchEntryResult
      }

      const oauth = authEntry.auth.type === "oauth" ? authEntry.auth : null
      if (info.requiresOAuth && !oauth) {
        return {
          provider,
          result: makeResult(provider, info.displayName, "unauthenticated", null, {
            code: "missing_oauth",
            message: info.oauthRequiredMessage ?? `${info.displayName} usage requires OAuth credentials.`,
            retryable: false,
          }),
        } satisfies FetchEntryResult
      }
      if (!oauth) {
        return {
          provider,
          result: makeResult(provider, info.displayName, "unauthenticated", null, {
            code: "missing_oauth",
            message: `Missing OAuth access token for ${info.displayName}.`,
            retryable: false,
          }),
        } satisfies FetchEntryResult
      }

      const accessToken = oauth.access
      if (!accessToken && !info.allowMissingAccess) {
        return {
          provider,
          result: makeResult(provider, info.displayName, "unauthenticated", null, {
            code: "missing_oauth",
            message: `Missing OAuth access token for ${info.displayName}.`,
            retryable: false,
          }),
        } satisfies FetchEntryResult
      }

      if (info.usageTokenRequiredMessage && !oauth.usage) {
        return {
          provider,
          result: makeResult(provider, info.displayName, "unauthenticated", null, {
            code: "missing_usage_token",
            message: info.usageTokenRequiredMessage,
            retryable: false,
          }),
        } satisfies FetchEntryResult
      }

      const initialCacheIdentity = cacheIdentity(provider, info, authEntry.key, oauth)
      if (!initialCacheIdentity) {
        return {
          provider,
          result: makeResult(provider, info.displayName, "unauthenticated", null, {
            code: "missing_oauth",
            message: `Missing OAuth access token for ${info.displayName}.`,
            retryable: false,
          }),
        } satisfies FetchEntryResult
      }

      const cached = yield* storage
        .read<Snapshot>(storageKey(provider, initialCacheIdentity))
        .pipe(Effect.catch(() => Effect.succeed(null)))
      const stale = !cached || Date.now() - cached.updatedAt > USAGE_CACHE_TTL_MS
      const result = yield* Effect.gen(function* () {
        if (!refresh && !stale) return makeResult(provider, info.displayName, "ok", cached)

        const fetched = yield* fetchProviderUsage({
          provider,
          info,
          oauth,
          authKey: authEntry.key,
          cacheIdentity: initialCacheIdentity,
        })
        const fetchedSnapshot = fetched.snapshot
        const detail = fetched.error ?? `Unable to refresh usage data for ${info.displayName}.`
        const error = makeFetchError(detail)
        const nextCacheIdentity = fetched.auth
          ? (cacheIdentity(provider, info, fetched.auth.key, fetched.auth.info) ?? initialCacheIdentity)
          : initialCacheIdentity

        if (fetched.error) {
          if (cached) {
            if (nextCacheIdentity !== initialCacheIdentity) yield* writeSnapshot(provider, nextCacheIdentity, cached)
            return makeResult(provider, info.displayName, "stale", cached, {
              ...error,
              message: `${detail} Showing cached results.`,
            })
          }
          if (fetchedSnapshot) {
            yield* writeSnapshot(provider, nextCacheIdentity, fetchedSnapshot)
            return makeResult(provider, info.displayName, "ok", fetchedSnapshot, error)
          }
          return makeResult(provider, info.displayName, "unavailable", null, error)
        }

        if (!fetchedSnapshot) {
          if (cached) {
            return makeResult(provider, info.displayName, "stale", cached, {
              ...error,
              message: `${detail} Showing cached results.`,
            })
          }
          return makeResult(provider, info.displayName, "unavailable", null, error)
        }

        yield* writeSnapshot(provider, nextCacheIdentity, fetchedSnapshot)
        return makeResult(provider, info.displayName, "ok", fetchedSnapshot)
      })

      return {
        provider,
        result,
      } satisfies FetchEntryResult
    })

    const getResponse = Effect.fn("Usage.getResponse")(function* (query: Query) {
      const providerInput = query.provider?.trim()
      const refresh = query.refresh ?? false
      const resolved = providerInput ? resolveProvider(providerInput) : null

      const entries = yield* auth.all()
      const providers = providerInput
        ? [resolved ?? providerInput.toLowerCase()]
        : yield* getAuthenticatedProviders(entries)
      if (providers.length === 0) {
        return {
          results: [],
        }
      }

      const results = yield* Effect.all(
        providers.map((provider) => fetchEntry(provider, entries, refresh)),
        { concurrency: providers.length },
      )

      return {
        results: results.map((result) => result.result),
      }
    })

    return Service.of({
      getResponse,
    })
  }),
)

export const defaultLayer = layer.pipe(Layer.provide(Auth.defaultLayer), Layer.provide(Storage.defaultLayer))
export const node = LayerNode.make(layer, [Auth.node, Storage.node])

function storageKey(provider: string, identity: string): string[] {
  return ["usage", provider, identity]
}

function cacheIdentity(provider: string, info: UsageProviderInfo, authKey: string, auth: Auth.Info) {
  if (auth.type !== "oauth") return null
  return fingerprint(
    [
      provider,
      authKey,
      ...(info.cacheIdentity?.(auth) ?? [auth.accountId ?? "", auth.enterpriseUrl ?? "", auth.access, auth.refresh]),
    ].join("\u0000"),
  )
}

function makeResult(
  provider: string,
  displayName: string,
  status: ResultStatus,
  snapshot: Snapshot | null,
  error?: ResultError,
): Result {
  return {
    provider,
    displayName,
    status,
    snapshot,
    ...(error ? { error } : {}),
  }
}

function makeFetchError(message: string): ResultError {
  return {
    code: message.includes("Failed to persist refreshed auth") ? "refresh_failed" : "fetch_failed",
    message,
    retryable: true,
  }
}

function fingerprint(value: string) {
  return createHash("sha256").update(value).digest("hex")
}

export * as Usage from "./usage"
