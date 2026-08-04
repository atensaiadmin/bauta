# Bauta — Anonymous Discussions for Blogs

A room full of voices, no faces. An embeddable widget + API that lets any blog host
anonymous, threaded discussion — commenters get a generated masked identity, no sign-up.

> danielblog (likeDaniel.com) is Bauta's first customer / testing ground.

## Repo layout

```
Bauta/
  PRODUCT_BRIEF.md     # the product doc
  api/                 # Cloudflare Worker (D1 + KV) — the hosted backend
    src/index.js
    schema.sql
    wrangler.toml
  widget/              # the embeddable script — works on ANY blog
    widget.js
    example.html
```

## How a blog installs it

```html
<div data-bauta data-site="SITE_ID" data-page="/post-slug"></div>
<script src="https://embed.bauta.app/widget.js" async defer></script>
```

## Run the API locally (no Cloudflare account needed)

```bash
cd api
npx wrangler dev --local
```

On first run, create the local D1 database and seed a site:

```bash
npx wrangler d1 execute bauta --local --file schema.sql
# then insert a site row (see schema.sql) for SITE_ID + admin_secret
```

The widget defaults to `http://localhost:8787` for the API — set
`window.Bauta = { apiUrl: '...' }` **before** the widget script to point elsewhere.

## Endpoints

- `GET  /api/comments?site=..&page=..` → published comments
- `POST /api/comments` → create comment (pending → needs moderation)
- `POST /api/moderate` → approve / hide / delete (admin secret)
- `POST /api/verify` → mark a comment verified (admin secret)

See `PRODUCT_BRIEF.md` for the full plan.
