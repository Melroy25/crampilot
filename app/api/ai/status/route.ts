import { NextResponse } from "next/server";
import { isLive, resolveProvider } from "@/lib/ai/provider";

export const dynamic = "force-dynamic";

/** Which provider the server uses when the user hasn't picked one in Settings. Never returns keys. */
export async function GET() {
  const p = resolveProvider(new Headers());
  return NextResponse.json({ provider: p.provider, fastModel: p.fastModel, smartModel: p.smartModel, live: isLive(p) });
}
