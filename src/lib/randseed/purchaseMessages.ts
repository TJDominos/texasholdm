export function defaultPurchaseResultMessage(status: string, code?: string): string {
  switch (status) {
    case "POSTED":
      return "Payment confirmed. Your item is being delivered.";
    case "PROCESSING":
      return "Your payment is still processing. Please wait and check again.";
    case "FULFILLED":
      return "Payment confirmed and Game Coins added to your wallet.";
    case "DECLINED_NO_DEBIT":
      switch (code) {
        case "INSUFFICIENT_BALANCE":
          return "You don't have enough GCoin to complete this purchase.";
        case "DAILY_PURCHASE_LIMIT_EXCEEDED":
          return "This purchase exceeds your daily purchase limit.";
        case "ITEM_PURCHASE_LIMIT_EXCEEDED":
          return "This purchase exceeds the maximum allowed amount for a single item.";
        case "ACCOUNT_ASSOCIATION_CONFLICT":
          return "This account isn't ready for purchases yet. Please contact support.";
        case "CREATOR_ACCOUNT_NOT_CONFIGURED":
        case "CREATOR_ACCOUNT_UNAVAILABLE":
          return "Purchases are temporarily unavailable for this game.";
        default:
          return "Your purchase couldn't be completed. You were not charged.";
      }
    case "ACCOUNT_ASSOCIATION_CONFLICT":
      return "This account isn't ready for purchases yet. Please contact support.";
    case "TIMED_OUT":
      return "The payment timed out before we could confirm it. Check your order status before trying again.";
    case "PAYMENT_RESULT_UNRESOLVED":
      return "We couldn't confirm the payment result yet. Please check again in a moment.";
    default:
      return "The payment status is still pending. Please check again in a moment.";
  }
}

export function defaultPurchaseErrorMessage(code?: string, httpStatus?: number): string {
  switch (code) {
    case "INSUFFICIENT_BALANCE":
      return "You don't have enough GCoin to complete this purchase.";
    case "DAILY_PURCHASE_LIMIT_EXCEEDED":
      return "This purchase exceeds your daily purchase limit.";
    case "ITEM_PURCHASE_LIMIT_EXCEEDED":
      return "This purchase exceeds the maximum allowed amount for a single item.";
    case "CREATOR_API_NOT_CONFIGURED":
    case "PURCHASE_UNAVAILABLE":
      return "In-game purchases are not enabled in this environment yet.";
    case "CREATOR_API_UNAVAILABLE":
      return "Payment service is temporarily unavailable. Please try again in a moment.";
    case "ACCOUNT_ASSOCIATION_CONFLICT":
      return "This account isn't ready for purchases yet. Please contact support.";
    case "ORDER_CONFLICT":
    case "IDEMPOTENCY_CONFLICT":
      return "This order conflicts with a previous request. Close this window and start a new purchase.";
    case "INVALID_ITEM_ID":
      return "Selected coin pack is no longer available.";
    case "INVALID_REQUEST_ID":
      return "Invalid purchase request. Close this window and try again.";
    case "RATE_LIMITED":
      return "Too many purchase requests. Please wait a moment and try again.";
    default:
      if (httpStatus === 429) {
        return "Too many purchase requests. Please wait a moment and try again.";
      }
      if (typeof httpStatus === "number" && httpStatus >= 500) {
        return "Payment service is temporarily unavailable. Please try again in a moment.";
      }
      return "Your purchase couldn't be completed right now. Please try again.";
  }
}
