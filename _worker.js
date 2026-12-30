// Keep the unlisted link and its upstream folder out of the public source.
// The link is shareable and guessable. This is not user authentication.
const mapping = 'PyDq0XuESF4NhLKUL6mfhPxI7finapP+Dsbuy0ms9M4BP+2zGO5n4VV8Weuq/+qvIi2eLrgeaqhffI2p3Cmc+EsvlfM='
const privacy = {
  'X-Robots-Tag': 'noindex, nofollow, noarchive, nosnippet, noimageindex',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
}

async function lookup(slug) {
  const data = Uint8Array.from(atob(mapping), c => c.charCodeAt(0))
  const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(slug))
  const key = await crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['decrypt'])
  try {
    const result = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: data.subarray(0, 12) }, key, data.subarray(12)
    )
    return new TextDecoder().decode(result)
  } catch {
    return null
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const [, slug, ...rest] = url.pathname.split('/')
    if (url.hostname !== 'shirogames.site' || !slug.startsWith('ab')) {
      return env.ASSETS.fetch(request)
    }
    const folder = await lookup(slug)
    if (!folder) return env.ASSETS.fetch(request)
    const path = rest.join('/')
    const upstream = 'https://shiro-review-room.pages.dev/' + folder + '/'
    if (/^api\/(admin|challenge|setup|login|password|publish|logout)$/.test(path)) {
      const headers = new Headers()
      if (request.method === 'POST') {
        if (request.headers.get('Origin') !== url.origin ||
            request.headers.get('X-Portfolio') !== 'editor' ||
            request.headers.get('Content-Type') !== 'application/json') {
          return new Response(null, { status: 403, headers: privacy })
        }
        const size = Number(request.headers.get('content-length'))
        if (size > 48000) return new Response(null, { status: 413, headers: privacy })
        headers.set('Origin', url.origin)
        headers.set('X-Portfolio', 'editor')
        headers.set('Content-Type', 'application/json')
      } else if (request.method !== 'GET') {
        return new Response(null, { status: 405, headers: privacy })
      }
      const session = (request.headers.get('Cookie') || '').split(';').map(c => c.trim())
        .find(c => /^__Host-shaqour=[a-f0-9]{64}$/.test(c))
      if (session) headers.set('Cookie', session)
      const source = await fetch(upstream + path, {
        method: request.method, headers, body: request.body, redirect: 'manual'
      })
      const result = new Headers({ ...privacy, 'Cache-Control': 'private, no-store', 'Content-Type': 'application/json' })
      const cookie = source.headers.get('Set-Cookie')
      if (cookie?.startsWith('__Host-shaqour=')) result.set('Set-Cookie', cookie)
      return new Response(source.body, { status: source.status, headers: result })
    }
    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response(null, { status: 405, headers: { ...privacy, Allow: 'GET, HEAD' } })
    }
    // Canonical directory URL keeps relative media, fonts and hash navigation together.
    if (!rest.length) {
      url.pathname += '/'
      return new Response(null, { status: 308, headers: { ...privacy, Location: url.href } })
    }
    if (path === 'admin/') return Response.redirect(url.origin + '/' + slug + '/admin', 302)
    if (path && path !== 'admin' && !/^(public|build)\//.test(path)) {
      return new Response('Not found', { status: 404, headers: privacy })
    }
    // Only forward static asset requests. Never send studio cookies or credentials.
    const headers = new Headers()
    for (const name of ['Range', 'If-None-Match', 'If-Modified-Since', 'If-Range']) {
      if (request.headers.has(name)) headers.set(name, request.headers.get(name))
    }
    const target = upstream + path
    const source = await fetch(target, { method: request.method, headers, redirect: 'manual' })
    if (source.status >= 300 && source.status < 400 && source.status !== 304) {
      return new Response('Not found', { status: 404, headers: privacy })
    }
    const response = new Response(source.body, source)
    response.headers.delete('Set-Cookie')
    for (const [name, value] of Object.entries(privacy)) response.headers.set(name, value)
    if (path === 'build/lineup.js' || path === 'admin') response.headers.set('Cache-Control', 'no-store')
    if (path === 'admin') {
      response.headers.set('X-Frame-Options','DENY')
      response.headers.set('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
    }
    return response
  },
}
