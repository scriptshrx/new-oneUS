import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';

const sender = { address: 'support@scriptishrx.net', name: 'Scriptishrx' };
const recipientCopy = 'support@scriptishrx.net';
const requestCounts = new Map<string, { count: number; startedAt: number }>();
const WINDOW_MS = 60 * 60 * 1000;
const MAX_REQUESTS = 5;

function fail(code: string, message: string, status: number) {
  // Keep logs limited to a fixed reason code; never log request data or provider responses.
  console.warn(`[assessment-email] ${code}`);
  return NextResponse.json({ error: message, code }, { status });
}

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  })[character] ?? character);
}

function limited(value: unknown, maxLength: number) {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

function rateLimitKey(request: NextRequest, email: string) {
  const forwardedFor = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() || 'unknown';
  return `${forwardedFor}:${email.toLowerCase()}`;
}

export async function POST(request: NextRequest) {
  // Do not allow this preview-only route to send mail from the production deployment.
  const isLocalDevelopment = process.env.NODE_ENV === 'development' && !process.env.VERCEL;
  if (process.env.VERCEL_ENV === 'production' || (!isLocalDevelopment && process.env.VERCEL_ENV !== 'preview')) {
    return fail('PREVIEW_ONLY', 'This preview email route is disabled here.', 404);
  }

  const origin = request.headers.get('origin');
  const forwardedHost = request.headers.get('x-forwarded-host')?.split(',')[0]?.trim();
  const host = forwardedHost || request.headers.get('host') || new URL(request.url).host;
  const forwardedProtocol = request.headers.get('x-forwarded-proto')?.split(',')[0]?.trim();
  const protocol = forwardedProtocol || new URL(request.url).protocol.replace(':', '');
  let originMatches = false;
  try {
    originMatches = Boolean(origin) && new URL(origin as string).origin === new URL(`${protocol}://${host}`).origin;
  } catch {
    originMatches = false;
  }
  if (!originMatches) {
    return fail('ORIGIN_REJECTED', 'Request origin not allowed.', 403);
  }
  const contentLength = Number(request.headers.get('content-length') || 0);
  if (contentLength > 20_000) return fail('REQUEST_TOO_LARGE', 'Request too large.', 413);

  let body: Record<string, unknown>;
  try {
    const parsed: unknown = await request.json();
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Invalid body');
    body = parsed as Record<string, unknown>;
  } catch {
    return fail('INVALID_REQUEST', 'Invalid request.', 400);
  }

  const contact = body.contact && typeof body.contact === 'object' && !Array.isArray(body.contact)
    ? body.contact as Record<string, unknown>
    : {};
  const name = limited(contact.name, 100);
  const practice = limited(contact.practice, 120);
  const email = limited(contact.email, 254);
  const mobile = limited(contact.mobile, 40);
  const city = limited(contact.city, 100);
  if (!name || !practice || !/^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(email)) {
    return fail('CONTACT_INVALID', 'Please provide a name, practice, and valid email.', 400);
  }
  if (body.consent !== true) return fail('CONSENT_REQUIRED', 'Email consent is required.', 400);

  const answers = body.answers && typeof body.answers === 'object' && !Array.isArray(body.answers)
    ? body.answers as Record<string, unknown>
    : {};
  const ratings = [8, 9, 10, 11, 12].map((id) => Number(answers[String(id)]));
  if (ratings.some((rating) => !Number.isInteger(rating) || rating < 1 || rating > 5)) {
    return fail('RATINGS_REQUIRED', 'All five ratings are required.', 400);
  }

  const leakScore = Math.round(ratings.reduce((sum, rating) => sum + rating, 0) / ratings.length * 20);
  const careScore = 100 - leakScore;
  const inquiryEstimate: Record<string, number> = { '0–5': 3, '6–15': 10.5, '16–30': 23, '31+': 35 };
  const bookingShare: Record<string, number> = {
    'Voicemail — we call back next business day': 0.05,
    'Online booking only': 0.09,
    'Answering service': 0.12,
    'Staff member’s personal phone': 0.08,
    'They often go unanswered': 0.03,
  };
  const ticketEstimate: Record<string, number> = { 'Under $200': 150, '$200–$400': 300, '$400–$750': 575, '$750+': 900 };
  const weeklyInquiries = inquiryEstimate[limited(answers['4'], 20)] ?? 3;
  const share = bookingShare[limited(answers['5'], 100)] ?? 0.09;
  const ticket = ticketEstimate[limited(answers['7'], 20)] ?? 150;
  const monthlyRevenue = Math.round(weeklyInquiries * share * ticket * 4.3);
  const painLabels = [
    'Missed calls & after-hours inquiries',
    'No-shows & late cancellations',
    'Intake & paperwork chasing',
    'Follow-up & rebooking',
    'Front desk pulled from in-person patients',
  ];
  const highest = Math.max(...ratings);
  const biggestPain = `${painLabels[ratings.indexOf(highest)]} (${highest}/5)`;

  const now = Date.now();
  const key = rateLimitKey(request, email);
  for (const [oldKey, item] of requestCounts) if (now - item.startedAt > WINDOW_MS) requestCounts.delete(oldKey);
  const previous = requestCounts.get(key);
  if (previous && previous.count >= MAX_REQUESTS && now - previous.startedAt < WINDOW_MS) {
    return fail('RATE_LIMITED', 'Please wait before requesting another score email.', 429);
  }
  requestCounts.set(key, previous && now - previous.startedAt < WINDOW_MS
    ? { ...previous, count: previous.count + 1 }
    : { count: 1, startedAt: now });

  const token = process.env.ZEPTOMAIL_KEY;
  if (!token) return fail('EMAIL_NOT_CONFIGURED', 'Email service is not configured for this preview.', 503);

  const rows = [
    ['Name', name], ['Practice', practice], ['Work email', email], ['Mobile', mobile || 'Not provided'], ['City', city || 'Not provided'],
    ['Leak Score', `${leakScore}/100`], ['Care Coordination Score', `${careScore}/100`],
    ['Estimated revenue at stake', `$${monthlyRevenue}/month (estimate)`], ['Biggest pain', biggestPain],
    ...painLabels.map((label, index) => [label, `${ratings[index]}/5`]),
  ] as const;
  const details = rows.map(([label, value]) => `<tr><th align="left" style="padding:6px 12px 6px 0">${escapeHtml(label)}</th><td style="padding:6px 0">${escapeHtml(value)}</td></tr>`).join('');
  const html = `<div style="font-family:Arial,sans-serif;color:#193d3a"><h1>Your ScriptishRx Leak Score: ${leakScore}/100</h1><p>A higher Leak Score means more care coordination problems and more missed opportunity.</p><p>Care Coordination Score: ${careScore}/100</p><p>Estimated first-visit revenue at stake: $${monthlyRevenue}/month. This is an estimate, not a guarantee.</p><h2>Your assessment details</h2><table>${details}</table><p>Preview only. This email was requested by the person who completed the assessment.</p></div>`;
  try {
    const response = await fetch('https://api.zeptomail.com/v1.1/email', {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json', Authorization: `Zoho-enczapikey ${token}` },
      body: JSON.stringify({
        from: sender,
        to: [{ email_address: { address: email, name: 'User' } }],
        bcc: [{ email_address: { address: recipientCopy } }],
        subject: `Your ScriptishRx Leak Score: ${leakScore}/100`,
        htmlbody: html,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return fail(`ZEPTO_HTTP_${response.status}`, 'Email could not be sent. Please try again later.', 502);
    return NextResponse.json({ sent: true });
  } catch {
    return fail('ZEPTO_REQUEST_FAILED', 'Email could not be sent. Please try again later.', 502);
  }
}
