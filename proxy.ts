import { type NextRequest, NextResponse } from 'next/server'

import { createErrorResponse, handleRouteError } from '@/lib/api-utils'
import { isAdminDomainHost } from '@/lib/http/adminHost'
import { sameHostOrigin } from '@/lib/http/origin'
import { getClientIp, getUserAgent } from '@/lib/http/requestMeta'
import { buildCSP, SECURITY_HEADERS } from '@/lib/http/securityHeaders'
import { checkSiteRateLimit, SITE_RATE_LIMIT, type SiteRateLimitResult, unlimitedRequest } from '@/lib/security/siteRateLimit'

const STATE_CHANGING_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE'])

const ROUTES_WITH_DEDICATED_REQUEST_GUARDS = new Set([
    '/api/ablychat',
    '/api/meta-capi',
    '/api/notifications/token',
    '/api/payments/cashfree/process',
    '/api/payments/cashfree/webhook',
    '/api/upload/photo-sizes',
    '/api/upload/presign',
    '/api/user/verify/aadhaar',
    '/api/whatsapp/webhook',
    '/api/cron/qstash',
    '/api/search',
    '/api/search/suggest',
])

const EXTERNAL_MUTATION_ROUTES = new Set([
    '/api/cron/qstash',
    '/api/payments/cashfree/return',
    '/api/payments/cashfree/webhook',
    '/api/whatsapp/webhook',
])

function hasSessionCookie(request: NextRequest): boolean {
    const cookie = request.headers.get('cookie') || ''
    return /(?:^|;\s*)(?:__Secure-)?authjs\.session-token=/.test(cookie)
}

function hasValidMutationOrigin(request: NextRequest): boolean {
    const origin = sameHostOrigin(request)
    return origin !== null && (process.env.NODE_ENV !== 'production' || origin.protocol === 'https:')
}

function isCrossOriginMutation(request: NextRequest): boolean {
    const { pathname } = request.nextUrl
    return STATE_CHANGING_METHODS.has(request.method)
        && pathname.startsWith('/api/')
        && !EXTERNAL_MUTATION_ROUTES.has(pathname)
        && hasSessionCookie(request)
        && !hasValidMutationOrigin(request)
}

function hasDedicatedRequestGuard(pathname: string): boolean {
    return ROUTES_WITH_DEDICATED_REQUEST_GUARDS.has(pathname)
        || pathname.startsWith('/api/pay/charge/')
}

function isAllowedAdminApiPath(pathname: string): boolean {
    return pathname === '/api/auth'
        || pathname.startsWith('/api/auth/')
        || pathname.startsWith('/api/documents/')
        || pathname.startsWith('/api/upload/')
}

function logSecurityEvent(event: 'rate_limit' | 'error', context: Record<string, unknown>): void {
    if (process.env.NODE_ENV !== 'production') return
    console.warn(`[Security Event] ${event}`, JSON.stringify({ timestamp: new Date().toISOString(), event, ...context }))
}

function applyCors(req: NextRequest, res: NextResponse): void {
    const origin = req.headers.get('origin')
    if (!origin) return

    const allowed = (process.env.ALLOWED_ORIGINS || '')
        .split(',')
        .map(s => s.trim())
        .filter(Boolean)

    if (!allowed.includes(origin)) return

    res.headers.set('Access-Control-Allow-Origin', origin)
    res.headers.set('Vary', 'Origin')
    res.headers.set('Access-Control-Allow-Credentials', 'true')
    res.headers.set('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS, PATCH')
    res.headers.set('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With')
}

function setRateLimitHeaders(res: NextResponse, result: SiteRateLimitResult): void {
    res.headers.set('X-RateLimit-Limit', String(SITE_RATE_LIMIT.maxRequests))
    res.headers.set('X-RateLimit-Remaining', String(result.remaining))
    res.headers.set('X-RateLimit-Reset', String(Math.ceil(result.resetTime / 1000)))
    if (result.blockedUntil) res.headers.set('X-RateLimit-Blocked-Until', String(Math.ceil(result.blockedUntil / 1000)))
}

function rateLimitExceeded(result: SiteRateLimitResult): NextResponse {
    const res = createErrorResponse('Too many requests. You are temporarily blocked. Please try again later.', 429)
    const retryAfter = Math.ceil(((result.blockedUntil ?? result.resetTime) - Date.now()) / 1000)
    res.headers.set('Retry-After', String(Math.max(1, retryAfter)))
    setRateLimitHeaders(res, result)
    return res
}

function adminHostRewrite(request: NextRequest): URL | null {
    const { pathname } = request.nextUrl
    if (pathname.startsWith('/admin') || pathname.startsWith('/_next') || pathname.startsWith('/api')) return null
    const url = new URL(request.nextUrl)
    url.pathname = `/admin${pathname === '/' ? '' : pathname}`
    return url
}

function respond(request: NextRequest, forwardedHeaders: Headers): NextResponse {
    const { pathname } = request.nextUrl
    const hostname = request.headers.get('host') || request.nextUrl.hostname

    if (isAdminDomainHost(hostname)) {
        if (pathname.startsWith('/api') && !isAllowedAdminApiPath(pathname)) return new NextResponse(null, { status: 404 })
        const rewrite = adminHostRewrite(request)
        if (rewrite) return NextResponse.rewrite(rewrite, { request: { headers: forwardedHeaders } })
    } else if (pathname === '/admin' || pathname.startsWith('/admin/')) {
        return new NextResponse(null, { status: 404 })
    }

    if (isCrossOriginMutation(request)) return createErrorResponse('Invalid request origin', 403)

    const ip = getClientIp(request.headers)
    const bypassSiteLimit = process.env.NODE_ENV !== 'production' || hasDedicatedRequestGuard(pathname)
    const limit = bypassSiteLimit ? unlimitedRequest() : checkSiteRateLimit(ip)
    if (!limit.allowed) {
        logSecurityEvent('rate_limit', { path: pathname, method: request.method, ip, userAgent: getUserAgent(request.headers) })
        return rateLimitExceeded(limit)
    }

    const res = NextResponse.next({ request: { headers: forwardedHeaders } })
    setRateLimitHeaders(res, limit)
    return res
}

export async function proxy(request: NextRequest) {
    const start = Date.now()
    const nonce = Buffer.from(crypto.randomUUID()).toString('base64')
    const contentSecurityPolicy = buildCSP(nonce)
    const forwardedHeaders = new Headers(request.headers)
    forwardedHeaders.set('x-nonce', nonce)
    forwardedHeaders.set('Content-Security-Policy', contentSecurityPolicy)

    let response: NextResponse
    try {
        response = respond(request, forwardedHeaders)
    } catch (error) {
        const { pathname } = request.nextUrl
        logSecurityEvent('error', {
            path: pathname,
            method: request.method,
            ip: getClientIp(request.headers),
            userAgent: getUserAgent(request.headers),
            error: error instanceof Error ? error.message : 'Unknown error',
        })
        response = handleRouteError(error, `proxy: ${pathname}`)
    }

    for (const [key, value] of Object.entries(SECURITY_HEADERS)) response.headers.set(key, value)
    response.headers.set('Content-Security-Policy', contentSecurityPolicy)
    applyCors(request, response)
    response.headers.set('X-Response-Time', `${Date.now() - start}ms`)
    return response
}

export const config = {
    matcher: [
        {
            source:
                '/((?!api/auth|_next/static|_next/image|favicon.ico|robots.txt|sitemap.xml|.*\\.(?:jpg|jpeg|gif|png|svg|ico|webp|woff|woff2|ttf|eot|css|js)).*)',
            missing: [
                { type: 'header', key: 'next-router-prefetch' },
                { type: 'header', key: 'purpose', value: 'prefetch' }
            ]
        },
        '/api/((?!auth/).*)',
        '/payments/:path*',
    ]
}
