/**
 * Locks the inlined signer to the server's HMAC scheme. If this drifts,
 * POST /internal/agent-orders will reject every signature, so the test
 * verifies the header shape and recomputes the MAC by an independent path
 * (no hand-written hex to get wrong).
 */
import { strict as assert } from 'node:assert';
import { createHmac } from 'node:crypto';
import { test } from 'node:test';

import { signRequest } from './internal-hmac.js';

const BODY = '{"productId":"prd_1","variantId":"pv_1","amount":"50","currency":"EUR","idempotencyKey":"agent-key-0001"}';
const SECRET = 'a'.repeat(64);
const TS = 1_700_000_000;

test('signRequest: header shape is t=<int>,v1=<64-hex>', () => {
    const { signature, timestamp } = signRequest(BODY, SECRET, TS);
    assert.equal(timestamp, TS);
    assert.match(signature, /^t=1700000000,v1=[0-9a-f]{64}$/);
});

test('signRequest: v1 is HMAC-SHA256(secret, `${ts}.${body}`) - matches an independent recompute', () => {
    const { signature } = signRequest(BODY, SECRET, TS);
    const v1 = signature.split('v1=')[1];
    const expected = createHmac('sha256', SECRET).update(`${TS}.${BODY}`).digest('hex');
    assert.equal(v1, expected);
});

test('signRequest: deterministic for the same inputs', () => {
    assert.equal(signRequest(BODY, SECRET, TS).signature, signRequest(BODY, SECRET, TS).signature);
});
