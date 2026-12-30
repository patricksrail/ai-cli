/**
 * Use @ai-sdk/fal for the queue, polling, webhooks and results. Publisher
 * endpoints keep their own input schema and the CLI's older saved jobs.
 * https://fal.ai/docs/documentation/model-apis/inference/queue
 */
import type { FalProvider } from "@ai-sdk/fal";
import type {
  Experimental_VideoModelV4 as VideoModel,
  Experimental_VideoModelV4CallOptions as VideoOptions,
} from "@ai-sdk/provider";
import {
  convertImageModelFileToDataUri as mediaUrl,
  isRecord,
} from "@ai-sdk/provider-utils";

const QUEUE = "https://queue.fal.run";
const H3 = "minimax/h3-max";

// Old jobs stored the endpoint and ID. Fal's result path uses the app name
// without the inference subpath. New jobs already contain both SDK URLs.
function falOperation(value: unknown) {
  const { submitUrl, responseUrl, endpointId, requestId } = isRecord(value)
    ? value
    : {};
  if (typeof submitUrl === "string" && typeof responseUrl === "string")
    return { submitUrl, responseUrl };
  if (typeof endpointId === "string" && typeof requestId === "string") {
    const depth = /^(workflows|comfy)\//.test(endpointId) ? 3 : 2;
    const app = endpointId.split("/").slice(0, depth).join("/");
    return {
      submitUrl: `${QUEUE}/${endpointId}`,
      responseUrl: `${QUEUE}/${app}/requests/${encodeURIComponent(requestId)}`,
    };
  }
  throw new Error("Invalid Fal video operation");
}

function falRequestId(responseUrl: string) {
  return new URL(responseUrl).pathname.split("/").at(-1)!;
}

/** The native adapter handles prompt, first frame, seed and webhooks. Pass
 * the remaining fields through providerOptions.fal. The existing publisher
 * routes use numeric seconds, whereas the SDK normally adds an "s" suffix.
 * https://fal.ai/models/minimax/h3-max/text-to-video/api
 * https://fal.ai/models/minimax/h3-max/image-to-video/api
 * https://fal.ai/models/minimax/h3-max/reference-to-video/api
 */
function publisherInput(modelId: string, options: VideoOptions) {
  const fal = { ...options.providerOptions.fal };
  if (options.duration != null) fal.duration = options.duration;
  if (options.generateAudio != null) fal.generate_audio = options.generateAudio;
  if (options.resolution) fal.resolution = options.resolution;
  const last = options.frameImages?.find(
    (frame) => frame.frameType === "last_frame"
  );
  if (last) fal.end_image_url = mediaUrl(last.image);

  let { aspectRatio } = options;
  if (modelId !== H3 && !modelId.startsWith(H3 + "/"))
    return { endpoint: modelId, fal, aspectRatio };

  if (!options.prompt?.trim()) throw new Error("H3 Max requires a prompt");
  if (options.fps != null) throw new Error("H3 Max does not support --fps");
  if (options.resolution) {
    // Fal chooses the canvas dimensions. Map portrait and landscape to the
    // same tier, e.g. 1080x1920 and 1920x1080 both request 1080P.
    const side = Math.min(...options.resolution.split("x").map(Number));
    if (![480, 768, 1080].includes(side))
      throw new Error(
        "Use 480, 768 or 1080 pixels on the short side for H3 Max"
      );
    fal.resolution = `${side}P`;
  }

  for (const ref of options.inputReferences ?? []) {
    const key = ref.mediaType?.startsWith("video/")
      ? "reference_video_urls"
      : "reference_image_urls";
    const urls = fal[key] ?? [];
    if (!Array.isArray(urls)) throw new Error(`fal.${key} must be an array`);
    fal[key] = [...urls, mediaUrl(ref)];
  }
  const references =
    fal.reference_image_urls ||
    fal.reference_video_urls ||
    fal.reference_audio_urls;
  const frames = options.image || fal.image_url || fal.end_image_url;
  const kind = references ? "reference" : frames ? "image" : "text";
  const endpoint = modelId === H3 ? `${H3}/${kind}-to-video` : modelId;
  if (
    (references && !endpoint.endsWith("/reference-to-video")) ||
    (frames && endpoint.endsWith("/text-to-video"))
  )
    throw new Error(
      "H3 Max inputs conflict with the selected endpoint. Use -m h3-max to select it automatically."
    );
  if (endpoint.endsWith("/image-to-video")) {
    if (aspectRatio && aspectRatio !== "adaptive")
      throw new Error(
        "H3 Max uses the frame's aspect ratio. Omit --aspect-ratio."
      );
    aspectRatio = undefined;
  }
  return { endpoint, fal, aspectRatio };
}

export function publisherVideo(fal: FalProvider, modelId: string): VideoModel {
  const model = fal.video(modelId);
  return {
    specificationVersion: model.specificationVersion,
    provider: model.provider,
    modelId,
    maxVideosPerCall: model.maxVideosPerCall,
    async doStart(options) {
      const {
        endpoint,
        fal: input,
        aspectRatio,
      } = publisherInput(modelId, options);
      const started = await fal.video(endpoint).doStart!({
        ...options,
        aspectRatio,
        providerOptions: { ...options.providerOptions, fal: input },
      });
      // Save the real endpoint without the webhook query (it may be secret).
      const { responseUrl } = falOperation(started.operation);
      return {
        ...started,
        operation: { submitUrl: `${QUEUE}/${endpoint}`, responseUrl },
        response: {
          ...started.response,
          headers: {
            ...started.response.headers,
            "x-request-id": falRequestId(responseUrl),
          },
        },
      };
    },
    async doStatus(options) {
      const operation = falOperation(options.operation);
      const result = await model.doStatus!({ ...options, operation });
      if (result.status === "completed") {
        // Keep the provider's request ID alongside the gateway's log ID.
        const id = falRequestId(operation.responseUrl);
        result.providerMetadata = {
          fal: { ...result.providerMetadata?.fal, requestId: id },
        };
        result.response.headers = {
          ...result.response.headers,
          "x-request-id": id,
        };
      }
      return result;
    },
  };
}
