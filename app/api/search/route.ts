import { NextResponse } from 'next/server';
import { rateLimit, clientIp } from '@/lib/rateLimit';

// GitHub's code search allows only a handful of calls per minute on one token,
// so identical queries are served from memory for a few minutes instead of
// spending the budget again.
const CACHE_MS = 10 * 60 * 1000;
const CACHE_MAX = 200;
const cache = new Map<string, { at: number; body: unknown }>();

function cacheGet(key: string) {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.body;
  if (hit) cache.delete(key);
  return null;
}

function cacheSet(key: string, body: unknown) {
  if (cache.size >= CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, { at: Date.now(), body });
}

export async function GET(request: Request) {
  if (!rateLimit(`search:${clientIp(request)}`, 30, 60 * 1000).success) {
    return NextResponse.json({ error: 'Too many searches. Please slow down.', items: [], total_count: 0 }, { status: 429 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const query = searchParams.get('q');
    const requested = parseInt(searchParams.get('per_page') || '30', 10);
    const per_page = Number.isFinite(requested) ? Math.min(Math.max(requested, 1), 30) : 30;

    if (!query) {
      return NextResponse.json({ error: 'Query is required' }, { status: 400 });
    }

    const cacheKey = `${query}|${per_page}`;
    const cached = cacheGet(cacheKey);
    if (cached) return NextResponse.json(cached);

    const token = process.env.GITHUB_TOKEN;
    if (!token) {
      console.error('GITHUB_TOKEN is missing');
      return NextResponse.json({ error: 'GitHub token not configured', items: [], total_count: 0 }, { status: 500 });
    }

    // ✅ البحث في الكود (code) مش repositories
    const searchUrl = `https://api.github.com/search/code?q=${encodeURIComponent(query)}+in:file&per_page=${per_page}`;

    const res = await fetch(searchUrl, {
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/vnd.github.v3.text-match+json',
        'User-Agent': 'GitGrep-App'
      },
      next: { revalidate: 3600 }
    });

    if (!res.ok) {
      const errorText = await res.text();
      console.error('GitHub API error:', res.status, errorText);

      // GitHub's own search limit: say so plainly instead of blaming the service.
      if (res.status === 429 || res.status === 403) {
        const retryAfter = Number(res.headers.get('retry-after')) || 60;
        return NextResponse.json(
          {
            error: `Search is busy right now. Please try again in about ${Math.max(1, Math.ceil(retryAfter / 60))} minute(s).`,
            items: [],
            total_count: 0,
          },
          { status: 429, headers: { 'Retry-After': String(retryAfter) } }
        );
      }

      return NextResponse.json({ error: 'Search service temporarily unavailable', items: [], total_count: 0 }, { status: 502 });
    }

    const data = await res.json();
    
    // تنسيق النتائج
    const itemsWithCode = (data.items || []).map((item: any) => {
      const textMatches = item.text_matches || [];
      const codeSnippet = textMatches.map((match: any) => match.fragment).join('\n');
      
      return {
        name: item.name,
        path: item.path,
        html_url: item.html_url,
        code_snippet: codeSnippet || '// No code snippet available',
        detected_language: item.repository?.language || 'Unknown',
        repository_info: {
          full_name: item.repository?.full_name || '',
          stargazers_count: item.repository?.stargazers_count || 0,
          forks_count: item.repository?.forks_count || 0,
          description: item.repository?.description || '',
          language: item.repository?.language || '',
          updated_at: item.repository?.updated_at || '',
        },
        text_matches: textMatches
      };
    });

    const body = {
      total_count: data.total_count || 0,
      items: itemsWithCode,
    };
    cacheSet(cacheKey, body);
    return NextResponse.json(body);

  } catch (error) {
    console.error('Search error:', error);
    return NextResponse.json({ items: [], total_count: 0 }, { status: 500 });
  }
}