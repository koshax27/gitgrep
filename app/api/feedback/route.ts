import { NextResponse } from "next/server";
import { rateLimit } from "@/lib/rateLimit";

export async function POST(req: Request) {
  try {
    const ip = (req.headers.get("x-forwarded-for") || "unknown").split(",")[0].trim();
    if (!rateLimit(`feedback:${ip}`, 3, 10 * 60 * 1000).success) {
      return NextResponse.json({ success: false, message: "Too many submissions. Try again later." }, { status: 429 });
    }
    const f = await req.json();
    const text = String(f?.feedback ?? "").trim().slice(0, 1500);
    if (text.length < 3) {
      return NextResponse.json({ success: false, message: "Feedback is empty" }, { status: 400 });
    }
    const rating = Math.min(5, Math.max(0, Number(f?.rating) || 0));
    const category = String(f?.category ?? "").replace(/[\r\n]/g, " ").slice(0, 50);
    const rawFrom = String(f?.email ?? "").replace(/[\r\n]/g, "").trim().slice(0, 200);
    // Only pass an address we recognise; anything else is dropped rather than
    // forwarded into the mail script.
    const from = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(rawFrom) ? rawFrom : "anonymous";
    const url = process.env.GOOGLE_SHEET_URL;
    const key = process.env.SHEET_SECRET;
    if (!url || !key) {
      return NextResponse.json({ success: false, message: "Feedback is not available right now" }, { status: 503 });
    }
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "text/plain" },
      body: JSON.stringify({
        action: "feedback",
        key,
        from,
        message: `Rating: ${rating}/5\nCategory: ${category}\n\n${text}`,
      }),
      redirect: "follow",
    });
    const data = await res.json();
    if (!data?.ok) throw new Error("mail failed");
    return NextResponse.json({ success: true, message: "Feedback received successfully" });
  } catch (error) {
    console.error("Error sending feedback:", error);
    return NextResponse.json({ success: false, message: "Failed to send feedback" }, { status: 500 });
  }
}
