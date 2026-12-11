'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { createInvoiceSender } = require('./invoice_send');
const { createStore, createService } = require('./invoice_server');

const config = {
    SOLAPI_API_KEY: 'test-key', SOLAPI_API_SECRET: 'test-secret',
    SOLAPI_PF_ID: 'test-channel', SOLAPI_TEMPLATE_ID: 'test-template',
    FLOW_API_KEY: 'flow-key', FLOW_API_ID: 'user@example.test', ROOM_SRNO: '123',
};
const invoices = [
    { number: '12345678901', recipient: 'First', phone: '010-1234-5678', address: 'Road' },
    { number: '12345678902', recipient: 'Second', phone: '010-1234-5679', address: 'Road' },
];

test('submits each selected invoice with the approved template variables and no SMS fallback', async () => {
    const requests = [];
    const sender = createInvoiceSender(config, async (url, options) => {
        requests.push({ url, options, body: JSON.parse(options.body) });
        return { ok: true, status: 200, json: async () => ({
            groupInfo: { count: { total: 1, registeredSuccess: 1, registeredFailed: 0 } }, failedMessageList: [],
        }) };
    });
    const result = await sender.kakao(invoices);
    assert.deepEqual(result.results.map(item => item.status), ['accepted', 'accepted']);
    assert.equal(requests[0].url, 'https://api.solapi.com/messages/v4/send-many/detail');
    assert.deepEqual(requests[0].body.messages[0], {
        to: '01012345678',
        kakaoOptions: { pfId: 'test-channel', templateId: 'test-template', disableSms: true,
            variables: { '#{수령인명}': 'First', '#{택배사}': '로젠', '#{송장번호}': '12345678901' } },
    });
    const auth = requests[0].options.headers.Authorization;
    const parts = auth.match(/^HMAC-SHA256 apiKey=test-key, date=(.+), salt=([0-9a-f]+), signature=([0-9a-f]+)$/);
    assert.ok(parts);
    assert.equal(parts[3], crypto.createHmac('sha256', 'test-secret').update(parts[1] + parts[2]).digest('hex'));
});

test('sends invoices individually and spaces only matching recipient groups', async () => {
    const calls = [];
    const changes = [];
    const waits = [];
    let time = 0;
    const sender = createInvoiceSender(config, async (url, options) => {
        calls.push({ time, message: JSON.parse(options.body).messages[0] });
        return { ok: true, status: 200, json: async () => ({
            groupInfo: { count: { total: 1, registeredSuccess: 1, registeredFailed: 0 } }, failedMessageList: [],
        }) };
    }, { now: () => time, wait: async ms => { waits.push(ms); time += ms; } });
    const selected = [
        invoices[0],
        { ...invoices[0], number: '12345678903', phone: '01012345678', address: ' Road  ' },
        { ...invoices[0], number: '12345678904', address: 'Other road' },
        { ...invoices[0], number: '12345678905', recipient: 'Other' },
        { ...invoices[0], number: '12345678906', phone: '01012345678' },
    ];
    const result = await sender.kakao(selected, {
        start: numbers => changes.push(['pending', ...numbers]),
        result: (numbers, status) => changes.push([status, ...numbers]),
    });
    assert.deepEqual(calls.map(call => call.time), [0, 0, 0, 60000, 120000]);
    assert.deepEqual(calls.map(call => call.message.kakaoOptions.variables['#{송장번호}']),
        ['12345678901', '12345678904', '12345678905', '12345678903', '12345678906']);
    assert.deepEqual(waits, [60000, 60000]);
    assert.deepEqual(changes.slice(0, 2), [['pending', '12345678901'], ['accepted', '12345678901']]);
    assert.deepEqual(result.results.map(item => item.number).sort(), selected.map(item => item.number).sort());
});

test('waits a full minute before sending another invoice to the same recipient', async t => {
    t.mock.timers.enable({ apis: ['setTimeout'] });
    let time = 0;
    const calls = [];
    const sender = createInvoiceSender(config, async () => {
        calls.push(time);
        return { ok: true, status: 200, json: async () => ({
            groupInfo: { count: { total: 1, registeredSuccess: 1, registeredFailed: 0 } }, failedMessageList: [],
        }) };
    }, { now: () => time });
    const run = sender.kakao([invoices[0], { ...invoices[0], number: '12345678903' }]);
    await new Promise(resolve => setImmediate(resolve));
    assert.deepEqual(calls, [0]);
    time = 59999;
    t.mock.timers.tick(59999);
    await Promise.resolve();
    assert.deepEqual(calls, [0]);
    time = 60000;
    t.mock.timers.tick(1);
    await run;
    assert.deepEqual(calls, [0, 60000]);
});

test('preserves the interval after rejected and uncertain requests', async () => {
    let time = 0;
    const calls = [];
    const sender = createInvoiceSender(config, async () => {
        calls.push(time);
        if (calls.length === 1) return { ok: false, status: 400, json: async () => ({}) };
        if (calls.length === 2) throw new Error('network error');
        return { ok: true, status: 200, json: async () => ({
            groupInfo: { count: { total: 1, registeredSuccess: 1, registeredFailed: 0 } }, failedMessageList: [],
        }) };
    }, { now: () => time, wait: async ms => { time += ms; } });
    const result = await sender.kakao([
        invoices[0],
        { ...invoices[0], number: '12345678903' },
        { ...invoices[0], number: '12345678904' },
    ]);
    assert.deepEqual(calls, [0, 60000, 120000]);
    assert.deepEqual(result.results.map(item => item.status), ['failed', 'unknown', 'accepted']);
});

test('reports individual rejection and uncertain results without retrying', async () => {
    let calls = 0;
    const sender = createInvoiceSender(config, async () => {
        calls++;
        if (calls === 1) return { ok: true, status: 200, json: async () => ({
            groupInfo: { count: { total: 1, registeredSuccess: 0, registeredFailed: 1 } }, failedMessageList: [{}],
        }) };
        throw new Error('timeout');
    });
    const result = await sender.kakao(invoices);
    assert.deepEqual(result.results.map(item => item.status), ['failed', 'unknown']);
    assert.equal(calls, 2);
});

test('validates all phone numbers and configuration before making any calls', async () => {
    let calls = 0;
    const sender = createInvoiceSender(config, async () => { calls++; });
    await assert.rejects(sender.kakao([invoices[0], { ...invoices[1], phone: '010-****' }]), /연락처/);
    await assert.rejects(createInvoiceSender({ ...config, SOLAPI_API_KEY: '123' }).kakao(invoices), /SOLAPI_API_KEY/);
    assert.equal(calls, 0);
});

test('sends one Flow message containing only selected names and invoice numbers', async () => {
    const sender = createInvoiceSender(config, async (url, options) => {
        assert.equal(url, 'https://api.flow.team/v1/chats/123/messages');
        assert.equal(options.headers['x-flow-api-key'], 'flow-key');
        assert.deepEqual(JSON.parse(options.body), {
            registerId: 'user@example.test',
            contents: 'First\n로젠 12345678901\n\nSecond\n로젠 12345678902',
        });
        return { ok: true, status: 200, json: async () => ({ response: { success: true, data: { messageId: '456' } } }) };
    });
    assert.equal((await sender.flow(invoices)).status, 'sent');
});

test('trash and send history survive reopening without deleting invoice records', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'invoice-store-test-'));
    const filename = path.join(dir, 'test.sqlite');
    const old = new DatabaseSync(filename);
    old.exec(`CREATE TABLE invoices (
        number TEXT PRIMARY KEY, recipient TEXT NOT NULL, phone TEXT NOT NULL,
        address TEXT NOT NULL, report_date TEXT NOT NULL,
        collected_at TEXT NOT NULL DEFAULT (datetime('now'))
    )`);
    old.prepare('INSERT INTO invoices(number, recipient, phone, address, report_date) VALUES (?, ?, ?, ?, ?)')
        .run(invoices[0].number, invoices[0].recipient, invoices[0].phone, invoices[0].address, '2026-12-10');
    old.close();
    let store = createStore(filename);
    try {
        for (const invoice of invoices) store.save(invoice, '2026-12-10');
        store.move([invoices[0].number], true);
        store.beginSend([invoices[0].number], 'kakao');
        store.finishSend([invoices[0].number], 'kakao', 'accepted');
        store.beginSend([invoices[0].number], 'kakao');
        store.finishSend([invoices[0].number], 'kakao', 'failed');
        store.beginSend([invoices[1].number], 'flow');
        store.finishSend([invoices[1].number], 'flow', 'unknown');
        store.beginSend([invoices[1].number], 'flow');
        store.finishSend([invoices[1].number], 'flow', 'failed');
        store.close();
        store = createStore(filename);
        assert.equal(store.has(invoices[0].number), true);
        assert.equal(store.list().length, 1);
        assert.equal(store.list(true)[0].kakao_sent, 1);
        assert.equal(store.list(true)[0].kakao_status, 'failed');
        assert.equal(store.requiresConfirmation([invoices[0].number], 'kakao'), true);
        assert.equal(store.requiresConfirmation([invoices[1].number], 'flow'), true);
        assert.equal(store.list()[0].flow_uncertain, 1);
        assert.equal(store.list()[0].flow_status, 'failed');
        assert.equal(store.find(invoices[0].number), undefined);
        store.move([invoices[0].number], false);
        assert.equal(store.list().length, 2);
        assert.equal(store.list(true).length, 0);
        assert.throws(() => store.move([invoices[0].number, '99999999999'], true), /변경/);
        assert.equal(store.list().length, 2);
    } finally {
        store.close();
        fs.unlinkSync(filename);
        fs.rmdirSync(dir);
    }
});

test('send endpoints reject cross-origin, unknown, duplicate and concurrent selections', async () => {
    const store = createStore(':memory:');
    for (const invoice of invoices) store.save({ ...invoice, address: 'Road' }, '2026-12-10');
    let finish;
    let received;
    const sender = {
        async kakao(selected, callbacks) {
            received = { selected };
            callbacks.start(selected.map(invoice => invoice.number));
            return new Promise(resolve => { finish = result => {
                callbacks.result(selected.map(invoice => invoice.number), result.results[0].status);
                resolve(result);
            }; });
        },
        async flow(selected, callbacks) {
            received = selected;
            callbacks.start(selected.map(invoice => invoice.number));
            callbacks.result(selected.map(invoice => invoice.number), 'sent');
            return { status: 'sent' };
        },
    };
    const service = createService(store, { async close() {} }, sender);
    await new Promise(resolve => service.server.listen(0, '127.0.0.1', resolve));
    const port = service.server.address().port;
    function request(channel, data, origin = 'http://127.0.0.1:3219') {
        return new Promise((resolve, reject) => {
            const req = http.request({
                hostname: '127.0.0.1', port, path: channel === 'trash' || channel === 'restore' ? `/api/${channel}` : `/api/send/${channel}`, method: 'POST',
                headers: { Host: '127.0.0.1:3219', Origin: origin, 'Content-Type': 'application/json' },
            }, res => {
                let body = '';
                res.setEncoding('utf8');
                res.on('data', chunk => { body += chunk; });
                res.on('end', () => resolve({ status: res.statusCode, data: JSON.parse(body) }));
            });
            req.on('error', reject);
            req.end(JSON.stringify(data));
        });
    }
    try {
        const valid = { numbers: [invoices[0].number], carrier: 'CJ대한통운' };
        assert.equal((await request('kakao', valid, 'http://other.example')).status, 403);
        assert.equal((await request('kakao', { numbers: [invoices[0].number, invoices[0].number] })).status, 400);
        assert.equal((await request('kakao', { numbers: ['99999999999'] })).status, 400);
        const first = request('kakao', valid);
        while (!finish) await new Promise(resolve => setImmediate(resolve));
        assert.equal((await request('kakao', valid)).status, 409);
        assert.equal((await request('trash', valid)).status, 409);
        assert.deepEqual({ ...received, selected: received.selected.map(invoice => ({ ...invoice })) }, { selected: [invoices[0]] });
        finish({ results: [{ number: invoices[0].number, status: 'accepted' }] });
        finish = undefined;
        assert.equal((await first).status, 200);
        assert.equal(store.list().find(invoice => invoice.number === invoices[0].number).kakao_status, 'accepted');
        assert.equal((await request('kakao', valid)).status, 400);
        assert.equal((await request('flow', { numbers: [invoices[1].number], recipient: 'forged' })).status, 200);
        assert.deepEqual(received.map(invoice => ({ ...invoice })), [invoices[1]]);
        assert.equal((await request('flow', { numbers: [invoices[1].number] })).status, 400);
        assert.equal((await request('flow', { numbers: [invoices[1].number], confirmResend: true })).status, 200);
        assert.equal((await request('trash', valid, 'http://other.example')).status, 403);
        assert.equal((await request('trash', valid)).status, 200);
        assert.equal(store.has(invoices[0].number), true);
        assert.equal(store.list(true).length, 1);
        assert.equal((await request('flow', { numbers: [invoices[0].number] })).status, 400);
        assert.equal((await request('restore', valid)).status, 200);
        assert.equal(store.list(true).length, 0);
    } finally {
        if (finish) finish({ results: [{ status: 'unknown' }] });
        await new Promise(resolve => service.server.close(resolve));
        await service.close();
    }
});
