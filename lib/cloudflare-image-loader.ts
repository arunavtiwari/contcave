import type { ImageLoaderProps } from 'next/image';

const ASSET_ORIGIN = 'https://assets.contcave.com';
const GOOGLE_USER_CONTENT_PREFIX = 'https://lh3.googleusercontent.com/';
const RESIZABLE_LOCAL_IMAGE = /^\/(?!\/).+\.(?:png|jpe?g|webp)$/i;

function getGoogleSizedImageUrl(src: string, width: number): string {
    const cleanSrc = src.split('?')[0];
    return cleanSrc.replace(/=s\d+(?:-c)?$/, `=s${width}-c`);
}

function resizedByCloudflare(origin: string, path: string, width: number, quality = 75): string {
    const params = [
        `width=${width}`,
        `quality=${quality}`,
        'format=auto',
        'fit=cover',
        'onerror=redirect',
    ].join(',');

    return `${origin}/cdn-cgi/image/${params}/${path}`;
}

export default function cloudflareImageLoader({ src, width, quality }: ImageLoaderProps): string {
    if (src.startsWith(`${ASSET_ORIGIN}/`)) {
        return resizedByCloudflare(ASSET_ORIGIN, src.slice(ASSET_ORIGIN.length + 1), width, quality);
    }

    const localOrigin = process.env.LOCAL_IMAGE_ORIGIN;
    if (localOrigin && RESIZABLE_LOCAL_IMAGE.test(src)) {
        return resizedByCloudflare(localOrigin, src.slice(1), width, quality);
    }

    if (src.startsWith(GOOGLE_USER_CONTENT_PREFIX)) {
        return getGoogleSizedImageUrl(src, width);
    }

    const separator = src.includes('?') ? '&' : '?';
    return `${src}${separator}w=${width}&q=${quality || 75}`;
}
