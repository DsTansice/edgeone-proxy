export async function onRequest(context) {
  const { request } = context;

  try {
    const requestUrl = new URL(request.url);
    const targetUrlParam = requestUrl.searchParams.get('url');

    if (!targetUrlParam) {
      return new Response("Query parameter 'url' is missing.", { status: 400 });
    }

    let targetUrl;
    try {
      targetUrl = new URL(targetUrlParam);
      if (!['http:', 'https:'].includes(targetUrl.protocol)) {
        return new Response('Only http/https URLs are supported.', { status: 400 });
      }
    } catch {
      return new Response('Invalid url parameter.', { status: 400 });
    }

    // 直接由 EdgeOne 边缘函数请求目标网站
    const upstream = await fetch(targetUrl.toString(), {
      method: request.method,
      headers: {
        'User-Agent':
          request.headers.get('User-Agent') ||
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept':
          'text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,*/*;q=0.8',
        'Accept-Language': 'zh-CN,zh;q=0.9,en;q=0.8',
        'Referer': targetUrl.origin + '/',
      },
      redirect: 'follow',
    });

    const headers = new Headers(upstream.headers);

    // 去掉限制被 iframe 嵌入和跨源隔离的响应头
    headers.delete('x-frame-options');
    headers.delete('content-security-policy');
    headers.delete('content-security-policy-report-only');
    headers.delete('cross-origin-opener-policy');
    headers.delete('cross-origin-embedder-policy');
    headers.delete('cross-origin-resource-policy');
    headers.delete('set-cookie');

    const contentType = headers.get('content-type') || '';

    // 如果是 HTML，注入 <base>，让页面里的相对路径 CSS/JS/图片能正常加载
    if (contentType.includes('text/html')) {
      let html = await upstream.text();
      const finalUrl = upstream.url || targetUrl.toString();
      const baseTag = `<base href="${finalUrl}">`;

      if (/<head[^>]*>/i.test(html)) {
        html = html.replace(/<head[^>]*>/i, (m) => `${m}${baseTag}`);
      } else {
        html = baseTag + html;
      }

      headers.delete('content-encoding');
      headers.delete('content-length');
      headers.set('content-type', 'text/html; charset=utf-8');

      return new Response(html, {
        status: upstream.status,
        statusText: upstream.statusText,
        headers,
      });
    }

    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers,
    });
  } catch (error) {
    return new Response(`Proxy Error: ${error.message}`, { status: 500 });
  }
}
