import { HostError, type Request, type Transport } from "./transport.js";

type HostEventListener = (event: unknown) => void;
// Re-evaluating the SDK in the same page must reuse the installed receiver.
const subscribeKey = Symbol.for("@ccbar/host-api/macos/subscribe");
type WindowReceiver = HostEventListener & {
  [subscribeKey]?: (listener: HostEventListener) => () => void;
};

type BridgeWindow = Window & {
  webkit?: {
    messageHandlers?: {
      ccbarHost?: { postMessage(message: Request): Promise<unknown> };
    };
  };
  __ccbarHostReceiveEvent?: WindowReceiver;
};

function subscribeToWindow(
  target: BridgeWindow,
  listener: HostEventListener,
): () => void {
  const previous = target.__ccbarHostReceiveEvent;
  if (previous?.[subscribeKey]) return previous[subscribeKey](listener);

  const connections = new Set<HostEventListener>();
  function receive(event: unknown) {
    for (const notify of [...connections]) notify(event);
    previous?.call(target, event);
  }
  function subscribe(notify: HostEventListener) {
    connections.add(notify);
    return () => {
      connections.delete(notify);
      if (connections.size > 0 || target.__ccbarHostReceiveEvent !== receive)
        return;
      if (previous) target.__ccbarHostReceiveEvent = previous;
      else delete target.__ccbarHostReceiveEvent;
    };
  }
  target.__ccbarHostReceiveEvent = Object.assign(receive, {
    [subscribeKey]: subscribe,
  });
  return subscribe(listener);
}

export function createMacOSTransport(): Transport {
  if (typeof window === "undefined")
    throw new HostError("unavailable", "macOS host is unavailable");
  const target = window as BridgeWindow;
  const listeners = new Set<HostEventListener>();
  let disposed = false;
  const unsubscribe = subscribeToWindow(target, (event) => {
    for (const listener of [...listeners]) listener(event);
  });
  return {
    async send(request) {
      if (disposed) throw new HostError("disposed", "Transport is disposed");
      const handler = target.webkit?.messageHandlers?.ccbarHost;
      if (!handler)
        throw new HostError("unavailable", "macOS host is unavailable");
      return handler.postMessage(request);
    },
    subscribe(listener) {
      if (disposed) throw new HostError("disposed", "Transport is disposed");
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      listeners.clear();
      unsubscribe();
    },
  };
}
