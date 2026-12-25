import {
  peekRoomSnapshotState,
  type JsonValue,
  type RoomPlayer,
  type RoomSnapshot,
} from "@randseed/game-sdk";
import { readPrivateActionOutcomes } from "./actionReceipts";

export function getRoomSnapshotKey(
  snapshot: RoomSnapshot,
  allocPlayerId: string,
  players?: RoomPlayer[]
): string {
  const rosterSig = Array.isArray(players)
    ? players
        .map(
          (p) =>
            `${p.playerId}:${p.displayName ?? ""}:${p.avatarUrl ?? ""}:${
              p.isGameCreator === true ? "1" : p.isGameCreator === false ? "0" : ""
            }`
        )
        .join(",")
    : "";
  const broadcastLen = Array.isArray(snapshot.broadcasts) ? snapshot.broadcasts.length : 0;
  const stateRec =
    snapshot.state && typeof snapshot.state === "object" && !Array.isArray(snapshot.state)
      ? (snapshot.state as Record<string, unknown>)
      : null;
  const viewRev = typeof stateRec?.viewRev === "number" ? stateRec.viewRev : 0;
  const selfRec =
    stateRec?.self && typeof stateRec.self === "object" && !Array.isArray(stateRec.self)
      ? (stateRec.self as Record<string, unknown>)
      : null;
  const privateState =
    selfRec?.privateState && typeof selfRec.privateState === "object" && !Array.isArray(selfRec.privateState)
      ? (selfRec.privateState as Record<string, unknown>)
      : null;
  const walletStatus = typeof privateState?.walletStatus === "string" ? privateState.walletStatus : "";
  const walletCoins =
    typeof privateState?.walletCoins === "number" ? String(privateState.walletCoins) : "";
  const outcomesLen = readPrivateActionOutcomes(stateRec, allocPlayerId).length;
  const feedbackArr = Array.isArray(privateState?.recentPurchaseFeedback)
    ? (privateState.recentPurchaseFeedback as Array<Record<string, unknown>>)
    : [];
  const latestFb = feedbackArr[0];
  const fbSig = latestFb
    ? `${feedbackArr.length}:${String(latestFb.requestId ?? "")}:${String(latestFb.status ?? "")}`
    : "0";
  return `${snapshot.scope.gameId}:${snapshot.matchId}:${snapshot.matchSeq}:${snapshot.tick}:${viewRev}:${walletStatus}:${walletCoins}:${outcomesLen}:${fbSig}:${allocPlayerId}:${rosterSig}:${broadcastLen}`;
}

export function extractRoomSnapshotState(snapshot: RoomSnapshot): Record<string, unknown> | null {
  const validated = peekRoomSnapshotState<Record<string, JsonValue>>(
    snapshot,
    (val: JsonValue): val is Record<string, JsonValue> =>
      Boolean(val && typeof val === "object" && !Array.isArray(val))
  );
  return validated as Record<string, unknown>;
}
