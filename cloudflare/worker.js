// Serves https://nathanhimes.com/kanjigenerator/* from the GitHub Pages project site.
// nathanhimes.com itself is on Cloudflare Pages, so GitHub Pages can't own the domain;
// this Worker route proxies just the /kanjigenerator path.
const ORIGIN = "https://skepticsensei.github.io";
const BASE = "/kanjigenerator";

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname === BASE) {
      return Response.redirect(`${url.origin}${BASE}/${url.search}`, 301);
    }
    if (!url.pathname.startsWith(BASE + "/")) {
      return fetch(request);                       // not ours (e.g. /kanjigeneratorX)
    }
    const upstream = new URL(url.pathname + url.search, ORIGIN);
    const res = await fetch(upstream, {
      method: request.method,
      headers: { "Accept": request.headers.get("Accept") || "*/*" },
      redirect: "manual",
      // Code/pages refresh quickly after a deploy; the big data shards can stay cached longer.
      cf: { cacheTtl: /\/data\//.test(url.pathname) ? 3600 : 60, cacheEverything: true },
    });
    const headers = new Headers(res.headers);
    const loc = headers.get("Location");
    if (loc) headers.set("Location", loc.replace(ORIGIN, url.origin));
    headers.delete("x-github-request-id");
    return new Response(res.body, { status: res.status, headers });
  },
};
