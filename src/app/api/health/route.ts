import { NextResponse } from "next/server";
import { getAiProviderStatus } from "@/lib/gemini";

export const runtime = "nodejs";

export async function GET() {
  const aiProvider = getAiProviderStatus();
  return NextResponse.json(
    {
      status: "ok",
      service: "snapsip-api",
      aiProvider,
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    },
    { status: 200 }
  );
}
