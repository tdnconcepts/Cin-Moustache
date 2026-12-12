import { getOrderByShareId, latestJob } from "@/server/orders";
import { serveFile } from "@/server/storage";

/** Vidéo d'un film partagé publiquement. Ne donne accès à rien d'autre (ni photos, ni commande). */
export async function GET(request: Request, ctx: { params: Promise<{ shareId: string }> }) {
  const { shareId } = await ctx.params;
  const order = getOrderByShareId(shareId);
  const job = order ? latestJob(order.id, "video") : undefined;
  if (!job?.result_file || job.status !== "completed") return new Response("Not found", { status: 404 });
  return serveFile(job.result_file, request, { cache: "public, max-age=3600" });
}
