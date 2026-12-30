import pkg from "../package.json";
import { registerAudioCommand } from "./commands/audio.js";
import { registerAuthCommands } from "./commands/auth.js";
import { registerDecideCommand } from "./commands/decide.js";
import { registerImageCommand } from "./commands/image.js";
import { registerModelsCommand } from "./commands/models.js";
import { registerTextCommand } from "./commands/text.js";
import { registerVideoCommand } from "./commands/video.js";
import { registerDiagnostics } from "./fork/diagnostics.js";
import { registerLiveCommand } from "./fork/live/command.js";
import { Command } from "./lib/command.js";

export function createProgram(): Command {
  const program = new Command();

  program
    .name("ai")
    .description(
      "Generate text, images, video and audio; make typed decisions.\n\nDefault gateway: cloudflare.\nUse --gateway <name> on a command to override; see ai gateways.\nDefault text model: google/gemini-3.8-flash (Google free-tier eligible).\nUse -m <full-id>, --best, --free or --cheapest to choose a model.\nSee ai providers and ai models; check setup with ai doctor.\nDecisions require explicit --gateway vercel."
    )
    .version(pkg.version);

  registerTextCommand(program);
  registerImageCommand(program);
  registerVideoCommand(program);
  registerAudioCommand(program);
  registerLiveCommand(program);
  registerDecideCommand(program);
  registerModelsCommand(program);
  registerAuthCommands(program);
  registerDiagnostics(program);
  program
    .command("mcp")
    .description("Expose selected CLI commands as MCP tools over stdio");

  return program;
}
