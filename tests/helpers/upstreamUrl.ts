export function upstreamUrl(url: URL | string): string {
    const request = new URL(url);
    if (request.pathname === '/corsproxy' || request.pathname === '/agentproxy') {
        return request.searchParams.get('url') ?? request.href;
    }
    return request.href;
}
