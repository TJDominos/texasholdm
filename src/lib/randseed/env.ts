import {
  MAX_RUNTIME_FRAME_WIDTH,
  getRandseedGameId,
  getRandseedHostOrigin,
  type RuntimeViewportDeclaration,
} from "@randseed/game-sdk";

export const DESIGN_VIEWPORT_WIDTH = MAX_RUNTIME_FRAME_WIDTH; // 1280
export const DESIGN_VIEWPORT_HEIGHT = 720;

export const DEFAULT_RUNTIME_VIEWPORT: RuntimeViewportDeclaration = {
  designWidth: DESIGN_VIEWPORT_WIDTH,
  designHeight: DESIGN_VIEWPORT_HEIGHT,
  resizeMode: "responsive",
};

export function formatOpaquePlayerId(playerId: string): string {
  const trimmed = (playerId || "").trim();
  if (!trimmed) return "Player";
  if (trimmed.startsWith("bot_")) return trimmed;
  if (trimmed.length <= 12 && !/^[0-9a-f-]{10,}$/i.test(trimmed)) {
    return trimmed;
  }
  return `Player #${trimmed.slice(-4).toUpperCase()}`;
}

export function safeGetRandseedGameId(): string {
  try {
    return getRandseedGameId() || "";
  } catch {
    return "";
  }
}

export function safeGetRandseedHostOrigin(): string {
  try {
    return getRandseedHostOrigin() || "";
  } catch {
    return "";
  }
}

export const RANDSEED_GAME_ID = safeGetRandseedGameId();
export const RANDSEED_HOST_ORIGIN = safeGetRandseedHostOrigin();
export const GAME_SLUG = "royal-blackjack";

/**
 * Returns true when running inside the real RandSeed platform deployment.
 * In that environment, local preview mocks and localStorage account/stats fallbacks MUST NEVER activate.
 */
export function isRandseedPlatformHosted(): boolean {
  if (typeof window === "undefined") return false;
  const host = (window.location?.hostname || "").toLowerCase();
  if (
    host.endsWith(".randseedplay.com") ||
    host.endsWith(".randseed.org") ||
    host === "randseed.org" ||
    host === "randseedplay.com"
  ) {
    return true;
  }
  if (typeof document !== "undefined") {
    const metaHostOrigin = document
      .querySelector('meta[name="randseed-host-origin"]')
      ?.getAttribute("content");
    if (metaHostOrigin && metaHostOrigin.trim()) {
      return true;
    }
    const metaGameId = document
      .querySelector('meta[name="randseed-game-id"]')
      ?.getAttribute("content")
      ?.trim();
    if (metaGameId && metaGameId !== "royal-blackjack-preview") {
      return true;
    }
  }
  const resolvedId = safeGetRandseedGameId();
  if (resolvedId && resolvedId !== "royal-blackjack-preview") {
    return true;
  }
  return false;
}

/**
 * Returns true only in AI Studio preview (`*.run.app` / `*aistudio*`) or local sandbox dev
 * when not hosted on the RandSeed platform.
 */
export function isPreviewSandboxAllowed(): boolean {
  if (typeof window === "undefined") return false;
  if (isRandseedPlatformHosted()) return false;
  const host = (window.location?.hostname || "").toLowerCase();
  return (
    host.endsWith(".run.app") ||
    host.includes("aistudio") ||
    host === "localhost" ||
    host === "127.0.0.1" ||
    host === "0.0.0.0" ||
    host.endsWith(".local")
  );
}

export function isAiStudioHostedPreview(): boolean {
  if (typeof window === "undefined") return false;
  if (isRandseedPlatformHosted()) return false;
  const host = (window.location?.hostname || "").toLowerCase();
  return host.endsWith(".run.app") || host.includes("aistudio");
}

export function resolveRoomBaseUrl(): string {
  try {
    const cur = new URL(window.location.href);
    const cleanedPath = cur.pathname.replace(/\/(?:t|host|manage)(?:\/.*)?$/, "/");
    const basePath = cleanedPath.endsWith("/")
      ? cleanedPath
      : cleanedPath.replace(/[^/]*$/, "");
    return new URL(basePath || "/", cur.origin).href;
  } catch {
    return new URL("./", window.location.href).href;
  }
}
