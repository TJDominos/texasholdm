import {
  AgentGameBridge,
  getRandseedGameId,
  getRandseedHostOrigin,
  type AgentCapabilities,
  type AgentGameAdapter,
  type JsonValue,
} from "@randseed/game-sdk";
import { buildRoyalBlackjackAgentObservation } from "./agent/observation";
import { applyRoyalBlackjackAgentAction } from "./agent/actions";

export { buildRoyalBlackjackAgentObservation };

export const ROYAL_BLACKJACK_AGENT_ACTION_SCHEMA = "royal-blackjack.action.v1";

export const ROYAL_BLACKJACK_AGENT_CAPABILITIES: AgentCapabilities = {
  protocolVersion: 1,
  actionSchema: ROYAL_BLACKJACK_AGENT_ACTION_SCHEMA,
  maxDecisionHz: 2,
  supportsCopilot: true,
  supportsAutoplay: true,
  supportsFollow: true,
};

let agentBridgeInstance: AgentGameBridge | null = null;
let agentBridgeStarted = false;
let isApplyingFromAgentBridge = false;

function runAgentStoreCall(fn: () => Promise<unknown>): void {
  isApplyingFromAgentBridge = true;
  try {
    void fn().catch(() => {});
  } finally {
    isApplyingFromAgentBridge = false;
  }
}

function resolveTrustedShellOrigin(): string | undefined {
  const metaEnv = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env;
  const configured =
    typeof metaEnv?.VITE_RANDSEED_PLAYER_SHELL_ORIGIN === "string"
      ? metaEnv.VITE_RANDSEED_PLAYER_SHELL_ORIGIN.trim()
      : "";
  if (configured) return configured;
  try {
    return getRandseedHostOrigin() || undefined;
  } catch {
    return undefined;
  }
}

export function initRandseedAgentBridge(): AgentGameBridge | null {
  if (typeof window === "undefined") return null;
  if (agentBridgeInstance && agentBridgeStarted) return agentBridgeInstance;

  let gameId: string | undefined;
  try {
    gameId = getRandseedGameId();
  } catch {
    gameId = undefined;
  }
  const shellOrigin = resolveTrustedShellOrigin();
  if (!gameId || !shellOrigin) {
    return null;
  }

  try {
    const adapter: AgentGameAdapter = {
      capabilities: ROYAL_BLACKJACK_AGENT_CAPABILITIES,
      observe: () => buildRoyalBlackjackAgentObservation(),
      applyAction: (action) => applyRoyalBlackjackAgentAction(action, runAgentStoreCall),
      onError: (err) => {
        console.warn("[RandSeed AgentGameBridge]", err);
      },
    };
    const bridge = new AgentGameBridge(gameId, shellOrigin, adapter);
    bridge.start();
    agentBridgeInstance = bridge;
    agentBridgeStarted = true;
    return bridge;
  } catch (err) {
    console.warn("[RandSeed AgentGameBridge] Initialization skipped:", err);
    agentBridgeInstance = null;
    agentBridgeStarted = false;
    return null;
  }
}

export function stopRandseedAgentBridge(): void {
  if (agentBridgeInstance) {
    try {
      agentBridgeInstance.stop();
    } catch {
      // Ignore cleanup errors
    }
  }
  agentBridgeInstance = null;
  agentBridgeStarted = false;
}

export function invalidateRandseedAgentObservation(): void {
  try {
    agentBridgeInstance?.invalidateObservation();
  } catch {
    // Ignore
  }
}

export function revokeRandseedAgentControl(): void {
  try {
    agentBridgeInstance?.revokeControl();
  } catch {
    // Ignore
  }
}

export function recordHumanBlackjackAction(action: Record<string, JsonValue>): void {
  if (!agentBridgeInstance || isApplyingFromAgentBridge) return;
  try {
    isApplyingFromAgentBridge = true;
    agentBridgeInstance.invalidateObservation();
    const bridgeAny = agentBridgeInstance as unknown as {
      sessionId?: string | null;
      mode?: string;
    };
    if (bridgeAny.sessionId && bridgeAny.mode !== "follow") {
      agentBridgeInstance.revokeControl();
    } else if (bridgeAny.sessionId && bridgeAny.mode === "follow") {
      const prevAdapterApply = (agentBridgeInstance as unknown as { adapter?: AgentGameAdapter })
        .adapter;
      if (prevAdapterApply) {
        const originalApply = prevAdapterApply.applyAction;
        prevAdapterApply.applyAction = () => ({ accepted: true });
        try {
          agentBridgeInstance.performHumanAction(action);
        } finally {
          prevAdapterApply.applyAction = originalApply;
        }
      }
    }
  } catch {
    // Human play must never be blocked by recording errors
  } finally {
    isApplyingFromAgentBridge = false;
  }
}
