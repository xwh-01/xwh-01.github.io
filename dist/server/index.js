export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const response = await env.ASSETS.fetch(request);
    const isIndex = (url.pathname === "/" || url.pathname === "/index.html")
      && response.headers.get("content-type")?.includes("text/html");
    if (!isIndex) return response;
    const html = (await response.text()).replaceAll("__SITE_ORIGIN__", url.origin);
    const headers = new Headers(response.headers);
    headers.delete("content-length");
    return new Response(html, { status: response.status, headers });
  }
};
