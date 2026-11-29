import { NextResponse } from "next/server";
import { clearSessionCookie, getSessionFromRequest } from "@/lib/auth";
import { getAiProviderStatus } from "@/lib/gemini";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const session = await getSessionFromRequest(request);
  const aiProvider = getAiProviderStatus();
  return NextResponse.json({
    authenticated: session !== null,
    session,
    geminiLive: aiProvider.live,
    aiProvider,
  });
}

export async function DELETE() {
  const response = NextResponse.json({ ok: true });
  clearSessionCookie(response);
  return response;
}
