export function imageSources(src: string, proxy = false): string[] {
    const original = src.startsWith('//') ? `https:${src}` : src;
    if (!/^https?:\/\//i.test(original)) return [original];
    if (proxy) return [`https://images.weserv.nl/?url=${encodeURIComponent(original)}`];

    const mirror = original.replace(/^https?:\/\/(s3?\.anixmirai\.com)\//i, 'https://mirror-$1/');
    return mirror === original ? [original] : [mirror, original];
}
