const ADMIN_LABEL = 'admin'
const HOST_SUFFIXES_WITHOUT_ADMIN = ['.vercel.app']

const labelsOf = (hostname: string) => (hostname.split(':')[0] ?? '').toLowerCase().split('.')

const adminLabelIndex = (labels: string[]) => labels.slice(0, -1).indexOf(ADMIN_LABEL)

export function isAdminDomainHost(hostname: string): boolean {
    return adminLabelIndex(labelsOf(hostname)) !== -1
}

export function publicHostname(hostname: string): string {
    const index = adminLabelIndex(labelsOf(hostname))
    return index === -1 ? hostname : hostname.split('.').filter((_, position) => position !== index).join('.')
}

export function adminHostname(hostname: string): string | null {
    if (isAdminDomainHost(hostname)) return hostname
    const labels = labelsOf(hostname)
    if (labels[0] === 'www') labels.shift()
    if (HOST_SUFFIXES_WITHOUT_ADMIN.some((suffix) => `.${labels.join('.')}`.endsWith(suffix))) return null
    labels.splice(labels[0] === 'staging' && labels.length > 2 ? 1 : 0, 0, ADMIN_LABEL)
    return labels.join('.')
}

export function adminOrigin(publicOrigin: string): string | null {
    const url = new URL(publicOrigin)
    const hostname = adminHostname(url.hostname)
    if (!hostname) return null
    url.hostname = hostname
    return url.origin
}
