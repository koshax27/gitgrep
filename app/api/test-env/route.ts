import { NextResponse } from "next/server";

export async function GET() {
  // Debug endpoint: disabled in production so visitors can't probe env config.
  // Set TEST_ENV_ENABLED=1 to re-enable temporarily while debugging.
  if (process.env.TEST_ENV_ENABLED !== "1") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  return NextResponse.json({
    githubId: !!process.env.GITHUB_CLIENT_ID,
    githubSecret: !!process.env.GITHUB_CLIENT_SECRET,
    googleId: !!process.env.GOOGLE_CLIENT_ID,
    googleSecret: !!process.env.GOOGLE_CLIENT_SECRET,
  });
}