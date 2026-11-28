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

export async function POST(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.email) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const body = await req.json();
    const favorites = Array.isArray(body.favorites) ? body.favorites.slice(0, 200) : [];
    const projects = Array.isArray(body.projects) ? body.projects.slice(0, 100) : [];
    await sheet({
      action: "save",
      email: session.user.email,
      favorites: JSON.stringify(favorites),
      projects: JSON.stringify(projects),
    });
    return NextResponse.json({ success: true });
  } catch {
    return NextResponse.json({ success: false }, { status: 500 });
  }
}
