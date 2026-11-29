// crm.kings-jerusalem.com serves the CRM (stored under /crm) at its root; every other host is untouched.
export const onRequest = async (ctx) => {
  const url = new URL(ctx.request.url);
  if (url.hostname === 'crm.kings-jerusalem.com' && !url.pathname.startsWith('/crm/')) {
    url.pathname = '/crm' + url.pathname;
    const res = await ctx.env.ASSETS.fetch(new Request(url.toString(), ctx.request));
    const h = new Headers(res.headers);
    h.set('X-Robots-Tag', 'noindex, nofollow');
    return new Response(res.body, { status: res.status, headers: h });
  }
  return ctx.next();
};
