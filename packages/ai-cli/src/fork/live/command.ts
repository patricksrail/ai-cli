/** Voice sessions never replay input, switch providers or save audio. */
import type { Command } from "../../lib/command.js";
import {
  resolveCloudflareGatewayConfig,
  resolveGatewayBackend,
} from "../../lib/gateway.js";
import { readStdin } from "../../lib/stdin.js";
import { modelPreferences, parseRoute } from "../model-preferences.js";
import { qualifyProviderModels } from "../options.js";
import { bytesPerMs, checkAudio, openAudio } from "./audio.js";
import { converse } from "./session.js";

interface Options {
  gateway?: string;
  provider?: string;
  model?: string;
  turnDetection?: string;
  check?: boolean;
  pcm?: boolean;
}

export function registerLiveCommand(program: Command) {
  program
    .command("live")
    .description(
      "Talk to OpenAI Realtime through Cloudflare (experimental). Use headphones. Ctrl+C stops."
    )
    .option(
      "-m, --model <id>",
      "OpenAI Realtime model (default from model preferences)"
    )
    .option("--gateway <name>", "Only cloudflare supports live voice")
    .option("--provider <name>", "Use openai with its native model ID")
    .option(
      "--turn-detection <mode>",
      "server-vad (pauses, default), semantic-vad (meaning), disabled (Enter to start and finish)"
    )
    .option(
      "--check",
      "Record two seconds and play them back locally. No network."
    )
    .option(
      "--pcm",
      "One turn from stdin to stdout, both raw 24 kHz mono PCM16. No devices."
    )
    .action((_, opts: Options) => live(opts));
}

async function live(opts: Options) {
  const mode = opts.turnDetection ?? "server-vad";
  if (mode !== "server-vad" && mode !== "semantic-vad" && mode !== "disabled")
    throw new Error(
      "Use --turn-detection server-vad, semantic-vad or disabled."
    );
  if (opts.pcm && opts.check)
    throw new Error("Use --check alone for local microphone playback.");
  if (
    opts.pcm
      ? process.stdin.isTTY || process.stdout.isTTY
      : !process.stdin.isTTY
  )
    throw new Error(
      "Use a terminal for voice, or pipe audio with ai live --pcm < in.pcm > out.pcm."
    );

  const route =
    opts.provider || opts.model
      ? qualifyProviderModels(opts.provider, opts.model)
      : modelPreferences().defaults.live;
  const { provider, modelId } = parseRoute(route);
  if (!opts.check) {
    if (
      resolveGatewayBackend({
        AI_CLI_GATEWAY: opts.gateway ?? process.env.AI_CLI_GATEWAY,
      }) !== "cloudflare" ||
      provider !== "openai" ||
      !/^gpt-realtime(?:-[\w.-]+)?$/.test(modelId) ||
      /transcrib|whisper|translate/.test(modelId)
    )
      throw new Error(
        "Live voice requires Cloudflare and an OpenAI Realtime model. Try ai live -m openai/gpt-realtime-2.1-mini."
      );
    resolveCloudflareGatewayConfig();
  }
  const pcm = opts.pcm ? await readStdin() : null;
  if (opts.pcm && (!pcm || pcm.length < 100 * bytesPerMs || pcm.length % 2))
    throw new Error(
      "Expected at least 100 ms of raw 24 kHz mono PCM16 audio on stdin."
    );

  const controller = new AbortController();
  const quit = () => controller.abort();
  process.once("SIGINT", quit);
  process.once("SIGTERM", quit);
  let devices: Awaited<ReturnType<typeof openAudio>> | undefined;
  // Stop the microphone immediately, even while the socket is closing.
  const stopAudio = () => {
    devices?.input.close();
    devices?.output.stop();
  };
  try {
    if (!pcm) {
      console.error(
        "Opening microphone and speaker. Use headphones to avoid echo."
      );
      devices = await openAudio().catch((error) => {
        throw new Error(
          `Check microphone access, default audio devices and native dependencies (bun install). ${error.message}`
        );
      });
      if (controller.signal.aborted) return;
      controller.signal.addEventListener("abort", stopAudio, { once: true });
      if (opts.check) return await checkAudio(devices.input, devices.output);
    }
    console.error(`Cloudflare · ${route} · ${mode} · Ctrl+C to stop`);
    await converse({ modelId, mode, controller, devices, pcm });
  } catch (error) {
    if (!controller.signal.aborted) throw error;
    if (controller.signal.reason?.name !== "AbortError")
      throw controller.signal.reason;
  } finally {
    stopAudio();
    process.off("SIGINT", quit);
    process.off("SIGTERM", quit);
  }
}
