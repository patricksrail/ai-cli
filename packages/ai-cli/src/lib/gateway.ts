/**
 * CLI-owned provider transport: construct models, authenticate Cloudflare BYOK,
 * and preserve provider-specific media submission, polling and download flows.
 * Model choices live in fork/model-preferences.json; provider paths/capabilities
 * live in fork/providers.ts. This module does not depend on an external wrapper.
 */
import { createAnthropic } from "@ai-sdk/anthropic";
import { createFal } from "@ai-sdk/fal";
import { createGoogle } from "@ai-sdk/google";
import { createOpenAI } from "@ai-sdk/openai";
import type { Experimental_VideoModelV4 as VideoModel } from "@ai-sdk/provider";
import {
  cancelResponseBody,
  DownloadError,
  fetchWithValidatedRedirects,
  isRecord,
  readResponseWithSizeLimit,
  type FetchFunction,
} from "@ai-sdk/provider-utils";
import { createReplicate } from "@ai-sdk/replicate";
import { createOpenRouter } from "@openrouter/ai-sdk-provider";
import {
  gateway as vercelGateway,
  type ImageModel,
  type LanguageModel,
  type SpeechModel,
  type TranscriptionModel,
} from "ai";

import {
  PROVIDER_REGISTRY,
  assertProviderEnabled,
  PROVIDERS,
  providersFor,
  type ProviderId,
} from "../fork/providers.js";
import { workersAIImage } from "../fork/workers-ai.js";
import { errorMessage } from "./errors.js";
import { publisherVideo } from "./fal-video.js";

type Environment = Record<string, string | undefined>;

export type GatewayBackend = "vercel" | "cloudflare";
export type GatewayModality =
  | "language"
  | "image"
  | "video"
  | "speech"
  | "transcription";
export type CloudflareProvider = ProviderId;

export interface CloudflareGatewayConfig {
  accountId: string;
  gatewayId: string;
  headers: Record<string, string>;
}

export interface CloudflareModelRoute {
  provider: CloudflareProvider;
  modelId: string;
}

export class CloudflareGatewayConfigurationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CloudflareGatewayConfigurationError";
  }
}

const EXPLICIT_PROVIDER_PREFIXES = new Map<string, CloudflareProvider>(
  PROVIDERS.map((id) => [id, id])
);

// Provider SDKs require a credential even when Cloudflare supplies the real
// provider key from BYOK. This value is removed before every gateway request.
const CLOUDFLARE_BYOK_CREDENTIAL = "cloudflare-byok";
// A missing stored key must fail instead of spending Cloudflare credits.
// https://developers.cloudflare.com/ai-gateway/features/unified-billing/
const REQUIRE_BYOK = "cf-aig-no-wholesale";

/** Cloudflare BYOK is the default in this fork; Vercel remains opt-in. */
export function resolveGatewayBackend(
  env: Environment = process.env
): GatewayBackend {
  const value = env.AI_CLI_GATEWAY?.trim().toLowerCase();
  if (!value || value === "cloudflare") return "cloudflare";
  if (value === "vercel") return "vercel";
  throw new Error(
    `AI_CLI_GATEWAY must be one of: vercel, cloudflare (got ${JSON.stringify(env.AI_CLI_GATEWAY)})`
  );
}

export function resolveCloudflareGatewayConfig(
  env: Environment = process.env
): CloudflareGatewayConfig {
  const accountId = env.CLOUDFLARE_ACCOUNT_ID?.trim();
  if (!accountId)
    throw new CloudflareGatewayConfigurationError(
      "CLOUDFLARE_ACCOUNT_ID is required when using the Cloudflare gateway"
    );
  const token =
    env.CLOUDFLARE_AI_GATEWAY_TOKEN?.trim() || env.CLOUDFLARE_API_TOKEN?.trim();
  if (!token)
    throw new CloudflareGatewayConfigurationError(
      "CLOUDFLARE_AI_GATEWAY_TOKEN or CLOUDFLARE_API_TOKEN is required when using the Cloudflare gateway"
    );
  return {
    accountId,
    gatewayId: env.CLOUDFLARE_AI_GATEWAY_ID?.trim() || "ai-cli",
    headers: {
      "cf-aig-authorization": `Bearer ${token}`,
      [REQUIRE_BYOK]: "true",
    },
  };
}

export function cloudflareProviderBaseURL(
  provider: CloudflareProvider,
  config: Pick<CloudflareGatewayConfig, "accountId" | "gatewayId">
): string {
  const gatewayURL = `https://gateway.ai.cloudflare.com/v1/${config.accountId}/${config.gatewayId}`;
  if (provider === "workers-ai")
    return `https://api.cloudflare.com/client/v4/accounts/${config.accountId}/ai`;
  return `${gatewayURL}/${PROVIDER_REGISTRY[provider].path}`;
}

/**
 * Explicit provider prefixes select that provider and are removed once. This
 * preserves nested IDs such as openrouter/openai/gpt-5-mini and
 * replicate/owner/model. Creator-style IDs fall back to OpenRouter for text and
 * Replicate for generated media, retaining the complete ID.
 */
export function routeCloudflareModel(
  modelId: string,
  modality: GatewayModality
): CloudflareModelRoute {
  const slash = modelId.indexOf("/");
  const prefix = slash === -1 ? modelId : modelId.slice(0, slash);

  if (prefix === "fal-ai") {
    const remainder = modelId.slice(slash + 1);
    if (slash === -1 || !remainder) {
      throw new Error('model ID must include a model after "fal-ai/"');
    }
    assertProviderSupports("fal", modality, modelId);

    // Most Fal-owned endpoint IDs themselves begin with `fal-ai/`, so retain
    // that namespace. H3 Max is published under Fal's top-level `minimax/`
    // namespace; accept the intuitive host-qualified spelling for this model.
    const falEndpoint = remainder.startsWith("minimax/h3-max")
      ? remainder
      : modelId;
    return { provider: "fal", modelId: falEndpoint };
  }

  const explicitProvider = EXPLICIT_PROVIDER_PREFIXES.get(prefix);
  if (explicitProvider) {
    const provider = explicitProvider;
    const strippedModelId = modelId.slice(slash + 1);
    if (slash === -1 || !strippedModelId) {
      throw new Error(`model ID must include a model after "${prefix}/"`);
    }
    assertProviderSupports(provider, modality, modelId);
    return { provider, modelId: strippedModelId };
  }

  if (modality === "language") {
    return { provider: "openrouter", modelId };
  }
  if (modality === "image" || modality === "video") {
    return { provider: "replicate", modelId };
  }

  throw unsupportedProviderError(modality, modelId);
}

export function languageModel(modelId: string): LanguageModel {
  if (resolveGatewayBackend() === "vercel") return vercelGateway(modelId);

  const route = routeCloudflareModel(modelId, "language");
  const providers = createCloudflareProviders();
  switch (route.provider) {
    case "anthropic":
      return providers.anthropic(route.modelId);
    case "openai":
      return providers.openai(route.modelId);
    case "google":
      return providers.google(route.modelId);
    case "openrouter":
      return providers.openrouter(route.modelId);
    default:
      throw unsupportedProviderError("language", modelId);
  }
}

export function imageModel(modelId: string): ImageModel {
  if (resolveGatewayBackend() === "vercel") return vercelGateway.image(modelId);

  const route = routeCloudflareModel(modelId, "image");
  if (route.provider === "workers-ai") {
    assertProviderEnabled(route.provider);
    return workersAIImage(route.modelId);
  }
  const providers = createCloudflareProviders();
  switch (route.provider) {
    case "openai":
      return providers.openai.image(route.modelId);
    case "google":
      return providers.google.image(route.modelId);
    case "openrouter":
      return providers.openrouter.imageModel(route.modelId);
    case "replicate":
      return providers.replicate.image(route.modelId);
    case "fal":
      return providers.fal.image(route.modelId);
    default:
      throw unsupportedProviderError("image", modelId);
  }
}

// Each adapter has its own provider options. Use the shared SDK interface
// here so Cloudflare models don't inherit Vercel's gateway-only options.
export function videoModel(modelId: string): VideoModel {
  if (resolveGatewayBackend() === "vercel") return vercelGateway.video(modelId);

  const route = routeCloudflareModel(modelId, "video");
  const providers = createCloudflareProviders();
  switch (route.provider) {
    case "google":
      return providers.google.video(route.modelId);
    case "openrouter":
      return providers.openrouter.videoModel(route.modelId);
    case "replicate":
      return providers.replicate.video(route.modelId);
    case "fal":
      return route.modelId.startsWith("fal-ai/")
        ? providers.fal.video(route.modelId)
        : publisherVideo(providers.falPublisher, route.modelId);
    default:
      throw unsupportedProviderError("video", modelId);
  }
}

/** Route provider-hosted video results back through Cloudflare BYOK. */
export function videoDownload(modelId: string) {
  if (resolveGatewayBackend() !== "cloudflare") return undefined;

  const route = routeCloudflareModel(modelId, "video");
  const config = resolveCloudflareGatewayConfig();
  switch (route.provider) {
    case "google":
      return createCloudflareGoogleVideoDownload(
        cloudflareProviderBaseURL("google", config),
        config.headers
      );
    case "openrouter":
      return createCloudflareOpenRouterVideoDownload(
        cloudflareProviderBaseURL("openrouter", config),
        config.headers
      );
    default:
      return undefined;
  }
}

export function createCloudflareGoogleVideoDownload(
  baseURL: string,
  gatewayHeaders: Record<string, string>,
  fetchFunction?: FetchFunction
) {
  return createCloudflareProviderVideoDownload(
    baseURL,
    gatewayHeaders,
    (url) => {
      const isGoogleFileURL =
        url.protocol === "https:" &&
        url.hostname === "generativelanguage.googleapis.com" &&
        (url.pathname === "/v1beta" || url.pathname.startsWith("/v1beta/"));
      if (!isGoogleFileURL) return undefined;

      const gatewayURL = new URL(
        `${baseURL}${url.pathname.slice("/v1beta".length)}${url.search}`
      );
      // The Google SDK can append a provider key to its file URL.
      gatewayURL.searchParams.delete("key");
      return gatewayURL;
    },
    fetchFunction
  );
}

export function createCloudflareOpenRouterVideoDownload(
  baseURL: string,
  gatewayHeaders: Record<string, string>,
  fetchFunction?: FetchFunction
) {
  return createCloudflareProviderVideoDownload(
    baseURL,
    gatewayHeaders,
    (url) => {
      const isOpenRouterVideoURL =
        url.protocol === "https:" &&
        url.host === "openrouter.ai" &&
        /^\/api\/v1\/videos\/[^/]+\/content$/.test(url.pathname);
      return isOpenRouterVideoURL
        ? new URL(
            `${baseURL}${url.pathname.slice("/api/v1".length)}${url.search}`
          )
        : undefined;
    },
    fetchFunction
  );
}

function createCloudflareProviderVideoDownload(
  baseURL: string,
  gatewayHeaders: Record<string, string>,
  mapToGatewayURL: (url: URL) => URL | undefined,
  fetchFunction?: FetchFunction
) {
  return async ({
    url,
    abortSignal,
  }: {
    url: URL;
    abortSignal?: AbortSignal;
  }): Promise<{ data: Uint8Array; mediaType: string | undefined }> => {
    const gatewayURL = mapToGatewayURL(url);
    const downloadURL = gatewayURL ?? url;
    const urlText = downloadURL.toString();
    const response = await fetchWithValidatedRedirects({
      url: urlText,
      headers: gatewayURL
        ? cloudflareGatewayHeaders(gatewayHeaders)
        : undefined,
      abortSignal,
      ...(fetchFunction ? { fetch: fetchFunction } : {}),
      trustedOrigin: baseURL,
    });

    if (!response.ok) {
      await cancelResponseBody(response);
      throw new DownloadError({
        url: urlText,
        statusCode: response.status,
        statusText: response.statusText,
      });
    }

    return {
      data: await readResponseWithSizeLimit({ response, url: urlText }),
      mediaType: response.headers.get("content-type") ?? undefined,
    };
  };
}

export function speechModel(modelId: string): SpeechModel {
  if (resolveGatewayBackend() === "vercel")
    return vercelGateway.speechModel(modelId);

  const route = routeCloudflareModel(modelId, "speech");
  const providers = createCloudflareProviders();
  switch (route.provider) {
    case "openai":
      return providers.openai.speech(route.modelId);
    case "google":
      return providers.google.speech(route.modelId);
    case "fal":
      return providers.fal.speech(route.modelId);
    default:
      throw unsupportedProviderError("speech", modelId);
  }
}

export function transcriptionModel(modelId: string): TranscriptionModel {
  if (resolveGatewayBackend() === "vercel")
    return vercelGateway.transcriptionModel(modelId);

  const route = routeCloudflareModel(modelId, "transcription");
  const providers = createCloudflareProviders();
  switch (route.provider) {
    case "openai":
      return providers.openai.transcription(route.modelId);
    case "google":
      return providers.google.transcription(route.modelId);
    case "fal":
      // The Fal transcription adapter inserts `fal-ai/` itself.
      return withCloudflareFalTranscriptionDefaults(
        providers.fal.transcription(route.modelId.replace(/^fal-ai\//, ""))
      );
    default:
      throw unsupportedProviderError("transcription", modelId);
  }
}

type FalTranscriptionModel = ReturnType<
  ReturnType<typeof createFal>["transcription"]
>;

/**
 * Fal's current transcription API accepts segment chunks by default, while
 * the SDK emits the older word default when no Fal provider options exist.
 */
export function withCloudflareFalTranscriptionDefaults(
  model: FalTranscriptionModel
): FalTranscriptionModel {
  const doGenerate = model.doGenerate.bind(model);
  model.doGenerate = (options) =>
    doGenerate({
      ...options,
      providerOptions: {
        ...options.providerOptions,
        fal: {
          chunkLevel: "segment",
          ...options.providerOptions?.fal,
        },
      },
    });
  return model;
}

export function createCloudflareProviders(env: Environment = process.env) {
  const config = resolveCloudflareGatewayConfig(env);
  const replicateBaseURL = cloudflareProviderBaseURL("replicate", config);
  const falBaseURL = cloudflareProviderBaseURL("fal", config);
  const byokFetch = createCloudflareByokFetch();
  const options = (provider: CloudflareProvider) => ({
    apiKey: CLOUDFLARE_BYOK_CREDENTIAL,
    baseURL: cloudflareProviderBaseURL(provider, config),
    headers: config.headers,
    fetch: byokFetch,
  });
  const fal = (publisher = false) =>
    createFal({
      apiKey: CLOUDFLARE_BYOK_CREDENTIAL,
      baseURL: falBaseURL,
      headers: config.headers,
      fetch: createCloudflareFalFetch(falBaseURL, globalThis.fetch, publisher),
    });

  return {
    anthropic: createAnthropic(options("anthropic")),
    openai: createOpenAI(options("openai")),
    google: createGoogle(options("google")),
    openrouter: createOpenRouter(options("openrouter")),
    replicate: createReplicate({
      apiToken: CLOUDFLARE_BYOK_CREDENTIAL,
      baseURL: replicateBaseURL,
      headers: config.headers,
      fetch: createCloudflareReplicateFetch(replicateBaseURL),
    }),
    fal: fal(),
    get falPublisher() {
      return fal(true);
    },
  };
}

function assertProviderSupports(
  provider: CloudflareProvider,
  modality: GatewayModality,
  originalModelId: string
): void {
  const supported = providersFor(modality === "language" ? "text" : modality);
  if (!supported.includes(provider))
    throw unsupportedProviderError(modality, originalModelId, supported);
}

function unsupportedProviderError(
  modality: GatewayModality,
  modelId: string,
  supportedProviders: CloudflareProvider[] = providersFor(
    modality === "language" ? "text" : modality
  )
): Error {
  const prefixes = supportedProviders
    .map((provider) => `${provider}/`)
    .join(", ");
  return new Error(
    `Cloudflare ${modality} model ${JSON.stringify(modelId)} is not supported; use one of these provider prefixes: ${prefixes}`
  );
}

type ProviderFetch = FetchFunction;

/**
 * Cloudflare injects the stored provider key. Provider SDK credentials are
 * placeholders only and must never reach the gateway.
 */
export function createCloudflareByokFetch(
  fetchFunction: ProviderFetch = globalThis.fetch
): ProviderFetch {
  const cloudflareFetch = async (
    input: Parameters<ProviderFetch>[0],
    init?: Parameters<ProviderFetch>[1]
  ): Promise<Response> => {
    const originalUrl = requestURL(input);
    if (!isCloudflareGatewayURL(originalUrl)) return fetchFunction(input, init);

    const gatewayUrl = new URL(originalUrl);
    gatewayUrl.searchParams.delete("key");
    const headers = cloudflareGatewayHeaders(requestHeaders(input, init));
    const request =
      input instanceof Request
        ? new Request(gatewayUrl, input)
        : gatewayUrl.toString();
    // Provider keys belong in Cloudflare, not request headers/query strings.
    // Refuse redirects so a gateway token cannot be forwarded to another host.
    // Provider-owned media downloads use the dedicated safe download adapters.
    return fetchFunction(request, { ...init, headers, redirect: "error" });
  };
  return Object.assign(cloudflareFetch, {
    preconnect: fetchFunction.preconnect,
  });
}

/**
 * Fal's image adapter honors baseURL, while its speech, transcription, and
 * video adapters use absolute Fal URLs. Cloudflare's Fal route accepts those
 * alternative targets in `x-fal-target-url` on the provider base endpoint.
 */
export function createCloudflareFalFetch(
  baseURL: string,
  fetchFunction: ProviderFetch = globalThis.fetch,
  publisher = false
): ProviderFetch {
  const byokFetch = createCloudflareByokFetch(fetchFunction);
  const cloudflareFetch = async (
    input: Parameters<ProviderFetch>[0],
    init?: Parameters<ProviderFetch>[1]
  ): Promise<Response> => {
    const request = normalizeRequestInput(input, init);
    const targetURL = request?.url ?? requestURL(input);
    if (!isFalInferenceURL(targetURL)) {
      const response = await byokFetch(input, init);
      if (
        targetURL.startsWith(baseURL + "/") &&
        (request?.method ?? init?.method ?? "GET").toUpperCase() === "POST"
      )
        await checkFalSubmission(response, targetURL);
      return response;
    }

    const headers = request
      ? new Headers(request.headers)
      : requestHeaders(input, init);
    // @ai-sdk/fal prepends fal-ai/ to every video submission, even when
    // another publisher owns the endpoint. Never rewrite a returned poll URL.
    const submit = requestMethod(input, init) === "POST";
    const target =
      publisher && submit
        ? targetURL.replace(
            "https://queue.fal.run/fal-ai/",
            "https://queue.fal.run/"
          )
        : targetURL;
    headers.set("x-fal-target-url", target);
    const response = request
      ? await byokFetch(new Request(baseURL, request), { headers })
      : await byokFetch(baseURL, { ...init, headers });
    if (!response.ok && new URL(targetURL).pathname.includes("/requests/")) {
      const body: unknown = await response
        .clone()
        .json()
        .catch(() => undefined);
      // This 400 is Fal's normal pending result response, not a failed job.
      // Keep it intact for @ai-sdk/fal's doStatus pending-state handler.
      // @ai-sdk/fal expects error.message and drops detail[] when
      // doStatus turns an APICallError into a terminal status. Preserve Fal's
      // real validation fields before that lossy conversion.
      if (
        isRecord(body) &&
        body.detail !== undefined &&
        body.detail !== "Request is still in progress"
      ) {
        throw Object.assign(new Error(errorMessage(body)), {
          statusCode: response.status,
          requestSubmitted: true,
          url: targetURL,
        });
      }
    }
    if (submit && !new URL(target).pathname.includes("/requests/"))
      await checkFalSubmission(response, target);
    return response;
  };

  return Object.assign(cloudflareFetch, {
    preconnect: fetchFunction.preconnect,
  });
}

/** Only a rejected POST can attest that no media job was accepted. Polling
 * errors and ambiguous timeouts deliberately retain the default stop policy. */
async function checkFalSubmission(
  response: Response,
  url: string
): Promise<void> {
  if (![402, 403, 429].includes(response.status)) return;
  const detail = await response.clone().text();
  // Fal's unlock bug has emitted both phrases for the same positive-balance lock:
  // https://github.com/fal-ai/fal/issues/1163 · https://github.com/fal-ai/fal/issues/489
  const balanceLocked = response.status === 403 && isFalBalanceLock(detail);
  if (response.status === 403 && !balanceLocked) return;
  throw Object.assign(
    new Error(`Fal submission rejected (HTTP ${response.status}): ${detail}`),
    {
      statusCode: response.status,
      requestSubmitted: false,
      url,
      ...(balanceLocked ? { code: "TOP_UP" } : {}),
    }
  );
}

function isFalBalanceLock(body: string): boolean {
  let detail = body;
  try {
    const parsed: unknown = JSON.parse(body);
    if (isRecord(parsed) && typeof parsed.detail === "string")
      detail = parsed.detail;
  } catch {
    // Plain-text provider errors use the same exact message.
  }
  return /^User is locked\.\s*Reason:\s*(?:TOP_UP\b|Exhausted balance\b)/i.test(
    detail.trim()
  );
}

function cloudflareGatewayHeaders(headers: HeadersInit): Headers {
  const sanitized = new Headers(headers);
  sanitized.delete("authorization");
  sanitized.delete("x-goog-api-key");
  sanitized.delete("x-api-key");
  sanitized.set(REQUIRE_BYOK, "true");
  return sanitized;
}

function isCloudflareGatewayURL(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === "https:" &&
      parsed.hostname === "gateway.ai.cloudflare.com"
    );
  } catch {
    return false;
  }
}

function isFalInferenceURL(url: string): boolean {
  try {
    const parsed = new URL(url);
    return (
      parsed.protocol === "https:" &&
      (parsed.hostname === "fal.run" || parsed.hostname === "queue.fal.run")
    );
  } catch {
    return false;
  }
}

/**
 * Let the SDK poll and cancel predictions. Replicate returns absolute URLs on
 * its own host, so point each status check back through Cloudflare BYOK.
 */
export function createCloudflareReplicateFetch(
  baseURL: string,
  fetchFunction: ProviderFetch = globalThis.fetch
): ProviderFetch {
  const byokFetch = createCloudflareByokFetch(fetchFunction);
  const cloudflareFetch = async (
    input: Parameters<ProviderFetch>[0],
    init?: Parameters<ProviderFetch>[1]
  ): Promise<Response> => {
    const request = normalizeRequestInput(input, init);
    const url = request?.url ?? requestURL(input);
    const method = request?.method ?? requestMethod(input, init);
    const headers = request
      ? new Headers(request.headers)
      : requestHeaders(input, init);
    // Return the prediction ID immediately, even for slow image models.
    if (url.startsWith(`${baseURL}/`)) headers.delete("prefer");

    const sourceBody =
      request && request.body && isReplicateFlux2ModelURL(url, baseURL)
        ? await request.clone().text()
        : init?.body;
    const body = rewriteReplicateFlux2InputImages(
      url,
      baseURL,
      method,
      sourceBody
    );
    if (body !== sourceBody) headers.delete("content-length");
    const outboundInput = request
      ? new Request(request, {
          headers,
          ...(body === undefined ? {} : { body }),
        })
      : input;
    const response = await byokFetch(
      outboundInput,
      request ? undefined : { ...init, body, headers }
    );
    if (!response.ok) return response;

    // Output files use this provider fetch too. Leave CDN bytes untouched.
    if (!url.startsWith(`${baseURL}/`)) return response;

    const prediction: unknown = await response
      .clone()
      .json()
      .catch(() => null);
    if (
      !isRecord(prediction) ||
      typeof prediction.id !== "string" ||
      typeof prediction.status !== "string"
    )
      return response;

    const get = `${baseURL}/predictions/${encodeURIComponent(prediction.id)}`;
    const urls = isRecord(prediction.urls) ? prediction.urls : {};
    const responseHeaders = new Headers(response.headers);
    responseHeaders.delete("content-length");
    return Response.json(
      { ...prediction, urls: { ...urls, get } },
      {
        status: response.status,
        headers: responseHeaders,
      }
    );
  };

  return Object.assign(cloudflareFetch, {
    preconnect: fetchFunction.preconnect,
  });
}

function requestURL(input: Parameters<ProviderFetch>[0]): string {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.toString();
  return input.url;
}

function normalizeRequestInput(
  input: Parameters<ProviderFetch>[0],
  init?: Parameters<ProviderFetch>[1]
): Request | undefined {
  return input instanceof Request ? new Request(input, init) : undefined;
}

function requestMethod(
  input: Parameters<ProviderFetch>[0],
  init?: Parameters<ProviderFetch>[1]
): string {
  return (init?.method ?? (input instanceof Request ? input.method : "GET"))
    .trim()
    .toUpperCase();
}

function requestHeaders(
  input: Parameters<ProviderFetch>[0],
  init?: Parameters<ProviderFetch>[1]
): Headers {
  const headers = new Headers(input instanceof Request ? input.headers : {});
  const overrides = new Headers(init?.headers);
  overrides.forEach((value, key) => headers.set(key, value));
  return headers;
}

/** Adapt the SDK's former numbered Flux 2 fields to Replicate's array schema. */
function rewriteReplicateFlux2InputImages(
  url: string,
  baseURL: string,
  method: string,
  body: BodyInit | null | undefined
): BodyInit | null | undefined {
  if (
    method !== "POST" ||
    typeof body !== "string" ||
    !isReplicateFlux2ModelURL(url, baseURL)
  ) {
    return body;
  }

  try {
    const payload: unknown = JSON.parse(body);
    if (!isRecord(payload) || !isRecord(payload.input)) return body;
    const { input } = payload;
    const numberedImages = Object.entries(input)
      .flatMap(([key, value]) => {
        const match = /^input_image(?:_(\d+))?$/.exec(key);
        return match
          ? [{ key, position: match[1] ? Number(match[1]) : 1, value }]
          : [];
      })
      .sort((left, right) => left.position - right.position);
    if (numberedImages.length === 0) return body;

    const rewrittenInput = { ...input };
    for (const image of numberedImages) delete rewrittenInput[image.key];
    rewrittenInput.input_images = numberedImages.map((image) => image.value);

    return JSON.stringify({ ...payload, input: rewrittenInput });
  } catch {
    return body;
  }
}

function isReplicateFlux2ModelURL(url: string, baseURL: string): boolean {
  try {
    const parsedURL = new URL(url);
    const parsedBaseURL = new URL(baseURL);
    const basePath = parsedBaseURL.pathname.replace(/\/$/, "");
    const modelPathPrefix = `${basePath}/models/black-forest-labs/flux-2-`;
    const modelPath = parsedURL.pathname.slice(modelPathPrefix.length);
    return (
      parsedURL.origin === parsedBaseURL.origin &&
      parsedURL.pathname.startsWith(modelPathPrefix) &&
      /^[^/]+\/predictions$/.test(modelPath)
    );
  } catch {
    return false;
  }
}
