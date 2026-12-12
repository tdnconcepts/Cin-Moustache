import { serveFile } from "@/server/storage";

/** Médias du catalogue envoyés depuis l'administration (affiches, clips). Publics par nature. */
export async function GET(request: Request, ctx: { params: Promise<{ name: string }> }) {
  const { name } = await ctx.params;
  if (!/^[\w-]+\.(webp|mp4)$/.test(name)) return new Response("Not found", { status: 404 });
  return serveFile(`private/media/${name}`, request, { cache: "public, max-age=86400" });
}
