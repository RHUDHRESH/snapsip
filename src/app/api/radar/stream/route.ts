import { requireRole } from "@/lib/auth";
import { DEFAULT_CAFE_ID, getRepository } from "@/lib/db";
import { radarEventBus, type RadarEvent } from "@/lib/events";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requireRole(request, ["manager"]);
  if (!auth.ok) return auth.response;

  const { searchParams } = new URL(request.url);
  const cafeId = searchParams.get("cafeId") || auth.session.cafeId || DEFAULT_CAFE_ID;
  const encoder = new TextEncoder();

  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      const sendEvent = (eventName: string, data: unknown) => {
        try {
          controller.enqueue(
            encoder.encode(`event: ${eventName}\ndata: ${JSON.stringify(data)}\n\n`)
          );
        } catch {
          // Stream closed by client
        }
      };

      const pushFullState = (trigger?: RadarEvent) => {
        const repo = getRepository();
        sendEvent("radar-update", {
          trigger: trigger ?? null,
          snapshot: repo.getFlavorDemandSnapshot(cafeId, 180),
          inventory: repo.listInventory(cafeId),
          combos: repo.listFlashCombos(cafeId),
        });
      };

      // Initial snapshot on connect
      pushFullState();

      const unsubscribe = radarEventBus.subscribe(cafeId, (event) => {
        pushFullState(event);
      });

      const heartbeat = setInterval(() => {
        try {
          controller.enqueue(encoder.encode(": keep-alive\n\n"));
        } catch {
          clearInterval(heartbeat);
        }
      }, 25_000);

      request.signal.addEventListener("abort", () => {
        clearInterval(heartbeat);
        unsubscribe();
        try {
          controller.close();
        } catch {
          // Already closed
        }
      });
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Accel-Buffering": "no",
    },
  });
}
