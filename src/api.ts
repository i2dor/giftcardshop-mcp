/**
 * Thin client over the giftcardshop API.
 *
 * Read calls hit the PUBLIC /v1 endpoints and pass the JSON straight back
 * to the agent (no field modelling - the catalog shape can evolve without
 * touching the MCP layer).
 *
 * create_order hits an internal, HMAC-signed endpoint that mints a
 * Lightning invoice and delivers the code as a single-view reveal link
 * (no Nostr npub, unlike /internal/nostr-orders; no partner account,
 * unlike /v1/partner/orders). That endpoint - POST /internal/agent-orders
 * - is the one server-side piece still to build; the client contract here
 * is the spec for it.
 */
import { signRequest } from './internal-hmac.js';

export interface CreateOrderInput {
    productId: string;
    variantId: string;
    amount: string;
    currency: string;
    idempotencyKey: string;
    /** Optional: deliver a copy of the reveal link here too. */
    email?: string;
}

export interface CreateOrderResult {
    orderId: string;
    invoiceId: string;
    invoiceUrl: string;
    expiresAt: string;
    total: string;
    currency: string;
    bolt11?: string;
    sats?: number;
}

export class GcsApi {
    constructor(
        private readonly apiBase: string,
        private readonly internalSecret: string,
        private readonly fetchImpl: typeof fetch = fetch,
    ) {}

    /** GET a public /v1 path and return the parsed JSON verbatim. */
    async getJson(path: string): Promise<unknown> {
        const url = this.apiBase + path;
        const res = await this.fetchImpl(url, { headers: { accept: 'application/json' } });
        const raw = await res.text();
        let body: unknown;
        try { body = raw.length ? JSON.parse(raw) : {}; }
        catch { throw new Error(`non-JSON response from ${path} (status ${res.status})`); }
        if (!res.ok) {
            throw new Error(`API ${res.status} for ${path}: ${typeof body === 'object' ? JSON.stringify(body) : raw.slice(0, 200)}`);
        }
        return body;
    }

    get createOrderEnabled(): boolean { return this.internalSecret !== ''; }

    /** Create an order and return its Lightning invoice. Signs the exact
     *  body bytes with the shared HMAC secret (same scheme as the bot). */
    async createOrder(input: CreateOrderInput): Promise<CreateOrderResult> {
        if (!this.createOrderEnabled) {
            throw new Error('create_order is not configured (set GCS_INTERNAL_SECRET)');
        }
        const url = this.apiBase + '/internal/agent-orders';
        const body = JSON.stringify(input);
        const { signature } = signRequest(body, this.internalSecret);

        const res = await this.fetchImpl(url, {
            method: 'POST',
            headers: { 'content-type': 'application/json', 'x-internal-sig': signature },
            body,
        });
        const raw = await res.text();
        let parsed: unknown;
        try { parsed = raw.length ? JSON.parse(raw) : {}; }
        catch { throw new Error(`non-JSON response from agent-orders (status ${res.status})`); }

        if (!res.ok) {
            const code = extractErrorCode(parsed);
            throw new Error(`agent-orders ${res.status}${code ? ` (${code})` : ''}`);
        }
        const data = (parsed as { data?: CreateOrderResult }).data;
        if (!data || typeof data.orderId !== 'string') {
            throw new Error('agent-orders response missing data.orderId');
        }
        return data;
    }
}

function extractErrorCode(parsed: unknown): string {
    if (parsed && typeof parsed === 'object' && 'error' in parsed) {
        const e = (parsed as { error: unknown }).error;
        if (typeof e === 'string') return e;
        if (e && typeof e === 'object' && 'code' in e) return String((e as { code: unknown }).code);
    }
    return '';
}
