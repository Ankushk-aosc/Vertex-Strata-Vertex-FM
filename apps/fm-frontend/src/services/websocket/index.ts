/**
 * Real-Time WebSocket / SSE Subscription Service
 */
export type SocketEventHandler = (payload: unknown) => void;

export class WebSocketClient {
  private static instance: WebSocketClient;
  private listeners: Map<string, Set<SocketEventHandler>> = new Map();

  static getInstance(): WebSocketClient {
    if (!WebSocketClient.instance) {
      WebSocketClient.instance = new WebSocketClient();
    }
    return WebSocketClient.instance;
  }

  subscribe(event: string, handler: SocketEventHandler) {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)!.add(handler);
    return () => this.unsubscribe(event, handler);
  }

  unsubscribe(event: string, handler: SocketEventHandler) {
    this.listeners.get(event)?.delete(handler);
  }
}

export const wsClient = WebSocketClient.getInstance();
