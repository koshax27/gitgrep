import { NextResponse } from "next/server";
import { githubHeaders } from "@/lib/github";
import { rateLimit, clientIp } from "@/lib/rateLimit";

// Only plain "owner/repo" strings are allowed. Anything else (dot segments,
// query strings, extra slashes) is dropped so a caller cannot steer the
// server-side GitHub request at another API path.
const REPO_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,99}\/[A-Za-z0-9._-]{1,100}$/;
const MAX_PROJECTS = 12;

export async function POST(req: Request) {
  const ip = clientIp(req);
  if (!rateLimit(`stats:${ip}`, 30, 60 * 1000).success) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  try {
    const body = await req.json().catch(() => null);
    const raw = Array.isArray(body?.projects) ? body.projects : [];

    const valid = raw.filter(
      (p: unknown): p is string =>
        typeof p === "string" && !p.includes("..") && REPO_RE.test(p)
    );
    const projects: string[] = Array.from(new Set<string>(valid)).slice(0, MAX_PROJECTS);

    if (projects.length === 0) {
      return NextResponse.json({ stats: {} });
    }

    const stats: Record<string, { stars: number; forks: number; issues: number; lastUpdate: string }> = {};

    for (const project of projects) {
      const [owner, name] = project.split("/");
      try {
        const res = await fetch(
          `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`,
          {
            headers: githubHeaders(),
            next: { revalidate: 3600 },
            signal: AbortSignal.timeout(8000),
          }
        );

        if (res.ok) {
          const data = await res.json();
          const updated = data.updated_at ? new Date(data.updated_at) : null;
          stats[project] = {
            stars: data.stargazers_count || 0,
            forks: data.forks_count || 0,
            issues: data.open_issues_count || 0,
            lastUpdate: updated && !isNaN(updated.getTime()) ? updated.toLocaleDateString() : "Unknown",
          };
        } else {
          stats[project] = { stars: 0, forks: 0, issues: 0, lastUpdate: "Unknown" };
        }
      } catch (error) {
        console.error("Failed to fetch repo stats:", error);
        stats[project] = { stars: 0, forks: 0, issues: 0, lastUpdate: "Error" };
      }
    }

    return NextResponse.json({ stats });
  } catch (error) {
    console.error("API Error:", error);
    return NextResponse.json({ error: "Failed to fetch stats" }, { status: 500 });
  }
}
