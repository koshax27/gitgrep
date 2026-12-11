import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

async function sheet(payload: Record<string, unknown>) {
  const url = process.env.GOOGLE_SHEET_URL;
  const key = process.env.SHEET_SECRET;
  if (!url || !key) throw new Error("storage not configured");
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "text/plain" },
    body: JSON.stringify({ ...payload, key }),
    redirect: "follow",
  });
  return res.json();
}

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const data = await sheet({ action: "get", email: session.user.email });
    return NextResponse.json({
      favorites: JSON.parse(data.favorites || "[]"),
      projects: JSON.parse(data.projects || "[]"),
    });
  } catch {
    return NextResponse.json({ favorites: [], projects: [] });
  }
}

const MAX_ITEM_BYTES = 600;
const MAX_TOTAL_BYTES = 32 * 1024;

/** Keep the stored record bounded: plain JSON values only, each item small. */
function cleanItems(value: unknown, max: number): unknown[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item) => item && typeof item === "object")
    .map((item) => {
      try {
        const json = JSON.stringify(item);
        return json.length <= MAX_ITEM_BYTES ? JSON.parse(json) : null;
      } catch {
        return null;
      }
    })
    .filter((item): item is Record<string, unknown> => item !== null)
    .slice(0, max);
}

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const body = await req.json().catch(() => ({}));
    const favorites = cleanItems(body?.favorites, 200);
    const projects = cleanItems(body?.projects, 100);
    const payloadFavorites = JSON.stringify(favorites);
    const payloadProjects = JSON.stringify(projects);
    if (payloadFavorites.length + payloadProjects.length > MAX_TOTAL_BYTES) {
      return NextResponse.json({ success: false, error: "Too much data" }, { status: 413 });
    }
    await sheet({
      action: "save",
      email: session.user.email,
      favorites: payloadFavorites,
      projects: payloadProjects,
    });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ success: false }, { status: 500 });
  }
}
