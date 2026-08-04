# Bauta — Anonymous Discussions for Blogs

> **Tagline:** A room full of voices, no faces.
> **Mental model:** People discussing in a room with a brown paper bag over every head. You know someone is there, you can talk to them, you can reply — you just can't see who they are. Identity is opt-in, never forced.

---

## 1. The Problem

Blog owners face a broken tradeoff with comments:

- **Public comment systems** (giscus, Utteranc.es) require readers to have a GitHub account → huge friction, filters out most of a non-technical audience.
- **Free hosted comment systems** (Disqus free) show ads and track users.
- **Private feedback** (Formspree, mailto) goes only to the owner — no public discussion, no community.

There is no free, no-ads, no-account option that produces **public, threaded discussion** on a post. Bauta fills that gap: readers discuss publicly under generated anonymous identities, with zero sign-up.

## 2. The Differentiator: The Pseudonym Engine

Every anonymous commenter is automatically given a **generated identity** — so a thread looks like a room of masked strangers, each distinct, none revealed.

- **Handle:** readable pseudonym, e.g. `quietOak_2026-08-04_k7x2`
- **Avatar:** a generated "bagged"/masked figure — visually distinct per commenter, so the same person is recognisable across a thread without identity being exposed
- **Consistency without accounts:** a token stored in the commenter's browser (localStorage) keeps the *same* pseudonym for them across posts and devices — so they can hold a conversation over time and the blogger can speak to "them"
- **Optional reveal:** a commenter who wants to go public sends real info through a private channel → blogger marks them **verified** → they earn a small "✓ verified reader" badge. Reveal is a privilege, not a requirement.

## 3. How It Works for Any Blog (the embed)

A blog installs Bauta in 30 seconds, exactly like Google Analytics or Disqus:

```html
<div data-bauta data-site="SITE_ID" data-page="/post-slug"></div>
<script src="https://embed.bauta.app/widget.js" async defer></script>
```

- The **widget script** (`widget.js`) is framework-agnostic — works on WordPress, Ghost, Hugo, SvelteKit, Astro, plain HTML.
- It finds the `data-bauta` div, loads comments for that site+page from the hosted **API**, renders the masked discussion, and posts new comments.
- A **WordPress plugin** (later) wraps the same embed so non-technical users install it without touching code.

## 4. Architecture

```mermaid
flowchart LR
    A[Blog A - any platform] -->|embed widget.js| W[widget.js]
    B[Blog B - any platform] -->|embed widget.js| W
    C[Blog C - any platform] -->|embed widget.js| W
    W -->|GET/POST comments, site_id + page| API[Bauta API - Cloudflare Workers + D1]
    API --> D[(D1 - comments, sites, verification)]
    D --> M[Moderation dashboard - approve, hide, reply, ban]
    D --> X[Site owner email - notifications]
    API --> E[Pseudonym engine - generated handles + avatars]
```

**Multi-tenant by design:** every comment belongs to a `site_id`. One backend serves all blogs. This is what makes Bauta a *product*, not a feature.

## 5. Core Components (MVP)

| Component | What it does | Stack |
|---|---|---|
| **API** | store/read comments per site+page; generate pseudonyms; moderation actions; rate limits | Cloudflare Workers + D1 (free tier) |
| **Widget** | embeddable script that renders comments & form on any page | Vanilla JS, no framework |
| **Pseudonym engine** | readable handles + distinct masked avatars | Generated on the API |
| **Moderation** | approve queue, hide, reply, ban-by-pseudonym | Dashboard (later) / API endpoints |
| **Site onboarding** | signup → create site → get embed snippet | Product site (later) |

## 6. Spam & Abuse (the make-or-break)

Anonymous systems live or die on spam control:
- **Approval queue** by default (owner moderates before public) — enough alone for a small blog
- **Cloudflare Turnstile** (free, invisible CAPTCHA)
- **Rate limiting** per IP + honeypot field
- **Ban-by-pseudonym / by-IP**
- Optional **profanity/abuse filters** (later)

## 7. The Key Architectural Decision: Raw vs. Pluggable

> **Question:** Should the danielblog implementation be a raw/inline build, or should we act as though Bauta is already a pluggable product?

**Decision: Product-shaped from day one.** Build Bauta as a *real* standalone widget + API, then install it on danielblog exactly as an external customer would (embed snippet + site_id). Reasons:

1. **danielblog's purpose is to test the actual product.** A raw build tests nothing — the embed flow, API contract, and pseudonym system are precisely the risky parts.
2. **No wasted work.** A raw build gets rewritten when we productize. Product-shaped now is barely more work and IS the product.
3. **True dogfooding.** Every comment on danielblog flows through the real API and widget, surfacing bugs early.

This means building Bauta and integrating danielblog are **the same work** — danielblog is Bauta's first customer.

## 8. Build Phases

**Phase 0 — Document (this brief).** ✅

**Phase 1 — Bauta core + danielblog dogfood (current focus):**
- Scaffold `bauta/` repo: API (Workers + D1 schema) + `widget.js`
- Run API locally (`wrangler dev` with local D1) so no Cloudflare account is needed to start
- Wire danielblog to load the widget via the real embed snippet
- Test the full loop: post a comment → appears masked → reply → moderate

**Phase 2 — Product hardening:**
- Moderation dashboard
- Turnstile + rate limiting + honeypot
- Comment notifications to site owner's email
- Optional reveal / verified badge

**Phase 3 — Distribution:**
- Landing + onboarding site (signup → site → snippet)
- Widget generator page
- WordPress plugin wrapper
- Free tier; paid only for scale/no-badge

## 9. Naming

**Chosen:** `Bauta` — the Venetian mask that covers the whole face; the classic symbol of hidden identity and free speech. Short, brandable, evokes the concept without the paper.
**Alternatives considered:** Burlap (the bag fabric), Domino (masquerade mask), Mummer (masked performer), Veilr, BagTalk.

## 10. Testing Ground

`danielblog` (likeDaniel.com) is the lab. It runs the widget publicly, giving real-world feedback on:
- Does the masked-discussion format invite participation or confusion?
- Is moderation workload manageable?
- Does the pseudonym system produce good conversation continuity?

Success = danielblog visitors actually use it, and the experience is good enough to hand to a friend's blog next.
