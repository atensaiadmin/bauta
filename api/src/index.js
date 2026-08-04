/**
 * Bauta — anonymous discussions API
 * Cloudflare Worker + D1 (comments/sites) + KV (rate limiting)
 *
 * Routes:
 *   GET  /api/comments?site=SITE&page=PAGE   -> published comments
 *   POST /api/comments                       -> create a comment (goes to pending)
 *   POST /api/moderate                       -> approve / hide / delete (admin secret)
 *   POST /api/verify                         -> mark a comment verified (admin secret)
 */

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET,POST,OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
  'Access-Control-Max-Age': '86400'
};

const ADJ = ['quiet','bold','swift','gentle','brave','calm','keen','bright','still','warm','wild','true','kind','soft','steady'];
const ANIMAL = ['fox','wolf','raven','dove','lion','heron','otter','falcon','deer','whale','crane','elm','ash','beech','lark'];

const RATE_LIMIT_PER_HOUR = 5;
const MAX_COMMENT_LENGTH = 2000;

/** FNV-1a hash -> 8 hex chars, used to derive a stable identity from a token. */
function hashSeed(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** Deterministic pseudonym + avatar seed from a browser token (stable across posts). */
function deriveIdentity(token) {
  const seed = hashSeed('bauta:' + token);
  const adj = ADJ[parseInt(seed.slice(0, 2), 16) % ADJ.length];
  const animal = ANIMAL[parseInt(seed.slice(2, 4), 16) % ANIMAL.length];
  const code = seed.slice(4, 8);
  return { handle: `${adj}${animal}_${code}`, seed };
}

/** Fresh one-off pseudonym (commenter didn't send a token). */
function freshIdentity() {
  const seed = hashSeed('bauta:' + Math.random().toString(36).slice(2) + Date.now());
  const adj = ADJ[parseInt(seed.slice(0, 2), 16) % ADJ.length];
  const animal = ANIMAL[parseInt(seed.slice(2, 4), 16) % ANIMAL.length];
  return { handle: `${adj}${animal}_${seed.slice(4, 8)}`, seed };
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS, 'Content-Type': 'application/json' }
  });
}

function clientIp(request) {
  return request.headers.get('CF-Connecting-IP') || 'unknown';
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: CORS });
    }

    // ---- GET comments -----------------------------------------------------
    if (request.method === 'GET' && url.pathname === '/api/comments') {
      const site = url.searchParams.get('site');
      const page = url.searchParams.get('page');
      if (!site || !page) return json({ error: 'site and page are required' }, 400);

      const { results } = await env.DB.prepare(
        `SELECT id, parent_id, handle, avatar_seed, body, verified, created_at
         FROM comments
         WHERE site_id = ? AND page = ? AND status = 'published'
         ORDER BY created_at ASC`
      ).bind(site, page).all();

      return json({ comments: results });
    }

    // ---- POST comment -----------------------------------------------------
    if (request.method === 'POST' && url.pathname === '/api/comments') {
      let body;
      try { body = await request.json(); } catch { return json({ error: 'invalid json' }, 400); }

      const { site, page, body: text, token, parent_id } = body;
      if (!site || !page || !text || !text.trim()) {
        return json({ error: 'site, page and body are required' }, 400);
      }
      if (text.trim().length > MAX_COMMENT_LENGTH) {
        return json({ error: 'comment too long' }, 413);
      }

      // Honeypot — bots fill the hidden field; pretend success, drop silently.
      if (body.website) return json({ ok: true });

      // Rate limit: 5 comments/hour/IP (KV)
      const ip = clientIp(request);
      const hour = Math.floor(Date.now() / 3600000);
      const rlKey = `rl:${ip}:${hour}`;
      const count = parseInt((await env.KV.get(rlKey)) || '0', 10);
      if (count >= RATE_LIMIT_PER_HOUR) return json({ error: 'too many comments — slow down' }, 429);
      await env.KV.put(rlKey, String(count + 1), { expirationTtl: 3600 });

      // Identity: stable when a token is provided, otherwise a fresh anon.
      const id = token ? deriveIdentity(token) : freshIdentity();

      const { meta } = await env.DB.prepare(
        `INSERT INTO comments (site_id, page, parent_id, handle, avatar_seed, body, status, identity_token, ip)
         VALUES (?, ?, ?, ?, ?, ?, 'pending', ?, ?)`
      ).bind(site, page, parent_id || null, id.handle, id.seed, text.trim(), token || null, ip).run();

      return json({ ok: true, id: meta.last_row_id, handle: id.handle, status: 'pending' }, 201);
    }

    // ---- Moderation (owner only) ------------------------------------------
    if (request.method === 'POST' && (url.pathname === '/api/moderate' || url.pathname === '/api/verify')) {
      let body;
      try { body = await request.json(); } catch { return json({ error: 'invalid json' }, 400); }

      const { results } = await env.DB.prepare('SELECT admin_secret FROM sites WHERE id = ?').bind(body.site).all();
      const site = results[0];
      if (!site || site.admin_secret !== body.secret) return json({ error: 'unauthorized' }, 403);

      if (url.pathname === '/api/moderate') {
        const { id, action } = body; // action: approve | hide | delete
        if (action === 'delete') {
          await env.DB.prepare('DELETE FROM comments WHERE id = ?').bind(id).run();
        } else if (action === 'approve' || action === 'hide') {
          await env.DB.prepare('UPDATE comments SET status = ? WHERE id = ?')
            .bind(action === 'approve' ? 'published' : 'hidden', id).run();
        }
        return json({ ok: true });
      }

      if (url.pathname === '/api/verify') {
        const { id, verified } = body;
        await env.DB.prepare('UPDATE comments SET verified = ? WHERE id = ?')
          .bind(verified ? 1 : 0, id).run();
        return json({ ok: true });
      }
    }

    return json({ error: 'not found' }, 404);
  }
};
