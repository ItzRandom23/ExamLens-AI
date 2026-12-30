import { config } from "@/server/config";
import { connect } from "@/server/db";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    if (!config().AUTH_SECRET) throw new Error();
    const database = await connect();
    await database.connection.db?.command({ ping: 1 });
    return Response.json({ status: "ready" });
  } catch { return Response.json({ status: "unavailable" }, { status: 503 }); }
}
