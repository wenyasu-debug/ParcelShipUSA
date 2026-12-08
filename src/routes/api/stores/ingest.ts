import { createFileRoute } from "@tanstack/react-router";
import { IngestError, ingestChannelPayload } from "@/lib/server/stores";

export const Route = createFileRoute("/api/stores/ingest")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const header = request.headers.get("authorization") ?? "";
        const token = header.toLowerCase().startsWith("bearer ") ? header.slice(7).trim() : "";
        try {
          const body = await request.json();
          const result = await ingestChannelPayload(token, body);
          return Response.json(result);
        } catch (err) {
          const status = err instanceof IngestError ? err.status : 400;
          const message = err instanceof Error ? err.message : "Could not ingest orders";
          return Response.json({ error: message }, { status });
        }
      },
    },
  },
});
