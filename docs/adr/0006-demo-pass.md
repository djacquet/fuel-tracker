# 6. Demo pass for anonymous callers

Date: 2026-12-15 · Status: Accepted

## Context

Anyone can create Firebase anonymous users with the public web API key, so a Turnstile widget on the
landing page alone would not stop a script from calling the API. The API has to check it. Turnstile
tokens work once and last 5 minutes, so they can't be sent with every request.

## Decision

- `POST /demo-session` sends the browser's Turnstile token to Cloudflare. If it passes, the API returns a
  demo pass: an expiry 24 hours away and an HMAC-SHA256 signature over that expiry and the caller's uid.
- Anonymous callers send the pass in `X-Demo-Pass`. Without a valid one they get 403. Signed-in callers
  don't need it.
- The check is part of the fallback authorization policy, so new endpoints are covered unless they opt
  out. Only `/health`, `/me` and `/demo-session` work without a pass. `/imports` has its own policy, which
  rejects every anonymous caller.
- If Cloudflare can't be reached, or rejects our secret, the answer is 503 and no pass is issued.
- Each uid may make 100 requests a minute (`RateLimiting:RequestsPerMinute`); more get 429.
- `Turnstile:SecretKey` and `DemoPass:SigningKey` are required outside Development, and the API won't
  start without them. Development uses Cloudflare's public always-pass test key and a new signing key
  each run.

- The web app gets the pass when someone clicks "Try the demo" and keeps it in local storage with the uid
  it was issued to. Cloudflare's check runs before the anonymous sign-in, so a failed check creates no
  Firebase user. An expired or rejected pass sends the visitor back to the landing page.

## Consequences

- No table or cleanup job for demo sessions. A single pass can't be revoked; changing the signing key
  revokes all of them.
- Restarting the API locally invalidates passes, so the web client must get a new one after a 403.
- Rate limits are counted in memory per Cloud Run instance, so with two instances a caller can reach
  about twice the limit.
