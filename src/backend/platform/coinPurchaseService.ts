import {
  PlatformPurchaseError,
  type InGamePurchaseRequest,
  type InGamePurchaseResponse,
  type PlatformSendResponse,
} from "@randseed/server-sdk";
import {
  defaultPurchaseErrorMessage,
  defaultPurchaseResultMessage,
} from "../../lib/randseed/purchaseMessages";
import { normalizeActionResultCode } from "../room/actionGuard";
import {
  deterministicTimestampMs,
  type InputApplyOutcome,
  type PendingPurchaseRecord,
  type PurchaseFeedbackEntry,
  type RoyalBlackjackRoomState,
} from "../room/types";
import { getCoinPackByItemId, isValidPurchaseRequestId } from "./coinPackCatalog";
import { recordPurchaseFeedback } from "./coinPurchaseFulfillment";

export interface PurchasePlatformClient {
  purchase(input: InGamePurchaseRequest): Promise<InGamePurchaseResponse>;
  send?(playerId: string, message: unknown): Promise<PlatformSendResponse>;
}

export async function bestEffortSendPurchaseFeedback(
  platform: PurchasePlatformClient | undefined,
  playerId: string,
  feedback: PurchaseFeedbackEntry
): Promise<void> {
  if (!platform?.send) return;
  try {
    await platform.send(playerId, {
      type: "purchase.feedback",
      ...feedback,
    });
  } catch {
    // Private snapshot delivery is authoritative; direct send is best-effort.
  }
}

export async function executeAuthoritativeCoinPurchase(params: {
  state: RoyalBlackjackRoomState;
  playerId: string;
  itemId: unknown;
  requestId: unknown;
  platform: PurchasePlatformClient;
}): Promise<InputApplyOutcome> {
  const { state, playerId, itemId, requestId, platform } = params;

  if (!isValidPurchaseRequestId(requestId)) {
    return { status: "rejected", code: "INVALID_REQUEST_ID" };
  }
  const cleanRequestId = requestId.trim();

  const pack = getCoinPackByItemId(itemId);
  if (!pack) {
    return { status: "rejected", code: "INVALID_ITEM_ID" };
  }

  if (state.fulfilledPurchaseRequestIds?.[cleanRequestId]) {
    const existing = state.recentPurchaseFeedback?.[playerId]?.find(
      (f) => f.requestId === cleanRequestId && f.status === "FULFILLED"
    );
    const feedback =
      existing ??
      recordPurchaseFeedback(state, playerId, {
        requestId: cleanRequestId,
        itemId: pack.itemId,
        packName: pack.name,
        status: "FULFILLED",
        coinsAdded: pack.coins,
        userMessage: `Added ${pack.coins.toLocaleString()} Game Coins to your wallet.`,
        retryable: false,
        timestamp: deterministicTimestampMs(state),
      });
    await bestEffortSendPurchaseFeedback(platform, playerId, feedback);
    return { status: "applied" };
  }

  const savePending = (status: PendingPurchaseRecord["status"], transactionId?: string) => {
    const map = (state.pendingPurchases ??= {});
    map[cleanRequestId] = {
      requestId: cleanRequestId,
      playerId,
      itemId: pack.itemId,
      coins: pack.coins,
      amountAtomic: pack.amountAtomic,
      status,
      ...(transactionId ? { transactionId } : {}),
      createdAtMs: deterministicTimestampMs(state),
    };
  };

  try {
    const receipt = await platform.purchase({
      requestId: cleanRequestId,
      playerId,
      itemId: pack.itemId,
      name: pack.name,
      currency: "gcoin",
      amountAtomic: pack.amountAtomic,
    });

    const status = String(receipt.status || "").toUpperCase();
    const userMessage =
      receipt.userMessage || defaultPurchaseResultMessage(status, receipt.code);

    if (status === "POSTED") {
      // NEVER credit Coins on POSTED — wait for authoritative fulfillment command.
      savePending("POSTED", receipt.transactionId);
      const feedback = recordPurchaseFeedback(state, playerId, {
        requestId: cleanRequestId,
        itemId: pack.itemId,
        packName: pack.name,
        status: "POSTED",
        ...(receipt.transactionId ? { transactionId: receipt.transactionId } : {}),
        userMessage,
        retryable: false,
        timestamp: deterministicTimestampMs(state),
      });
      await bestEffortSendPurchaseFeedback(platform, playerId, feedback);
      return { status: "applied" };
    }

    if (status === "PROCESSING") {
      // NEVER credit Coins on PROCESSING — keep requestId retryable.
      savePending("PROCESSING", receipt.transactionId);
      const feedback = recordPurchaseFeedback(state, playerId, {
        requestId: cleanRequestId,
        itemId: pack.itemId,
        packName: pack.name,
        status: "PROCESSING",
        ...(receipt.transactionId ? { transactionId: receipt.transactionId } : {}),
        userMessage,
        retryable: true,
        timestamp: deterministicTimestampMs(state),
      });
      await bestEffortSendPurchaseFeedback(platform, playerId, feedback);
      return { status: "applied" };
    }

    if (status === "DECLINED_NO_DEBIT" || status === "ACCOUNT_ASSOCIATION_CONFLICT") {
      if (state.pendingPurchases) delete state.pendingPurchases[cleanRequestId];
      const code = normalizeActionResultCode(receipt.code || status) || "DECLINED_NO_DEBIT";
      const feedback = recordPurchaseFeedback(state, playerId, {
        requestId: cleanRequestId,
        itemId: pack.itemId,
        packName: pack.name,
        status:
          status === "ACCOUNT_ASSOCIATION_CONFLICT"
            ? "ACCOUNT_ASSOCIATION_CONFLICT"
            : "DECLINED_NO_DEBIT",
        code,
        userMessage,
        retryable: false,
        timestamp: deterministicTimestampMs(state),
      });
      await bestEffortSendPurchaseFeedback(platform, playerId, feedback);
      return { status: "rejected", code };
    }

    // TIMED_OUT / PAYMENT_RESULT_UNRESOLVED / unknown uncertain status -> retryable with same requestId.
    savePending("PROCESSING", receipt.transactionId);
    const code = normalizeActionResultCode(receipt.code || status) || "PAYMENT_RESULT_UNRESOLVED";
    const feedbackStatus =
      status === "TIMED_OUT" ? "TIMED_OUT" : "PAYMENT_RESULT_UNRESOLVED";
    const feedback = recordPurchaseFeedback(state, playerId, {
      requestId: cleanRequestId,
      itemId: pack.itemId,
      packName: pack.name,
      status: feedbackStatus,
      code,
      ...(receipt.transactionId ? { transactionId: receipt.transactionId } : {}),
      userMessage,
      retryable: true,
      timestamp: deterministicTimestampMs(state),
    });
    await bestEffortSendPurchaseFeedback(platform, playerId, feedback);
    return { status: "rejected", code };
  } catch (err) {
    let code = "CREATOR_API_UNAVAILABLE";
    let retryable = true;
    let userMessage = defaultPurchaseErrorMessage("CREATOR_API_UNAVAILABLE");

    if (err instanceof PlatformPurchaseError) {
      code =
        normalizeActionResultCode(
          err.code || (err.httpStatus === 429 ? "RATE_LIMITED" : "PAYMENT_FAILED")
        ) || "PAYMENT_FAILED";
      retryable = err.retryable;
      userMessage = err.userMessage || defaultPurchaseErrorMessage(err.code, err.httpStatus);
    }

    if (retryable) {
      savePending("PROCESSING");
    } else if (state.pendingPurchases) {
      delete state.pendingPurchases[cleanRequestId];
    }

    const feedback = recordPurchaseFeedback(state, playerId, {
      requestId: cleanRequestId,
      itemId: pack.itemId,
      packName: pack.name,
      status: retryable ? "ERROR" : "DECLINED_NO_DEBIT",
      code,
      userMessage,
      retryable,
      timestamp: deterministicTimestampMs(state),
    });
    await bestEffortSendPurchaseFeedback(platform, playerId, feedback);
    return { status: "rejected", code };
  }
}
