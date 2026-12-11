'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const { chromium } = require('playwright');
const { queryReport, readInvoiceNumbers, readInvoiceDetail, todayInSeoul } = require('./invoice_collector');
const { createStore, createService } = require('./invoice_server');
const { createInvoiceSender } = require('./invoice_send');

const READY = { apiVersion: 2, sending: { kakao: false, flow: false } };

function dashboardAsset(route) {
    const script = new URL(route.request().url()).pathname === '/invoice_flow_format.js';
    const filename = script ? 'invoice_flow_format.js' : 'invoice_dashboard.html';
    return route.fulfill({
        contentType: script ? 'text/javascript; charset=utf-8' : 'text/html; charset=utf-8',
        body: fs.readFileSync(path.join(__dirname, filename), 'utf8'),
    });
}

async function fixture(fn, { masked = false, footer = '[2 / 2]', responseRows = [{ slipNo: '123-4567-8901' }, { slipNo: '123-4567-8902' }] } = {}) {
    const browser = await chromium.launch({ channel: 'chrome', headless: true });
    try {
        const page = await browser.newPage();
        await page.context().route('https://logis.ilogen.com/**', async route => {
            const url = new URL(route.request().url());
            if (url.pathname === '/other') return route.fulfill({ json: { success: true } });
            if (url.pathname === '/ldm01f0029/getOrdRslt') return route.fulfill({ json: responseRows });
            if (url.pathname === '/ltk01f-tracking/ltk01f0001.html') {
                return route.fulfill({ contentType: 'text/html; charset=utf-8', body: `
                    <input id="trackingInput" value="${url.searchParams.get('number')}">
                    <input id="rcvCustNm" value="Test recipient">
                    <input id="rcvTelno" value="${masked ? '010-****' : '01012345678'}"><input id="rcvCellNo">
                    <input id="rcvAddr" value="Test road 1"><input id="rcvNAddr" value="Unit 2">
                ` });
            }
            return route.fulfill({ contentType: 'text/html; charset=utf-8', body: `
                <input id="searchFromToDate" value="2026-12-10 ~ 2026-12-10">
                <button onclick="search()">조회(F2)</button>
                <table id="ldm01f0029_sheet1"><tbody>
                  <tr class="IBDataRow"><td class="HideCol1slipNo" ondblclick="window.open('/ltk01f-tracking/ltk01f0001.html?number=123-4567-8901')">123-4567-8901</td></tr>
                  <tr class="IBDataRow"><td class="HideCol1slipNo" ondblclick="window.open('/ltk01f-tracking/ltk01f0001.html?number=123-4567-8902')">123-4567-8902</td></tr>
                  <tr><td id="count">${footer}</td></tr>
                </tbody></table>
                <script>
                  const tbody = document.querySelector('#ldm01f0029_sheet1 tbody');
                  const rows = tbody.innerHTML;
                  async function search() {
                    tbody.innerHTML = '<tr><td>[0 / 0]</td></tr>';
                    await fetch('/other', { method: 'POST' });
                    await fetch('/ldm01f0029/getOrdRslt', { method: 'POST' });
                    setTimeout(() => { tbody.innerHTML = rows; }, 800);
                  }
                </script>
            ` });
        });
        await page.goto('https://logis.ilogen.com/report');
        await fn(page);
    } finally {
        await browser.close();
    }
}

test('queries the day and reads the matching detail popup', async () => {
    await fixture(async page => {
        const frame = page.mainFrame();
        const numbers = await queryReport(page, frame, '2026-12-10');
        assert.deepEqual(numbers, ['12345678901', '12345678902']);
        assert.deepEqual(await readInvoiceDetail(page, frame, numbers[0]), {
            number: numbers[0], recipient: 'Test recipient', phone: '01012345678', address: 'Test road 1 Unit 2',
        });
    });
});

test('rejects an invalid order-results response', async () => {
    await fixture(async page => {
        await assert.rejects(queryReport(page, page.mainFrame(), '2026-12-10'), /조회 응답/);
    }, { responseRows: { error: 'failed' } });
});

test('accepts a matching response when the footer shows a selected row instead of the row count', async () => {
    await fixture(async page => {
        assert.deepEqual(await queryReport(page, page.mainFrame(), '2026-12-10'), ['12345678901', '12345678902']);
    }, { footer: '[1 / 2]' });
});

test('refuses incomplete or duplicate report rows instead of silently missing invoices', async () => {
    await fixture(async page => {
        const expected = ['12345678901', '12345678902', '12345678903'];
        await assert.rejects(readInvoiceNumbers(page.mainFrame(), expected), /전체 행/);
        await page.locator('td.HideCol1slipNo').nth(1).evaluate(el => { el.textContent = '123-4567-8901'; });
        await assert.rejects(readInvoiceNumbers(page.mainFrame(), expected), /중복/);
    });
});

test('requires a completed empty result and rejects a different invoice list', async () => {
    await fixture(async page => {
        const frame = page.mainFrame();
        await assert.rejects(readInvoiceNumbers(frame, ['12345678901', '12345678903']), /전체 행/);
        await page.locator('tr.IBDataRow').evaluateAll(rows => rows.forEach(row => row.remove()));
        await assert.rejects(readInvoiceNumbers(frame, []), /전체 행/);
        await page.locator('#count').evaluate(el => { el.textContent = '[0 / 0]'; });
        assert.deepEqual(await readInvoiceNumbers(frame, []), []);
    });
});

test('rejects masked recipient information', async () => {
    await fixture(async page => {
        await assert.rejects(readInvoiceDetail(page, page.mainFrame(), '12345678901'), /마스킹/);
    }, { masked: true });
});

test('stores an invoice only once and keeps the originally collected values', () => {
    const store = createStore(':memory:');
    try {
        const item = { number: '12345678901', recipient: 'First', phone: '123', address: 'Address' };
        assert.equal(store.has(item.number), false);
        assert.equal(store.save(item, '2026-12-10'), true);
        assert.equal(store.save({ ...item, recipient: 'Changed' }, '2026-12-11'), false);
        assert.equal(store.has(item.number), true);
        assert.equal(store.list()[0].recipient, 'First');
    } finally {
        store.close();
    }
});

test('service collects at startup and then every ten minutes', async t => {
    t.mock.timers.enable({ apis: ['setTimeout', 'Date'] });
    const store = createStore(':memory:');
    let runs = 0;
    const collector = { async collect() { runs++; return { checked: 0, saved: 0 }; }, async close() {} };
    const service = createService(store, collector);
    try {
        service.start();
        await Promise.resolve();
        assert.equal(runs, 1);
        t.mock.timers.tick(599999);
        await Promise.resolve();
        assert.equal(runs, 1);
        t.mock.timers.tick(1);
        await Promise.resolve();
        assert.equal(runs, 2);
    } finally {
        await service.close();
    }
});

test('service reports collection failures without changing saved data', async () => {
    const store = createStore(':memory:');
    const collector = { async collect() { throw new Error('test failure'); }, async close() {} };
    const service = createService(store, collector);
    try {
        await service.collect();
        assert.deepEqual(store.list(), []);
    } finally {
        await service.close();
    }
});

test('dashboard API returns saved invoices and rejects unexpected host headers', async () => {
    const store = createStore(':memory:');
    store.save({ number: '12345678901', recipient: 'Test', phone: '123', address: 'Test road' }, '2026-12-10');
    const service = createService(store, { async close() {} });
    await new Promise(resolve => service.server.listen(0, '127.0.0.1', resolve));
    try {
        const address = service.server.address();
        const request = (host, endpoint = '/api/invoices') => new Promise((resolve, reject) => {
            http.get({ hostname: '127.0.0.1', port: address.port, path: endpoint, headers: { Host: host } }, response => {
                let body = '';
                response.setEncoding('utf8');
                response.on('data', chunk => { body += chunk; });
                response.on('end', () => resolve({ status: response.statusCode, body }));
                response.on('error', reject);
            }).on('error', reject);
        });
        const response = await request('127.0.0.1:3219');
        assert.equal(response.status, 200);
        assert.equal(JSON.parse(response.body).invoices[0].number, '12345678901');
        assert.equal(JSON.parse(response.body).apiVersion, 2);
        const script = await request('127.0.0.1:3219', '/invoice_flow_format.js');
        assert.equal(script.status, 200);
        assert.match(script.body, /function formatInvoiceFlowMessage/);
        assert.equal((await request('192.168.0.55:3219')).status, 200);
        assert.equal((await request('untrusted.example')).status, 403);
    } finally {
        await new Promise(resolve => service.server.close(resolve));
        await service.close();
    }
});

test('Flow preview follows selection and exactly matches the message sent', async () => {
    const browser = await chromium.launch({ channel: 'chrome', headless: true });
    try {
        const page = await browser.newPage();
        await page.clock.install({ time: new Date('2026-12-10T03:00:00Z') });
        page.on('dialog', dialog => dialog.accept());
        const rows = [
            { number: '12345678901', recipient: 'First', phone: '010-1234-5678', address: 'Road', report_date: '2026-12-10' },
            { number: '12345678902', recipient: 'First', phone: '01012345678', address: ' Road ', report_date: '2026-12-10' },
            { number: '12345678903', recipient: 'Second', phone: '010-1234-5679', address: 'Road', report_date: '2026-12-10' },
            { number: '12345678904', recipient: 'First', phone: '01012345678', address: 'Other road', report_date: '2026-12-10' },
            { number: '12345678905', recipient: 'First', phone: '01012345679', address: 'Road', report_date: '2026-12-10' },
        ];
        let contents;
        const sender = createInvoiceSender({ FLOW_API_KEY: 'test', FLOW_API_ID: 'test@example.test', ROOM_SRNO: '456' },
            async (url, options) => {
                contents = JSON.parse(options.body).contents;
                return { ok: true, status: 200, json: async () => ({ response: { success: true, data: { messageId: '1' } } }) };
            });
        await page.route('http://127.0.0.1:3219/**', async route => {
            const pathname = new URL(route.request().url()).pathname;
            if (pathname === '/api/invoices') return route.fulfill({ json: { ...READY, running: false, status: '대기 중', nextAt: null, invoices: rows, trash: [] } });
            if (pathname === '/api/send/flow') {
                const { numbers } = route.request().postDataJSON();
                return route.fulfill({ json: await sender.flow(numbers.map(number => rows.find(row => row.number === number))) });
            }
            return dashboardAsset(route);
        });
        await page.goto('http://127.0.0.1:3219/');
        const preview = page.locator('#flow-preview');
        const content = page.locator('#flow-preview-content');
        assert.equal(await preview.isVisible(), false);
        const check = number => page.getByRole('checkbox', { name: `${number} 선택` });
        await check('12345678901').check();
        assert.equal(await content.textContent(), 'First\n로젠 12345678901');
        await check('12345678902').check();
        assert.equal(await content.textContent(), 'First\n로젠 12345678901\n로젠 12345678902');
        await check('12345678903').check();
        await check('12345678904').check();
        await check('12345678905').check();
        assert.equal(await content.textContent(), 'First\n로젠 12345678901\n로젠 12345678902\n\nSecond\n로젠 12345678903\n\nFirst\n로젠 12345678904\n\nFirst\n로젠 12345678905');
        await check('12345678901').uncheck();
        const expected = 'First\n로젠 12345678902\n\nSecond\n로젠 12345678903\n\nFirst\n로젠 12345678904\n\nFirst\n로젠 12345678905';
        assert.equal(await content.textContent(), expected);
        await page.getByRole('button', { name: 'Flow전송' }).click();
        await page.waitForFunction(() => document.getElementById('send-status').textContent.includes('Flow 채팅에 전송'));
        assert.equal(contents, expected);
        await page.locator('#search-term').fill('Second');
        assert.equal(await content.textContent(), 'Second\n로젠 12345678903');
        await page.locator('#search-term').fill('');
        await check('12345678903').uncheck();
        assert.equal(await preview.isVisible(), false);
    } finally {
        await browser.close();
    }
});

test('shows and locks controls while another dashboard is sending Kakao', async () => {
    const browser = await chromium.launch({ channel: 'chrome', headless: true });
    try {
        const page = await browser.newPage();
        await page.clock.install({ time: new Date('2026-12-10T03:00:00Z') });
        let sending = true;
        await page.route('http://127.0.0.1:3219/**', async route => {
            if (new URL(route.request().url()).pathname === '/api/invoices') return route.fulfill({ json: {
                ...READY, sending: { kakao: sending, flow: false }, running: false, status: '대기 중', nextAt: null, trash: [],
                invoices: [{ number: '12345678901', recipient: 'First', phone: '123', address: 'Road', report_date: '2026-12-10' }],
            } });
            return dashboardAsset(route);
        });
        await page.goto('http://127.0.0.1:3219/');
        const checkbox = page.getByRole('checkbox', { name: '12345678901 선택' });
        await checkbox.waitFor();
        assert.equal(await checkbox.isDisabled(), true);
        assert.equal(await page.locator('#kakao-progress').isVisible(), true);
        sending = false;
        await page.evaluate(() => refresh());
        assert.equal(await checkbox.isEnabled(), true);
        assert.equal(await page.locator('#kakao-progress').isVisible(), false);
    } finally {
        await browser.close();
    }
});

test('invoice selection survives refresh and both buttons send only selected invoices', async () => {
    const browser = await chromium.launch({ channel: 'chrome', headless: true });
    try {
        const page = await browser.newPage();
        await page.clock.install({ time: new Date('2026-12-10T03:00:00Z') });
        const requests = [];
        page.on('dialog', dialog => dialog.accept());
        await page.route('http://127.0.0.1:3219/**', async route => {
            const pathname = new URL(route.request().url()).pathname;
            if (pathname === '/api/invoices') {
                return route.fulfill({ json: { ...READY, running: false, status: '대기 중', nextAt: null, trash: [], invoices: [
                    { number: '12345678901', recipient: 'First', phone: '123', address: 'Road', report_date: '2026-12-10' },
                    { number: '12345678902', recipient: 'Second', phone: '123', address: 'Road', report_date: '2026-12-10' },
                ] } });
            }
            if (pathname.startsWith('/api/send/')) {
                requests.push({ path: pathname, body: route.request().postDataJSON() });
                if (pathname.endsWith('/kakao')) return route.fulfill({ json: { results: [{ number: '12345678901', status: 'accepted' }] } });
                return route.fulfill({ json: { status: 'sent', messageId: '1' } });
            }
            return dashboardAsset(route);
        });
        await page.goto('http://127.0.0.1:3219/');
        const first = page.getByRole('checkbox', { name: '12345678901 선택' });
        const second = page.getByRole('checkbox', { name: '12345678902 선택' });
        const send = page.getByRole('button', { name: '카톡전송' });
        const flow = page.getByRole('button', { name: 'Flow전송' });
        await page.locator('#invoices tr.invoice-row').first().getByText('First').click();
        assert.deepEqual(await page.locator('#invoices tr.date-group').allTextContents(), ['조회일: 2026-12-10']);
        assert.equal(await page.locator('#carrier').count(), 0);
        assert.equal(await first.isChecked(), true);
        await page.evaluate(() => refresh());
        assert.equal(await first.isChecked(), true);
        assert.equal(await second.isChecked(), false);
        assert.equal(await page.locator('#selection-count').textContent(), '선택 1건');
        await send.click();
        await page.waitForFunction(() => document.getElementById('send-status').textContent.includes('접수'));
        assert.deepEqual(requests[0], { path: '/api/send/kakao', body: { numbers: ['12345678901'], confirmResend: false } });
        await flow.click();
        await page.waitForFunction(() => document.getElementById('send-status').textContent.includes('Flow 채팅에 전송'));
        assert.deepEqual(requests[1], { path: '/api/send/flow', body: { numbers: ['12345678901'], confirmResend: false } });
        await first.uncheck();
        assert.equal(await send.isDisabled(), true);
        assert.equal(await flow.isDisabled(), true);
    } finally {
        await browser.close();
    }
});

test('trash and restore selected rows and confirm resending an accepted invoice', async () => {
    const browser = await chromium.launch({ channel: 'chrome', headless: true });
    try {
        const page = await browser.newPage();
        await page.clock.install({ time: new Date('2026-12-10T03:00:00Z') });
        const dialogs = [];
        const requests = [];
        page.on('dialog', dialog => { dialogs.push(dialog.message()); return dialog.accept(); });
        let active = [
            { number: '12345678901', recipient: 'First', phone: '123', address: 'Road', report_date: '2026-12-10', kakao_status: 'accepted', kakao_sent: 1, flow_status: 'sent', flow_sent: 1 },
            { number: '12345678902', recipient: 'Second', phone: '123', address: 'Road', report_date: '2026-12-10' },
        ];
        let trash = [];
        await page.route('http://127.0.0.1:3219/**', async route => {
            const pathname = new URL(route.request().url()).pathname;
            if (pathname === '/api/invoices') return route.fulfill({ json: { ...READY, running: false, status: '대기 중', nextAt: null, invoices: active, trash } });
            if (pathname === '/api/trash' || pathname === '/api/restore') {
                const { numbers } = route.request().postDataJSON();
                if (pathname === '/api/trash') {
                    trash.push(...active.filter(invoice => numbers.includes(invoice.number)));
                    active = active.filter(invoice => !numbers.includes(invoice.number));
                } else {
                    active.push(...trash.filter(invoice => numbers.includes(invoice.number)));
                    trash = trash.filter(invoice => !numbers.includes(invoice.number));
                }
                return route.fulfill({ json: { success: true } });
            }
            if (pathname === '/api/send/kakao') {
                requests.push(route.request().postDataJSON());
                return route.fulfill({ json: { results: [{ number: '12345678901', status: 'accepted' }] } });
            }
            return dashboardAsset(route);
        });
        await page.goto('http://127.0.0.1:3219/');
        const activeView = page.getByRole('button', { name: '송장 목록', exact: true });
        const trashView = page.getByRole('button', { name: '휴지통', exact: true });
        const restore = page.locator('#restore');
        assert.equal(await trashView.evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(170, 170, 170)');
        assert.equal(await activeView.evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(81, 70, 199)');
        assert.equal(await restore.isVisible(), false);
        const first = page.getByRole('checkbox', { name: '12345678901 선택' });
        await page.locator('#invoices tr.invoice-row').first().locator('label').click();
        assert.equal(await first.isChecked(), true);
        assert.equal(await page.locator('#invoices tr.invoice-row').first().locator('td').nth(5).textContent(), '접수됨');
        assert.equal(await page.locator('#invoices tr.invoice-row').first().locator('td').nth(6).textContent(), '전송완료');
        await page.getByRole('button', { name: '선택 삭제' }).click();
        await page.waitForFunction(() => document.getElementById('send-status').textContent.includes('휴지통으로 이동'));
        assert.equal(await page.getByRole('checkbox', { name: '12345678901 선택' }).count(), 0);
        await trashView.click();
        assert.equal(await activeView.evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(170, 170, 170)');
        assert.equal(await trashView.evaluate(el => getComputedStyle(el).backgroundColor), 'rgb(81, 70, 199)');
        assert.equal(await restore.isVisible(), true);
        assert.equal(await restore.isDisabled(), true);
        assert.equal(await page.locator('#send-controls').isVisible(), false);
        assert.equal(await page.getByRole('checkbox', { name: '12345678901 선택' }).count(), 1);
        assert.equal(await page.locator('#date-filter').inputValue(), 'all');
        await page.getByRole('checkbox', { name: '12345678901 선택' }).check();
        assert.equal(await restore.isEnabled(), true);
        await restore.click();
        await page.waitForFunction(() => document.getElementById('send-status').textContent.includes('복구했습니다'));
        await activeView.click();
        assert.equal(await restore.isVisible(), false);
        assert.equal(await page.locator('#send-controls').isVisible(), true);
        await page.getByRole('checkbox', { name: '12345678901 선택' }).check();
        await page.getByRole('button', { name: '카톡전송' }).click();
        await page.waitForFunction(() => document.getElementById('send-status').textContent.includes('접수'));
        assert.equal(requests[0].confirmResend, true);
        assert.match(dialogs[2], /재전송/);
    } finally {
        await browser.close();
    }
});

test('reports empty delete responses without treating them as success', async () => {
    const browser = await chromium.launch({ channel: 'chrome', headless: true });
    try {
        const page = await browser.newPage();
        await page.clock.install({ time: new Date('2026-12-10T03:00:00Z') });
        page.on('dialog', dialog => dialog.accept());
        let deleteStatus = 405;
        await page.route('http://127.0.0.1:3219/**', async route => {
            const pathname = new URL(route.request().url()).pathname;
            if (pathname === '/api/invoices') return route.fulfill({ json: {
                ...READY, running: false, status: '대기 중', nextAt: null, trash: [],
                invoices: [{ number: '12345678901', recipient: 'First', phone: '123', address: 'Road', report_date: '2026-12-10' }],
            } });
            if (pathname === '/api/trash') return route.fulfill({ status: deleteStatus, body: '' });
            return dashboardAsset(route);
        });
        await page.goto('http://127.0.0.1:3219/');
        const checkbox = page.getByRole('checkbox', { name: '12345678901 선택' });
        await checkbox.check();
        await page.getByRole('button', { name: '선택 삭제' }).click();
        await page.waitForFunction(() => document.getElementById('send-status').textContent.includes('재시작'));
        assert.equal(await checkbox.isChecked(), true);
        deleteStatus = 200;
        await page.getByRole('button', { name: '선택 삭제' }).click();
        await page.waitForFunction(() => document.getElementById('send-status').textContent.includes('응답을 확인하지 못했습니다'));
        assert.equal(await checkbox.isChecked(), true);
    } finally {
        await browser.close();
    }
});

test('warns when an old invoice API lacks the trash list', async () => {
    const browser = await chromium.launch({ channel: 'chrome', headless: true });
    try {
        const page = await browser.newPage();
        await page.route('http://127.0.0.1:3219/**', async route => {
            if (new URL(route.request().url()).pathname === '/api/invoices') {
                return route.fulfill({ json: { running: false, status: '대기 중', nextAt: null, invoices: [] } });
            }
            return dashboardAsset(route);
        });
        await page.goto('http://127.0.0.1:3219/');
        await page.waitForFunction(() => document.getElementById('error').textContent.includes('재시작'));
        assert.equal(await page.getByRole('button', { name: '선택 삭제' }).isDisabled(), true);
    } finally {
        await browser.close();
    }
});

test('filters by Seoul today, calendar week, month, chosen date and search text', async () => {
    const browser = await chromium.launch({ channel: 'chrome', headless: true });
    try {
        const page = await browser.newPage({ timezoneId: 'America/Los_Angeles' });
        await page.clock.install({ time: new Date('2026-01-03T15:00:00Z') });
        const rows = [
            { number: '12345678901', recipient: 'Today', phone: '010-1234-5678', address: 'Seoul', report_date: '2026-01-04' },
            { number: '12345678902', recipient: 'Week', phone: '010-1111-2222', address: 'Busan', report_date: '2025-12-29' },
            { number: '12345678903', recipient: 'Earlier', phone: '010-1111-3333', address: 'Busan', report_date: '2025-12-28' },
            { number: '12345678904', recipient: 'Month', phone: '010-1111-4444', address: 'Seoul', report_date: '2026-01-05' },
            { number: '12345678905', recipient: 'Next', phone: '010-1111-5555', address: 'Seoul', report_date: '2026-02-01' },
        ];
        await page.route('http://127.0.0.1:3219/**', async route => {
            if (new URL(route.request().url()).pathname === '/api/invoices') {
                return route.fulfill({ json: { ...READY, running: false, status: '대기 중', nextAt: null, invoices: rows, trash: [] } });
            }
            return dashboardAsset(route);
        });
        await page.goto('http://127.0.0.1:3219/');
        const count = page.locator('#result-count');
        const names = page.locator('#invoices tr td:nth-child(3)');
        const dateFilter = page.locator('#date-filter');
        const search = page.locator('#search-term');
        await page.waitForFunction(() => document.getElementById('result-count').textContent === '검색 결과 1건');
        assert.deepEqual(await names.allTextContents(), ['Today']);
        await page.getByRole('checkbox', { name: '12345678901 선택' }).check();
        await search.fill('01012345678');
        assert.deepEqual(await names.allTextContents(), ['Today']);
        await search.fill('busan');
        assert.equal(await count.textContent(), '검색 결과 0건');
        assert.equal(await page.locator('#selection-count').textContent(), '선택 0건');
        await search.fill('');
        assert.equal(await page.getByRole('checkbox', { name: '12345678901 선택' }).isChecked(), false);
        await dateFilter.selectOption('week');
        assert.deepEqual(await names.allTextContents(), ['Today', 'Week']);
        assert.deepEqual(await page.locator('#invoices tr.date-group').allTextContents(), ['조회일: 2026-01-04', '조회일: 2025-12-29']);
        await search.fill('BUSAN');
        assert.deepEqual(await names.allTextContents(), ['Week']);
        await page.evaluate(() => refresh());
        assert.deepEqual(await names.allTextContents(), ['Week']);
        await search.fill('');
        await dateFilter.selectOption('month');
        assert.deepEqual(await names.allTextContents(), ['Month', 'Today']);
        await dateFilter.selectOption('date');
        await page.locator('#specific-date').fill('2025-12-28');
        assert.deepEqual(await names.allTextContents(), ['Earlier']);
        await page.locator('#specific-date').fill('');
        assert.equal(await count.textContent(), '검색 결과 0건');
        await dateFilter.selectOption('today');
        await page.clock.setFixedTime(new Date('2026-01-04T15:00:00Z'));
        await page.evaluate(() => refresh());
        assert.deepEqual(await names.allTextContents(), ['Month']);
    } finally {
        await browser.close();
    }
});

test('manual collection rejects cross-origin and concurrent requests without changing the schedule', async () => {
    const store = createStore(':memory:');
    let runs = 0;
    let finish;
    const collector = {
        async collect() {
            runs++;
            if (runs === 1) return { checked: 0, saved: 0 };
            return new Promise(resolve => { finish = resolve; });
        },
        async close() {},
    };
    const service = createService(store, collector);
    service.start();
    await Promise.resolve();
    await new Promise(resolve => service.server.listen(0, '127.0.0.1', resolve));
    try {
        const address = service.server.address();
        const request = (method, endpoint, origin, host = '127.0.0.1:3219') => new Promise((resolve, reject) => {
            const headers = { Host: host };
            if (origin) headers.Origin = origin;
            const req = http.request({ hostname: '127.0.0.1', port: address.port, path: endpoint, method, headers }, response => {
                let body = '';
                response.setEncoding('utf8');
                response.on('data', chunk => { body += chunk; });
                response.on('end', () => resolve({ status: response.statusCode, data: JSON.parse(body) }));
                response.on('error', reject);
            });
            req.on('error', reject);
            req.end();
        });
        const before = (await request('GET', '/api/invoices')).data;
        assert.equal((await request('POST', '/api/collect', 'https://other.example')).status, 403);
        assert.equal((await request('POST', '/api/collect')).status, 403);
        assert.equal((await request('POST', '/api/collect', 'http://127.0.0.1:3219', '192.168.0.55:3219')).status, 403);
        assert.equal((await request('POST', '/api/collect', 'http://192.168.0.55:3219', '192.168.0.55:3219')).status, 202);
        assert.equal(runs, 2);
        const during = (await request('GET', '/api/invoices')).data;
        assert.equal(during.running, true);
        assert.equal(during.nextAt, before.nextAt);
        assert.equal((await request('POST', '/api/collect', 'http://127.0.0.1:3219')).status, 409);
        finish({ checked: 1, saved: 1 });
        await new Promise(resolve => setImmediate(resolve));
        const after = (await request('GET', '/api/invoices')).data;
        assert.equal(after.running, false);
        assert.equal(after.status, '조회 1건, 신규 저장 1건');
        assert.equal(after.nextAt, before.nextAt);
    } finally {
        if (finish) finish({ checked: 0, saved: 0 });
        await new Promise(resolve => service.server.close(resolve));
        await service.close();
    }
});

test('dashboard button starts a manual collection and reflects its running state', async () => {
    const browser = await chromium.launch({ channel: 'chrome', headless: true });
    try {
        const page = await browser.newPage();
        let running = false;
        let starts = 0;
        await page.route('http://127.0.0.1:3219/**', async route => {
            const pathname = new URL(route.request().url()).pathname;
            if (pathname === '/api/collect') {
                starts++;
                running = true;
                return route.fulfill({ status: 202, json: { started: true } });
            }
            if (pathname === '/api/invoices') {
                return route.fulfill({ json: { ...READY, running, status: running ? '수집 중' : '대기 중', nextAt: null, invoices: [], trash: [] } });
            }
            return dashboardAsset(route);
        });
        await page.goto('http://127.0.0.1:3219/');
        const button = page.getByRole('button', { name: '지금 수집' });
        await button.waitFor({ state: 'visible' });
        await page.waitForFunction(() => !document.getElementById('collect').disabled);
        await button.click();
        await page.waitForFunction(() => document.getElementById('status').textContent === '수집 중');
        assert.equal(starts, 1);
        assert.equal(await button.isDisabled(), true);
        running = false;
        await page.evaluate(() => refresh());
        assert.equal(await button.isEnabled(), true);
    } finally {
        await browser.close();
    }
});

test('uses the Seoul calendar day', () => {
    assert.equal(todayInSeoul(new Date('2026-12-09T15:00:00Z')), '2026-12-10');
});
