// app/api/github/repo/[owner]/[name]/route.ts
import { NextResponse } from 'next/server';
import { githubHeaders } from '@/lib/github';
import { rateLimit, clientIp } from '@/lib/rateLimit';

// GitHub owner/repo names only. Rejects dot segments and encoded slashes, so a
// crafted URL cannot make the server call a different GitHub API path with our token.
const NAME_RE = /^[A-Za-z0-9._-]+$/;

export async function GET(
  request: Request,
  { params }: { params: Promise<{ owner: string; name: string }> }
) {
  if (!rateLimit(`repo:${clientIp(request)}`, 60, 60 * 1000).success) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }

  try {
    const { owner, name } = await params;

    if (
      !owner || !name ||
      !NAME_RE.test(owner) || !NAME_RE.test(name) ||
      owner.includes('..') || name.includes('..')
    ) {
      return NextResponse.json({ error: 'Invalid repository' }, { status: 400 });
    }

    const response = await fetch(
      `https://api.github.com/repos/${encodeURIComponent(owner)}/${encodeURIComponent(name)}`,
      {
        headers: githubHeaders(),
        next: { revalidate: 3600 },
        signal: AbortSignal.timeout(8000),
      }
    );

    if (!response.ok) {
      if (response.status === 404) {
        return NextResponse.json({ error: 'Repository not found' }, { status: 404 });
      }
      console.error('GitHub API error:', response.status);
      return NextResponse.json({ error: 'GitHub service temporarily unavailable' }, { status: 502 });
    }

    const data = await response.json();

    return NextResponse.json({
      stars: data.stargazers_count,
      forks: data.forks_count,
      issues: data.open_issues_count,
      updatedAt: data.updated_at,
      fullName: data.full_name,
    });

  } catch (error) {
    console.error('GitHub API error:', error);
    return NextResponse.json({ error: 'Failed to fetch repo data' }, { status: 500 });
  }
}
