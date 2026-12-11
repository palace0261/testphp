'use strict';

const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');
const { createInvoiceCollector } = require('./invoice_collector');
const { createInvoiceSender, InvoiceSendError } = require('./invoice_send');

const PORT = 3219;
const LAN_ADDRESS = '192.168.0.55';
const INTERVAL = 10 * 60 * 1000;
const DATA_DIR = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), '.local', 'share'), 'ilogen-invoices');

function createStore(filename) {
    const db = new DatabaseSync(filename);
    db.exec(`CREATE TABLE IF NOT EXISTS invoices (
        number TEXT PRIMARY KEY, recipient TEXT NOT NULL, phone TEXT NOT NULL,
        address TEXT NOT NULL, report_date TEXT NOT NULL,
        collected_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE TABLE IF NOT EXISTS invoice_dashboard_state (
        number TEXT PRIMARY KEY, hidden INTEGER NOT NULL DEFAULT 0
    );
    CREATE TABLE IF NOT EXISTS invoice_send_attempts (
        id INTEGER PRIMARY KEY, number TEXT NOT NULL, channel TEXT NOT NULL,
        status TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
    CREATE INDEX IF NOT EXISTS invoice_send_attempts_lookup ON invoice_send_attempts(number, channel, id DESC)`);
    const exists = db.prepare('SELECT 1 FROM invoices WHERE number = ?');
    const find = db.prepare(`SELECT i.number, i.recipient, i.phone, i.address FROM invoices i
        LEFT JOIN invoice_dashboard_state s ON s.number = i.number
        WHERE i.number = ? AND COALESCE(s.hidden, 0) = 0`);
    const insert = db.prepare('INSERT INTO invoices (number, recipient, phone, address, report_date) VALUES (?, ?, ?, ?, ?) ON CONFLICT(number) DO NOTHING');
    const list = db.prepare(`SELECT i.number, i.recipient, i.phone, i.address, i.report_date, i.collected_at,
        (SELECT a.status FROM invoice_send_attempts a WHERE a.number = i.number AND a.channel = 'kakao' ORDER BY a.id DESC LIMIT 1) AS kakao_status,
        (SELECT a.status FROM invoice_send_attempts a WHERE a.number = i.number AND a.channel = 'flow' ORDER BY a.id DESC LIMIT 1) AS flow_status,
        EXISTS(SELECT 1 FROM invoice_send_attempts a WHERE a.number = i.number AND a.channel = 'kakao' AND a.status = 'accepted') AS kakao_sent,
        EXISTS(SELECT 1 FROM invoice_send_attempts a WHERE a.number = i.number AND a.channel = 'flow' AND a.status = 'sent') AS flow_sent,
        EXISTS(SELECT 1 FROM invoice_send_attempts a WHERE a.number = i.number AND a.channel = 'kakao' AND a.status IN ('pending', 'unknown')) AS kakao_uncertain,
        EXISTS(SELECT 1 FROM invoice_send_attempts a WHERE a.number = i.number AND a.channel = 'flow' AND a.status IN ('pending', 'unknown')) AS flow_uncertain
        FROM invoices i LEFT JOIN invoice_dashboard_state s ON s.number = i.number
        WHERE COALESCE(s.hidden, 0) = ? ORDER BY i.collected_at DESC, i.number DESC`);
    const state = db.prepare(`SELECT COALESCE(s.hidden, 0) AS hidden FROM invoices i
        LEFT JOIN invoice_dashboard_state s ON s.number = i.number WHERE i.number = ?`);
    const setState = db.prepare(`INSERT INTO invoice_dashboard_state(number, hidden) VALUES (?, ?)
        ON CONFLICT(number) DO UPDATE SET hidden = excluded.hidden`);
    const addAttempt = db.prepare('INSERT INTO invoice_send_attempts(number, channel, status) VALUES (?, ?, ?)');
    const finishAttempt = db.prepare(`UPDATE invoice_send_attempts SET status = ? WHERE id =
        (SELECT id FROM invoice_send_attempts WHERE number = ? AND channel = ? AND status = 'pending' ORDER BY id DESC LIMIT 1)`);
    const confirmation = db.prepare(`SELECT 1 FROM invoice_send_attempts WHERE number = ? AND channel = ?
        AND status IN ('accepted', 'sent', 'pending', 'unknown') LIMIT 1`);
    function transaction(fn) {
        db.exec('BEGIN IMMEDIATE');
        try { fn(); db.exec('COMMIT'); } catch (error) { db.exec('ROLLBACK'); throw error; }
    }
    return {
        has: number => !!exists.get(number),
        find: number => find.get(number),
        save: (item, date) => insert.run(item.number, item.recipient, item.phone, item.address, date).changes === 1,
        list: (hidden = false) => list.all(hidden ? 1 : 0),
        move(numbers, hidden) {
            transaction(() => {
                for (const number of numbers) {
                    const row = state.get(number);
                    if (!row || row.hidden === Number(hidden)) throw new InvoiceSendError('송장 목록이 변경되었습니다. 새로고침 후 다시 시도하세요.');
                }
                for (const number of numbers) setState.run(number, Number(hidden));
            });
        },
        beginSend(numbers, channel) {
            transaction(() => { for (const number of numbers) addAttempt.run(number, channel, 'pending'); });
        },
        finishSend(numbers, channel, status) {
            transaction(() => {
                for (const number of numbers) {
                    if (finishAttempt.run(status, number, channel).changes !== 1) throw new Error('송장 전송 이력을 갱신하지 못했습니다.');
                }
            });
        },
        requiresConfirmation(numbers, channel) {
            return numbers.some(number => !!confirmation.get(number, channel));
        },
        close: () => db.close(),
    };
}

function createService(store, collector, sender = createInvoiceSender(process.env)) {
    let running = false;
    const sending = { kakao: false, flow: false };
    let status = '수집 대기 중';
    let nextAt = null;
    let timer;
    async function collect() {
        if (running) return;
        running = true;
        status = '수집 중';
        try {
            const result = await collector.collect(store);
            status = `조회 ${result.checked}건, 신규 저장 ${result.saved}건`;
        } catch (error) {
            status = `수집 실패: ${error.message}`;
            console.error(status);
        } finally {
            running = false;
        }
    }
    function schedule() {
        nextAt = Date.now() + INTERVAL;
        timer = setTimeout(() => {
            schedule();
            void collect();
        }, INTERVAL);
    }
    async function readSelection(request) {
        if (!/^application\/json(?:\s*;|$)/i.test(request.headers['content-type'] || '')) {
            throw new InvoiceSendError('JSON 요청이 필요합니다.');
        }
        let raw = '';
        request.setEncoding('utf8');
        for await (const chunk of request) {
            raw += chunk;
            if (Buffer.byteLength(raw, 'utf8') > 16384) throw new InvoiceSendError('요청 크기가 너무 큽니다.');
        }
        let input;
        try { input = JSON.parse(raw); } catch { throw new InvoiceSendError('요청 내용을 확인해 주세요.'); }
        if (!input || !Array.isArray(input.numbers) || input.numbers.length < 1 || input.numbers.length > 100 ||
            input.numbers.some(number => typeof number !== 'string' || !/^\d{11}$/.test(number)) ||
            new Set(input.numbers).size !== input.numbers.length) {
            throw new InvoiceSendError('선택한 송장번호를 확인해 주세요 (최대 100건).');
        }
        return input;
    }
    async function send(request, response, channel) {
        response.setHeader('Content-Type', 'application/json; charset=utf-8');
        response.setHeader('Cache-Control', 'no-store');
        if (request.headers.origin !== `http://${request.headers.host}`) {
            response.writeHead(403).end(JSON.stringify({ error: '허용되지 않은 요청입니다.' }));
            return;
        }
        if (sending[channel]) {
            response.writeHead(409).end(JSON.stringify({ error: '이미 전송 중입니다.' }));
            return;
        }
        sending[channel] = true;
        try {
            const input = await readSelection(request);
            const invoices = input.numbers.map(number => store.find(number));
            if (invoices.some(invoice => !invoice)) throw new InvoiceSendError('선택한 송장이 없거나 휴지통에 있습니다.');
            if (store.requiresConfirmation(input.numbers, channel) && input.confirmResend !== true) {
                throw new InvoiceSendError('이미 전송했거나 결과 확인이 필요한 송장이 있습니다. 목록을 새로고침하고 확인 후 재전송하세요.');
            }
            const callbacks = {
                start: numbers => store.beginSend(numbers, channel),
                result: (numbers, status) => store.finishSend(numbers, channel, status),
            };
            const result = await sender[channel](invoices, callbacks);
            response.writeHead(200).end(JSON.stringify(result));
        } catch (error) {
            if (error instanceof InvoiceSendError) {
                response.writeHead(400).end(JSON.stringify({ error: error.message }));
            } else {
                console.error('송장 전송 처리 실패:', error);
                response.writeHead(500).end(JSON.stringify({ error: '전송 처리를 확인하지 못했습니다. 재전송 전에 발송 내역을 확인하세요.' }));
            }
        } finally {
            sending[channel] = false;
        }
    }
    async function move(request, response, hidden) {
        response.setHeader('Content-Type', 'application/json; charset=utf-8');
        response.setHeader('Cache-Control', 'no-store');
        if (request.headers.origin !== `http://${request.headers.host}`) {
            response.writeHead(403).end(JSON.stringify({ error: '허용되지 않은 요청입니다.' }));
            return;
        }
        try {
            const input = await readSelection(request);
            if (sending.kakao || sending.flow) {
                response.writeHead(409).end(JSON.stringify({ error: '전송 중에는 송장을 이동할 수 없습니다.' }));
                return;
            }
            store.move(input.numbers, hidden);
            response.writeHead(200).end(JSON.stringify({ success: true }));
        } catch (error) {
            if (error instanceof InvoiceSendError) response.writeHead(400).end(JSON.stringify({ error: error.message }));
            else {
                console.error('송장 이동 실패:', error);
                response.writeHead(500).end(JSON.stringify({ error: '송장 이동을 처리하지 못했습니다.' }));
            }
        }
    }
    const server = http.createServer((request, response) => {
        if (!['127.0.0.1', LAN_ADDRESS].includes(request.socket.localAddress) ||
            ![`127.0.0.1:${PORT}`, `localhost:${PORT}`, `${LAN_ADDRESS}:${PORT}`].includes(request.headers.host)) {
            response.writeHead(403).end('Forbidden');
            return;
        }
        if (request.method === 'POST' && (request.url === '/api/send/kakao' || request.url === '/api/send/flow')) {
            void send(request, response, request.url.endsWith('/kakao') ? 'kakao' : 'flow');
            return;
        }
        if (request.method === 'POST' && (request.url === '/api/trash' || request.url === '/api/restore')) {
            void move(request, response, request.url === '/api/trash');
            return;
        }
        if (request.url === '/api/collect' && request.method === 'POST') {
            response.setHeader('Content-Type', 'application/json; charset=utf-8');
            response.setHeader('Cache-Control', 'no-store');
            if (request.headers.origin !== `http://${request.headers.host}`) {
                response.writeHead(403).end(JSON.stringify({ error: '허용되지 않은 요청입니다.' }));
            } else if (running) {
                response.writeHead(409).end(JSON.stringify({ error: '이미 수집 중입니다.' }));
            } else {
                void collect();
                response.writeHead(202).end(JSON.stringify({ started: true }));
            }
            return;
        }
        if (request.method !== 'GET') {
            response.writeHead(405, { Allow: request.url === '/api/collect' ? 'POST' : 'GET' }).end();
            return;
        }
        if (request.url === '/') {
            response.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
            response.end(fs.readFileSync(path.join(__dirname, 'invoice_dashboard.html')));
        } else if (request.url === '/invoice_flow_format.js') {
            response.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store' });
            response.end(fs.readFileSync(path.join(__dirname, 'invoice_flow_format.js')));
        } else if (request.url === '/api/invoices') {
            try {
                const invoices = store.list();
                const trash = store.list(true);
                response.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
                response.end(JSON.stringify({ apiVersion: 2, status, running, nextAt, invoices, trash, sending }));
            } catch (error) {
                console.error('송장 목록 조회 실패:', error.message);
                if (!response.headersSent) response.writeHead(500, { 'Content-Type': 'application/json; charset=utf-8' });
                response.end(JSON.stringify({ error: '송장 목록을 읽지 못했습니다.' }));
            }
        } else {
            response.writeHead(404).end('Not found');
        }
    });
    return {
        server, collect,
        start() { schedule(); void collect(); },
        async close() {
            clearTimeout(timer);
            await collector.close();
            store.close();
        },
    };
}

async function start() {
    process.loadEnvFile(path.join(__dirname, '.env'));
    fs.mkdirSync(DATA_DIR, { recursive: true });
    const store = createStore(path.join(DATA_DIR, 'invoices.sqlite'));
    const service = createService(store, createInvoiceCollector());
    service.server.on('error', error => {
        console.error('송장 대시보드 서버 오류:', error.message);
        process.exitCode = 1;
    });
    service.server.listen(PORT, '0.0.0.0', () => {
        console.log(`송장 대시보드: http://127.0.0.1:${PORT}/`);
        console.log(`네트워크 접속: http://${LAN_ADDRESS}:${PORT}/`);
        console.log('주의: 같은 네트워크에서 인증 없이 송장 개인정보를 볼 수 있습니다.');
        console.log('열린 Chrome에서 로젠에 로그인하고 창을 유지하세요.');
        service.start();
    });
}

if (require.main === module) start().catch(error => { console.error(error); process.exitCode = 1; });

module.exports = { createStore, createService };
