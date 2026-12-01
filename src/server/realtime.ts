export type KitchenRealtimeEvent =
  | {
      type: "state_updated";
      kitchenId: string;
      updatedAt: string;
      updatedBy: string | null;
      draft: unknown;
      history: unknown;
      schedule: unknown;
    }
  | {
      type: "access_log";
      kitchenId: string;
      log: {
        id: string;
        userId: string;
        userLabel: string;
        eventType: "entrada" | "salida";
        createdAt: string;
      };
    };

interface ListenerEntry {
  isAdmin: boolean;
  send: (event: KitchenRealtimeEvent) => void;
}

const listenersByKitchen = new Map<string, Set<ListenerEntry>>();

export function subscribeKitchenEvents(
  kitchenId: string,
  isAdmin: boolean,
  send: (event: KitchenRealtimeEvent) => void,
): () => void {
  const entry: ListenerEntry = { isAdmin, send };
  let bucket = listenersByKitchen.get(kitchenId);
  if (!bucket) {
    bucket = new Set();
    listenersByKitchen.set(kitchenId, bucket);
  }
  bucket.add(entry);

  return () => {
    const current = listenersByKitchen.get(kitchenId);
    if (!current) return;
    current.delete(entry);
    if (current.size === 0) {
      listenersByKitchen.delete(kitchenId);
    }
  };
}

export function broadcastKitchenState(
  kitchenId: string,
  payload: {
    updatedAt: string;
    updatedBy: string | null;
    draft: unknown;
    nonAdminDraft?: unknown;
    history: unknown;
    schedule: unknown;
  },
): void {
  const bucket = listenersByKitchen.get(kitchenId);
  if (!bucket) return;
  const adminEvent: KitchenRealtimeEvent = {
    type: "state_updated",
    kitchenId,
    updatedAt: payload.updatedAt,
    updatedBy: payload.updatedBy,
    draft: payload.draft,
    history: payload.history,
    schedule: payload.schedule,
  };
  const nonAdminEvent: KitchenRealtimeEvent = {
    type: "state_updated",
    kitchenId,
    updatedAt: payload.updatedAt,
    updatedBy: payload.updatedBy,
    draft: payload.nonAdminDraft ?? payload.draft,
    history: payload.history,
    schedule: payload.schedule,
  };
  for (const listener of bucket) {
    try {
      listener.send(listener.isAdmin ? adminEvent : nonAdminEvent);
    } catch {
      // Ignore closed stream listener
    }
  }
}

export function broadcastAccessLog(
  kitchenId: string,
  log: {
    id: string;
    userId: string;
    userLabel: string;
    eventType: "entrada" | "salida";
    createdAt: string;
  },
): void {
  const bucket = listenersByKitchen.get(kitchenId);
  if (!bucket) return;
  const event: KitchenRealtimeEvent = {
    type: "access_log",
    kitchenId,
    log,
  };
  for (const listener of bucket) {
    if (!listener.isAdmin) continue;
    try {
      listener.send(event);
    } catch {
      // Ignore closed stream listener
    }
  }
}
