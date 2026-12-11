import { NextResponse } from "next/server";
import { rateLimit, clientIp } from "@/lib/rateLimit";

export async function GET(req: Request) {
  if (!rateLimit(`ghsearch:${clientIp(req)}`, 20, 60 * 1000).success) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  const { searchParams } = new URL(req.url);
  const q = searchParams.get('q');
  
  if (!q) {
    return NextResponse.json({ error: "Missing query" }, { status: 400 });
  }
  
  try {
    const res = await fetch(`https://api.github.com/search/code?q=${encodeURIComponent(q.slice(0, 256))}&per_page=30`, {
      headers: {
        "Authorization": `Bearer ${process.env.GITHUB_TOKEN}`,
        "Accept": "application/vnd.github.v3+json",
        "User-Agent": "GitGrep-App",
      },
    });
    
    if (!res.ok) {
      console.error("GitHub search error:", res.status);
      if (res.status === 429 || res.status === 403) {
        const retryAfter = Number(res.headers.get("retry-after")) || 60;
        return NextResponse.json(
          { error: "Search is busy right now. Please try again shortly." },
          { status: 429, headers: { "Retry-After": String(retryAfter) } }
        );
      }
      return NextResponse.json({ error: "Search service temporarily unavailable" }, { status: 502 });
    }

    const data = await res.json();
    return NextResponse.json(data);
  } catch (error) {
    console.error("GitHub API error:", error);
    return NextResponse.json({ error: "Failed to fetch" }, { status: 500 });
  }
}