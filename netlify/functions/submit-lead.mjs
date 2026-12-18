/**
 * Impact Fix estimate / contact form handler.
 *
 * Every lead form on the site posts here (see assets/site.js). For each request it:
 *   1. drops obvious spam (the hidden _honey field is filled in),
 *   2. checks the required fields,
 *   3. saves the lead in Netlify Forms (form "estimate-request", declared in forms.html),
 *   4. emails it to the shop through FormSubmit (same fields the old form used).
 * The visitor sees success if at least one of 3 or 4 worked, so a lead is never lost
 * because one service is down.
 *
 * Settings (Netlify → Site configuration → Environment variables), all optional:
 *   LEAD_EMAIL   where FormSubmit sends leads (default impactautofix@gmail.com)
 */

const DEFAULT_EMAIL = "impactautofix@gmail.com";
const NETLIFY_FORM = "estimate-request";
const ALLOWED_REDIRECT = /^\/(?:thank-you\.html|es\/gracias\.html)(?:\?|$)/;

// Fields kept in the lead. Anything else posted is ignored.
const LEAD_FIELDS = [
  "form_context", "name", "phone", "email", "preferred_contact", "vehicle", "damage_type",
  "insurance_company", "message", "contact_consent",
  "landing_page", "utm_source", "utm_medium", "utm_campaign", "utm_term", "utm_content", "gclid",
];
const REQUIRED = ["name", "phone"];
const MAX_LEN = 4000;

function json(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

/** Same-site thank-you path from the form's _next field, or the default for the language. */
export function redirectFor(next, spanish) {
  const fallback = spanish ? "/es/gracias.html" : "/thank-you.html";
  if (!next) return fallback;
  try {
    const u = new URL(next, "https://impactfixcc.com");
    const path = u.pathname + u.search;
    return ALLOWED_REDIRECT.test(path) ? path : fallback;
  } catch {
    return fallback;
  }
}

export function cleanLead(params) {
  const lead = {};
  for (const k of LEAD_FIELDS) {
    const v = params.get(k);
    if (v !== null && v !== "") lead[k] = String(v).trim().slice(0, MAX_LEN);
  }
  return lead;
}

async function saveToNetlifyForms(siteUrl, lead) {
  const body = new URLSearchParams({ "form-name": NETLIFY_FORM, ...lead });
  const res = await fetch(new URL("/", siteUrl), {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body,
    redirect: "manual",
  });
  // Netlify answers a stored submission with 200 or a redirect to its success page.
  if (res.status >= 400) throw new Error(`netlify_forms_${res.status}`);
}

async function emailViaFormSubmit(siteUrl, lead, subject) {
  const to = process.env.LEAD_EMAIL || DEFAULT_EMAIL;
  const res = await fetch(`https://formsubmit.co/ajax/${to}`, {
    method: "POST",
    headers: { "content-type": "application/json", accept: "application/json", origin: siteUrl, referer: `${siteUrl}/` },
    body: JSON.stringify({ _subject: subject, _template: "table", _captcha: "false", ...lead }),
  });
  const out = await res.json().catch(() => ({}));
  if (!res.ok || !(out.success === true || out.success === "true")) {
    throw new Error(`formsubmit_${res.status}_${out.message || "rejected"}`);
  }
}

export default async (req) => {
  if (req.method !== "POST") return json({ success: false, error: "method_not_allowed" }, 405);

  const wantsJson = (req.headers.get("accept") || "").includes("application/json");
  let params;
  try {
    const type = req.headers.get("content-type") || "";
    params = type.includes("multipart/form-data")
      ? new URLSearchParams([...(await req.formData()).entries()].filter(([, v]) => typeof v === "string"))
      : new URLSearchParams(await req.text());
  } catch {
    return json({ success: false, error: "bad_request" }, 400);
  }

  const next = params.get("_next");
  const spanish = /\/es\//.test(next || "") || /\/es\//.test(params.get("landing_page") || "");
  const redirect = redirectFor(next, spanish);
  const done = () =>
    wantsJson ? json({ success: true, redirect }) : new Response(null, { status: 303, headers: { location: redirect } });

  // Honeypot filled → bot. Pretend it worked so it doesn't retry.
  if (params.get("_honey") || params.get("bot-field")) return done();

  const lead = cleanLead(params);
  const missing = REQUIRED.filter((k) => !lead[k]);
  if (missing.length) return json({ success: false, error: "missing_fields", fields: missing }, 422);

  const siteUrl = process.env.URL || new URL(req.url).origin;
  const subject = (params.get("_subject") || "New Impact Fix estimate request").slice(0, 150);

  const results = await Promise.allSettled([saveToNetlifyForms(siteUrl, lead), emailViaFormSubmit(siteUrl, lead, subject)]);
  const [stored, emailed] = results;
  if (stored.status === "rejected") console.error("Netlify Forms save failed:", stored.reason?.message);
  if (emailed.status === "rejected") console.error("FormSubmit email failed:", emailed.reason?.message);

  if (stored.status === "fulfilled" || emailed.status === "fulfilled") return done();
  return json({ success: false, error: "delivery_failed" }, 502);
};
