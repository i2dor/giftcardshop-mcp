/**
 * Request signing for POST /internal/agent-orders.
 *
 * This is a self-contained copy of the signer half of giftcardshop's
 * internal HMAC scheme (the server side lives in @giftcardshop/shared
 * `internal-hmac.ts` and verifies with `verifyRequest`). It is inlined
 * here so the published npm package has no workspace dependency and
 * `npx @giftcardshop/mcp` works for anyone.
 *
 * The scheme MUST stay byte-for-byte in lockstep with the server:
 *   Header:  x-internal-sig: t=<unix-secs>,v1=<hex-hmac>
 *   MAC:     HMAC-SHA256(secret, `${ts}.${rawBody}`)
 * The verifier hashes the exact bytes sent, so the signer must sign the
 * exact bytes posted (no JSON reparse between signing and sending).
 */
import { createHmac } from 'node:crypto';

export interface SignedHeaders {
    /** Value for the `x-internal-sig` header. */
    signature: string;
    /** Timestamp the signature was minted at (Unix seconds). */
    timestamp: number;
}

/** Sign `body` with `secret`; returns the header value to send. */
export function signRequest(
    body: string,
    secret: string,
    nowSec: number = Math.floor(Date.now() / 1000),
): SignedHeaders {
    const ts = nowSec;
    const mac = createHmac('sha256', secret).update(`${ts}.${body}`).digest('hex');
    return { signature: `t=${ts},v1=${mac}`, timestamp: ts };
}
