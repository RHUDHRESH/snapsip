import { beforeAll, describe, expect, it } from "vitest";

// Force isolated in-memory SQLite DB before importing route handlers
process.env.SNAPSIP_DB_PATH = ":memory:";

import { POST as customerAuthPost } from "@/app/api/auth/customer/route";
import { POST as managerAuthPost } from "@/app/api/auth/manager/route";
import { GET as dealsGet } from "@/app/api/deals/route";
import { GET as radarDemandGet } from "@/app/api/radar/demand/route";
import { POST as flashCombosPost } from "@/app/api/radar/flash-combos/route";
import { POST as publishComboPost } from "@/app/api/radar/flash-combos/[id]/publish/route";
import { POST as scanPost } from "@/app/api/scan/route";
import { POST as claimTicketPost } from "@/app/api/tickets/claim/route";
import {
  POST as tasteCardPost,
  PUT as tasteCardPut,
} from "@/app/api/taste-card/route";

function extractCookieValue(setCookieHeader: string | null, name: string): string {
  if (!setCookieHeader) return "";
  const match = new RegExp(`${name}=([^;]+)`).exec(setCookieHeader);
  return match?.[1] ?? "";
}

describe("SnapSip End-to-End API Route Contracts & RBAC", () => {
  let customerCookie = "";
  let managerCookie = "";

  beforeAll(async () => {
    const custRes = await customerAuthPost(
      new Request("http://localhost/api/auth/customer", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cafeId: "roast-lab-flagship", nickname: "Alex" }),
      })
    );
    expect(custRes.status).toBe(200);
    customerCookie = `snapsip_session=${extractCookieValue(
      custRes.headers.get("set-cookie"),
      "snapsip_session"
    )}`;

    const mgrRes = await managerAuthPost(
      new Request("http://localhost/api/auth/manager", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: "manager@roastlab.cafe",
          password: "barista-radar-2026",
          cafeId: "roast-lab-flagship",
        }),
      })
    );
    expect(mgrRes.status).toBe(200);
    managerCookie = `snapsip_session=${extractCookieValue(
      mgrRes.headers.get("set-cookie"),
      "snapsip_session"
    )}`;
  });

  it("blocks unauthenticated and customer requests to manager Waste Radar with 401/403", async () => {
    const anonRes = await radarDemandGet(
      new Request("http://localhost/api/radar/demand")
    );
    expect(anonRes.status).toBe(401);

    const custRes = await radarDemandGet(
      new Request("http://localhost/api/radar/demand", {
        headers: { Cookie: customerCookie },
      })
    );
    expect(custRes.status).toBe(403);

    const mgrRes = await radarDemandGet(
      new Request("http://localhost/api/radar/demand", {
        headers: { Cookie: managerCookie },
      })
    );
    expect(mgrRes.status).toBe(200);
  });

  it("rejects spoofed image uploads on /api/scan with 400 and accepts valid PNG menu scans", async () => {
    const spoofed = Buffer.from("<html>not-an-image</html>").toString("base64");
    const badRes = await scanPost(
      new Request("http://localhost/api/scan", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: customerCookie,
        },
        body: JSON.stringify({
          cafeId: "roast-lab-flagship",
          imageBase64: `data:image/png;base64,${spoofed}`,
          profile: {
            kick: 70,
            sweet: 50,
            vibe: 60,
            milkPref: "oat",
            tempPref: "auto",
            dietaryFlags: [],
          },
        }),
      })
    );
    expect(badRes.status).toBe(400);

    const validPng = Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
    ]).toString("base64");

    const okRes = await scanPost(
      new Request("http://localhost/api/scan", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: customerCookie,
        },
        body: JSON.stringify({
          cafeId: "roast-lab-flagship",
          imageBase64: `data:image/png;base64,${validPng}`,
          profile: {
            kick: 82,
            sweet: 45,
            vibe: 75,
            milkPref: "oat",
            tempPref: "hot",
            dietaryFlags: ["dairy-free"],
          },
        }),
      })
    );
    expect(okRes.status).toBe(200);
    const data = await okRes.json();
    expect(data.baristaTicket.ticketCode).toMatch(/^SS-[A-F0-9]{4}$/);
    expect(data.matchedDrink.matchScore).toBeGreaterThanOrEqual(74);
    expect(data.aiReasoningSteps.length).toBeGreaterThanOrEqual(2);
    expect(data.smartPairing).toBeTruthy();

    // Closed-loop JTBD: claiming ticket rescues pastry atomically and updates radar
    const claimRes = await claimTicketPost(
      new Request("http://localhost/api/tickets/claim", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: customerCookie,
        },
        body: JSON.stringify({
          cafeId: "roast-lab-flagship",
          scanId: data.scanId,
          ticketCode: data.baristaTicket.ticketCode,
          drinkName: data.baristaTicket.baseDrink,
          pastryId: data.smartPairing.pastryId,
        }),
      })
    );
    expect(claimRes.status).toBe(200);
    const claimData = await claimRes.json();
    expect(claimData.pastryRescued).toBe(true);
    expect(claimData.wasteRescuedCents).toBeGreaterThan(0);
  });

  it("generates Flash Combos as manager and 1-click publishes them to /api/deals", async () => {
    const genRes = await flashCombosPost(
      new Request("http://localhost/api/radar/flash-combos", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Cookie: managerCookie,
        },
        body: JSON.stringify({
          cafeId: "roast-lab-flagship",
          maxDiscountPercent: 25,
          closingWindowMinutes: 120,
        }),
      })
    );
    expect(genRes.status).toBe(200);
    const genData = await genRes.json();
    expect(genData.combos.length).toBeGreaterThan(0);

    const targetId = genData.combos[0].id as string;
    const pubRes = await publishComboPost(
      new Request(`http://localhost/api/radar/flash-combos/${targetId}/publish`, {
        method: "POST",
        headers: { Cookie: managerCookie },
      }),
      { params: Promise.resolve({ id: targetId }) }
    );
    expect(pubRes.status).toBe(200);

    const dealsRes = await dealsGet(
      new Request("http://localhost/api/deals?cafeId=roast-lab-flagship")
    );
    const dealsData = await dealsRes.json();
    expect(
      dealsData.combos.some((c: { id: string }) => c.id === targetId)
    ).toBe(true);
  });

  it("signs and verifies portable Taste Cards and rejects tampered tokens", async () => {
    const signRes = await tasteCardPost(
      new Request("http://localhost/api/taste-card", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          kick: 60,
          sweet: 35,
          vibe: 20,
          milkPref: "none",
          tempPref: "iced",
          dietaryFlags: ["low-sugar"],
          cardLabel: "Bright Espresso",
        }),
      })
    );
    expect(signRes.status).toBe(200);
    const { token } = await signRes.json();

    const importOk = await tasteCardPut(
      new Request("http://localhost/api/taste-card", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token }),
      })
    );
    expect(importOk.status).toBe(200);

    const importBad = await tasteCardPut(
      new Request("http://localhost/api/taste-card", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token: `${token.slice(0, -5)}XXXXX` }),
      })
    );
    expect(importBad.status).toBe(400);
  });
});
