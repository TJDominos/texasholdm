const WS_COMPAT_FLAG = "__royalHoldemWsCompatWrapped";

type CompatWebSocketCtor = typeof WebSocket & {
  [WS_COMPAT_FLAG]?: boolean;
};

/**
 * Ensures preview-environment iframe WebSocket proxies work cleanly with
 * @randseed/game-sdk (which constructs `new WebSocket(new URL(...))`).
 *
 * 1. Defines a non-enumerable `URL.prototype.startsWith` shim so locked/read-only
 *    iframe WebSocket getters that call `url.startsWith(...)` internally never throw
 *    `TypeError: url.startsWith is not a function`.
 * 2. When `window.WebSocket` is still configurable/writable, wraps it to stringify
 *    `URL` inputs and strip stray `undefined` protocol arguments.
 */
export function ensureWebSocketUrlCompat(): void {
  try {
    if (typeof URL !== "undefined" && URL.prototype) {
      const proto = URL.prototype as URL & {
        startsWith?: (searchString: string, position?: number) => boolean;
      };
      if (typeof proto.startsWith !== "function") {
        Object.defineProperty(proto, "startsWith", {
          value: function startsWith(this: URL, searchString: string, position?: number): boolean {
            return String(this?.href ?? this).startsWith(String(searchString), position);
          },
          writable: true,
          configurable: true,
          enumerable: false,
        });
      }
    }
  } catch {
    // Ignore locked prototype environments
  }

  try {
    if (typeof window === "undefined") return;
    const desc = Object.getOwnPropertyDescriptor(window, "WebSocket");
    if (desc && !desc.configurable && (!desc.writable || typeof desc.get === "function")) {
      // Locked read-only getter (e.g. iframe preview proxy); URL.prototype.startsWith handles it.
      return;
    }

    const NativeWS = window.WebSocket as CompatWebSocketCtor | undefined;
    if (typeof NativeWS !== "function" || NativeWS[WS_COMPAT_FLAG]) return;

    const WrappedWebSocket = function WebSocketProxy(
      this: unknown,
      url: string | URL,
      protocols?: string | string[]
    ) {
      const normalizedUrl =
        typeof url === "string"
          ? url
          : url && typeof (url as URL).href === "string"
          ? (url as URL).href
          : String(url);

      if (arguments.length >= 2 && protocols !== undefined) {
        return new NativeWS(normalizedUrl, protocols);
      }
      return new NativeWS(normalizedUrl);
    } as unknown as CompatWebSocketCtor;

    WrappedWebSocket.prototype = NativeWS.prototype;
    Object.setPrototypeOf(WrappedWebSocket, NativeWS);
    Object.defineProperty(WrappedWebSocket, WS_COMPAT_FLAG, {
      value: true,
      enumerable: false,
      configurable: false,
    });

    for (const prop of ["CONNECTING", "OPEN", "CLOSING", "CLOSED"] as const) {
      try {
        Object.defineProperty(WrappedWebSocket, prop, {
          value: NativeWS[prop],
          enumerable: true,
          configurable: false,
        });
      } catch {
        // Ignore if inherited via setPrototypeOf
      }
    }

    if (desc && !desc.configurable) {
      window.WebSocket = WrappedWebSocket;
    } else {
      Object.defineProperty(window, "WebSocket", {
        value: WrappedWebSocket,
        writable: true,
        configurable: true,
        enumerable: false,
      });
    }
  } catch {
    // Fallback to URL.prototype.startsWith shim when window.WebSocket cannot be redefined
  }
}
