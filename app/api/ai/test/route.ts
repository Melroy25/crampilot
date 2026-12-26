import { NextResponse } from "next/server";
import { resolveProvider, testConnection } from "@/lib/ai/provider";

export async function POST(req: Request) {
  const p = resolveProvider(req.headers);
  return NextResponse.json(await testConnection(p));
}
