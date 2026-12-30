/** Register CLI routing/selection flags. Generation constraints remain on the
 * parsed options object and are passed by each command to runJobs. */
import type { Command } from "../lib/command.js";
import { resolveGatewayBackend } from "../lib/gateway.js";
import type { GenerationModality as Modality } from "../lib/models.js";
import { parseProvider } from "./catalog.js";
import type { GenerationPolicy } from "./generation.js";
import { resolveModel, modelPreferences } from "./model-preferences.js";
import { PROVIDERS } from "./providers.js";
import { selectModel } from "./selection.js";

export interface RoutingOptions extends GenerationPolicy {
  gateway?: string;
  webSearch?: boolean;
  model?: string;
  best?: boolean;
  cheapest?: boolean;
  quiet?: boolean;
}

export async function withGateway<T>(
  gateway: string | undefined,
  action: () => Promise<T>
): Promise<T> {
  const previous = process.env.AI_CLI_GATEWAY;
  try {
    if (gateway !== undefined) process.env.AI_CLI_GATEWAY = gateway;
    resolveGatewayBackend();
    return await action();
  } finally {
    if (previous === undefined) delete process.env.AI_CLI_GATEWAY;
    else process.env.AI_CLI_GATEWAY = previous;
  }
}

/** Resolve saved names before any command looks up a catalog. Unknown short
 * names still use discovery. With --provider, IDs are native to that host,
 * so the creator in e.g. openrouter/openai/gpt-5 must survive intact. */
export function qualifyProviderModels(
  provider: string | undefined,
  model?: string,
  modality?: Modality
): string {
  const selected = provider ? parseProvider(provider) : undefined;
  if (!model?.trim()) {
    if (!selected) throw new Error("--model requires a model ID");
    throw new Error(
      `--provider requires --model. Browse with ai models --provider ${selected}`
    );
  }
  const preferences = modelPreferences();
  return model
    .split(",")
    .map((id) => {
      const name = id.trim();
      if (!selected && !preferences.preferred.some((m) => m.alias === name))
        return name;
      return resolveModel(name, { provider: selected, modality, preferences })
        .route;
    })
    .join(",");
}

/** Small registration seam keeps fork routing out of upstream command bodies. */
export function addRoutingOptions(
  command: Command,
  modality: Modality = "text"
) {
  command
    .option(
      "--gateway <name>",
      "Gateway: cloudflare (default) or vercel; overrides AI_CLI_GATEWAY"
    )
    .option(
      "--provider <name>",
      `Cloudflare provider: ${PROVIDERS.join(", ")}; use -m with its native ID`
    );
  command
    .option(
      "--best",
      "Use saved best model; combine with --free for the best free preference"
    )
    .option(
      "--free",
      "Choose a free model; provider billing/quota checks apply (ai providers --all)"
    )
    .option(
      "--cheapest",
      modality === "image"
        ? "Use saved low-cost image model; --size 512x512 for a small draft"
        : "Use saved low-cost model; see ai models --cheapest"
    )
    .option(
      "--fallbacks <models>",
      "Ordered fallback route IDs or saved aliases, comma-separated"
    )
    .option(
      "--no-fallback",
      "Attempt only the selected model; disable saved fallback routes"
    );
  if (modality === "text" || modality === "image") {
    command
      .option(
        "--web-search",
        "Enable provider web search; separate fees/quota may apply"
      )
      .option("--no-web-search", "Disable provider web search (the default)");
  }
  return {
    action<TArgument, TOptions>(
      handler: (
        argument: TArgument,
        options: TOptions
      ) => unknown | Promise<unknown>
    ): Command {
      return command.action(
        async (argument: TArgument, options: TOptions & RoutingOptions) => {
          await withGateway(options.gateway, async () => {
            if (options.fallback === false && options.fallbacks)
              throw new Error("Use --fallbacks or --no-fallback, not both");
            const cloudflare = resolveGatewayBackend() === "cloudflare";
            if (options.fallbacks && !cloudflare)
              throw new Error("--fallbacks requires Cloudflare");
            const preset = options.best || options.free || options.cheapest;
            if (options.provider && !cloudflare)
              throw new Error(
                "--provider selects a Cloudflare BYOK provider; omit it for Vercel"
              );
            if (cloudflare && (options.model || (options.provider && !preset)))
              options.model = qualifyProviderModels(
                options.provider,
                options.model,
                modality
              );
            if (preset) {
              if (!cloudflare)
                throw new Error(
                  "--best, --free and --cheapest require Cloudflare"
                );
              if (
                options.model &&
                (!options.free || options.best || options.cheapest)
              )
                throw new Error(
                  "Choose -m or a model selection flag (--best, --free, --cheapest)"
                );
              const selected = await selectModel(modality, options);
              options.model = selected.id;
              if (!options.quiet)
                process.stderr.write(
                  `Selected ${selected.id}: ${selected.reason}\n`
                );
            }
            // --free promises free generation; hosted search can be billed
            // separately even on a zero-token-price model (notably OpenRouter).
            if (options.free && options.webSearch === true) {
              options.webSearch = false;
              if (!options.quiet)
                process.stderr.write(
                  "Web search disabled by --free: search may be billed separately.\n"
                );
            }
            const previousFree = process.env.AI_CLI_FREE_ONLY;
            try {
              // Recheck free-only billing at inference, not just discovery.
              if (options.free) process.env.AI_CLI_FREE_ONLY = "1";
              // Commands pass these options into runJobs. The generation policy
              // is explicit at the call site instead of hidden in async storage.
              await handler(argument, options);
            } finally {
              if (previousFree === undefined)
                delete process.env.AI_CLI_FREE_ONLY;
              else process.env.AI_CLI_FREE_ONLY = previousFree;
            }
          });
        }
      );
    },
  };
}
