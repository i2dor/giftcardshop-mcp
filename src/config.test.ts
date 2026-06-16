import { strict as assert } from 'node:assert';
import { test } from 'node:test';

import { loadConfig } from './config.js';

test('loadConfig: defaults to the public API base and disabled create_order', () => {
    const c = loadConfig({} as NodeJS.ProcessEnv);
    assert.equal(c.apiBase, 'https://api.giftcardshop.org');
    assert.equal(c.internalSecret, '');
});

test('loadConfig: strips a trailing slash from the API base', () => {
    const c = loadConfig({ GCS_API_BASE: 'https://api.example.org/' } as NodeJS.ProcessEnv);
    assert.equal(c.apiBase, 'https://api.example.org');
});

test('loadConfig: trims the internal secret (whitespace disables it)', () => {
    assert.equal(loadConfig({ GCS_INTERNAL_SECRET: '  ' } as NodeJS.ProcessEnv).internalSecret, '');
    assert.equal(loadConfig({ GCS_INTERNAL_SECRET: ' abc ' } as NodeJS.ProcessEnv).internalSecret, 'abc');
});
