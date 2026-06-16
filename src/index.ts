#!/usr/bin/env node
/**
 * giftcardshop MCP server.
 *
 * Exposes the giftcardshop catalog and checkout to AI agents over MCP:
 * browse brands/products, then create an order that returns a Lightning
 * invoice. No account, no KYC - the agent pays the invoice and receives a
 * single-view reveal link with the code.
 *
 * Read tools call the public /v1 API and pass JSON through verbatim.
 * create_order is HMAC-signed and needs GCS_INTERNAL_SECRET; without it the
 * read tools still work and create_order reports it is not configured.
 *
 * Run: GCS_INTERNAL_SECRET=... npx @giftcardshop/mcp   (stdio transport)
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';

import { GcsApi } from './api.js';
import { loadConfig } from './config.js';

const cfg = loadConfig();
const api = new GcsApi(cfg.apiBase, cfg.internalSecret);

const server = new McpServer({ name: 'giftcardshop', version: '0.1.0' });

/** Wrap a value as a text tool-result; serialize objects as JSON. */
function ok(value: unknown) {
    const text = typeof value === 'string' ? value : JSON.stringify(value, null, 2);
    return { content: [{ type: 'text' as const, text }] };
}
function fail(message: string) {
    return { content: [{ type: 'text' as const, text: message }], isError: true };
}

/** Build a query string from defined params only. */
function qs(params: Record<string, string | number | undefined>): string {
    const u = new URLSearchParams();
    for (const [k, v] of Object.entries(params)) {
        if (v !== undefined && v !== '') u.set(k, String(v));
    }
    const s = u.toString();
    return s ? `?${s}` : '';
}

server.registerTool(
    'list_brands',
    {
        title: 'List brands',
        description: 'List gift-card brands in the giftcardshop catalog. Optionally filter by country and paginate.',
        inputSchema: {
            country: z.string().length(2).optional().describe('ISO 3166-1 alpha-2 country code, e.g. US'),
            limit: z.number().int().min(1).max(100).optional(),
            offset: z.number().int().min(0).optional(),
        },
    },
    async ({ country, limit, offset }) => {
        try { return ok(await api.getJson('/v1/brands' + qs({ country, limit, offset }))); }
        catch (e) { return fail(String(e instanceof Error ? e.message : e)); }
    },
);

server.registerTool(
    'search_products',
    {
        title: 'Search products',
        description: 'Search/list purchasable products. Filter by free-text query, brand slug, country, or category.',
        inputSchema: {
            q: z.string().optional().describe('free-text search, e.g. "amazon"'),
            brand: z.string().optional().describe('brand slug'),
            country: z.string().length(2).optional(),
            category: z.string().optional(),
            limit: z.number().int().min(1).max(100).optional(),
        },
    },
    async ({ q, brand, country, category, limit }) => {
        try { return ok(await api.getJson('/v1/products' + qs({ q, brand, country, category, limit }))); }
        catch (e) { return fail(String(e instanceof Error ? e.message : e)); }
    },
);

server.registerTool(
    'get_product',
    {
        title: 'Get product',
        description: 'Get one product by id, including its denominations/variants (the variantId + amount needed for create_order).',
        inputSchema: { id: z.string().min(1).describe('giftcardshop product id') },
    },
    async ({ id }) => {
        try { return ok(await api.getJson('/v1/products/' + encodeURIComponent(id))); }
        catch (e) { return fail(String(e instanceof Error ? e.message : e)); }
    },
);

server.registerTool(
    'get_order_status',
    {
        title: 'Get order status',
        description: 'Check an order: payment state and whether the reveal link (the code) is available yet.',
        inputSchema: { orderId: z.string().min(1) },
    },
    async ({ orderId }) => {
        try { return ok(await api.getJson('/v1/orders/' + encodeURIComponent(orderId))); }
        catch (e) { return fail(String(e instanceof Error ? e.message : e)); }
    },
);

server.registerTool(
    'create_order',
    {
        title: 'Create order',
        description: 'Create an order and get a Lightning invoice to pay. After payment, poll get_order_status for the reveal link. Needs the variantId from get_product.',
        inputSchema: {
            productId: z.string().min(1),
            variantId: z.string().min(1),
            amount: z.string().min(1).describe('face value as a decimal string, e.g. "50"'),
            currency: z.string().length(3).describe('ISO 4217, e.g. EUR'),
            idempotencyKey: z.string().min(8).describe('unique key so a retry never double-charges'),
            email: z.string().email().optional().describe('optional: also send the reveal link here'),
        },
    },
    async (input) => {
        if (!api.createOrderEnabled) {
            return fail('create_order is not configured on this server (GCS_INTERNAL_SECRET missing).');
        }
        try { return ok(await api.createOrder(input)); }
        catch (e) { return fail(String(e instanceof Error ? e.message : e)); }
    },
);

async function main(): Promise<void> {
    const transport = new StdioServerTransport();
    await server.connect(transport);
    // stderr is safe; stdout is the MCP transport.
    process.stderr.write(`giftcardshop MCP server ready (api=${cfg.apiBase}, create_order=${api.createOrderEnabled ? 'on' : 'off'})\n`);
}

main().catch((err) => {
    process.stderr.write(`fatal: ${err instanceof Error ? err.message : String(err)}\n`);
    process.exit(1);
});
