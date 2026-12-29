import type { NextConfig } from 'next'

import { HTML_ONLY_CRAWLER_UA_RE } from './lib/crawlers'
import { buildCSP, SECURITY_HEADERS } from './lib/http/securityHeaders'
import { PHOTO_WIDTHS } from './lib/storage/photoSizes'

const [THUMBNAIL_WIDTH, ...SCREEN_WIDTHS] = PHOTO_WIDTHS

const nextConfig: NextConfig = {
    env: {
        LOCAL_IMAGE_ORIGIN: process.env.VERCEL_ENV === 'production' ? 'https://contcave.com' : '',
    },
    serverExternalPackages: ['jsdom', 'isomorphic-dompurify'],
    htmlLimitedBots: HTML_ONLY_CRAWLER_UA_RE,
    allowedDevOrigins: ['192.168.1.*', 'admin.localhost', '*.localhost'],
    images: {
        loader: 'custom',
        loaderFile: './lib/cloudflare-image-loader.ts',
        deviceSizes: SCREEN_WIDTHS,
        imageSizes: [THUMBNAIL_WIDTH]
    },
    compress: true,
    poweredByHeader: false,
    reactStrictMode: true,
    async redirects() {
        return [
            { source: '/dashboard/referral', destination: '/dashboard/profile', permanent: false },
            { source: '/home', destination: '/studios', permanent: true },
            { source: '/listings', destination: '/studios', permanent: true },
            { source: '/listings/:listingId', destination: '/studio/:listingId', permanent: true },
        ];
    },
    async headers() {
        return [
            {
                source: '/(.*)',
                headers: [
                    ...Object.entries(SECURITY_HEADERS).map(([key, value]) => ({ key, value })),
                    { key: 'Content-Security-Policy', value: buildCSP() },
                ],
            },
        ];
    },
}

export default nextConfig
