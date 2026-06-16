/**
 * Runtime config for the MCP server. Read tools need only the public API
 * base. create_order additionally needs the shared internal HMAC secret;
 * if it is absent the read tools still work and create_order returns a
 * clear "not configured" error rather than a broken request.
 */
export interface Config {
    /** Public giftcardshop API base, no trailing slash. */
    apiBase: string;
    /** Shared 64-hex HMAC secret for the internal agent-order endpoint.
     *  Empty string disables create_order. */
    internalSecret: string;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
    const apiBase = (env.GCS_API_BASE ?? 'https://api.giftcardshop.org').replace(/\/$/, '');
    const internalSecret = (env.GCS_INTERNAL_SECRET ?? '').trim();
    return { apiBase, internalSecret };
}
