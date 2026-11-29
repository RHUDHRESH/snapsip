export type RadarEventType =
  | "scan.recorded"
  | "ticket.claimed"
  | "inventory.updated"
  | "combo.published"
  | "combo.generated";

export interface RadarEvent {
  type: RadarEventType;
  cafeId: string;
  timestamp: string;
  payload: Record<string, unknown>;
}

type RadarListener = (event: RadarEvent) => void;

/**
 * O(1) register/unregister in-process pub/sub bus for real-time SSE fanout.
 */
class RadarEventBus {
  private readonly subscribers = new Map<string, Set<RadarListener>>();

  subscribe(cafeId: string, listener: RadarListener): () => void {
    let set = this.subscribers.get(cafeId);
    if (!set) {
      set = new Set();
      this.subscribers.set(cafeId, set);
    }
    set.add(listener);

    return () => {
      const current = this.subscribers.get(cafeId);
      if (!current) return;
      current.delete(listener);
      if (current.size === 0) {
        this.subscribers.delete(cafeId);
      }
    };
  }

  publish(event: RadarEvent): void {
    const set = this.subscribers.get(event.cafeId);
    if (!set || set.size === 0) return;
    for (const listener of set) {
      try {
        listener(event);
      } catch {
        // Isolate subscriber failures so one dropped SSE stream never blocks others
      }
    }
  }
}

const globalForEvents = globalThis as unknown as {
  __snapsipRadarBus?: RadarEventBus;
};

export const radarEventBus =
  globalForEvents.__snapsipRadarBus ?? new RadarEventBus();

if (process.env.NODE_ENV !== "production") {
  globalForEvents.__snapsipRadarBus = radarEventBus;
}
