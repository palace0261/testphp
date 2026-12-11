'use strict';

const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');

const PROFILE_DIR = path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), '.local', 'share'), 'ilogen-invoices', 'browser-profile');
const MAIN_URL = 'https://logis.ilogen.com/common/html/main.html';

function todayInSeoul(now = new Date()) {
    const parts = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Seoul', year: 'numeric', month: '2-digit', day: '2-digit',
    }).formatToParts(now);
    const values = Object.fromEntries(parts.map(part => [part.type, part.value]));
    return `${values.year}-${values.month}-${values.day}`;
}

function normalizeInvoice(value) {
    const number = value.replace(/[\s-]/g, '');
    if (!/^\d{11}$/.test(number)) throw new Error('운송장번호 형식을 확인할 수 없습니다.');
    return number;
}

async function findReport(page) {
    const frames = [];
    for (const frame of page.frames()) {
        if (await frame.locator('#searchFromToDate').count() && await frame.locator('#ldm01f0029_sheet1').count()) frames.push(frame);
    }
    if (frames.length !== 1) throw new Error('주문실적조회 화면을 확인할 수 없습니다. 로젠 로그인과 메뉴를 확인하세요.');
    return frames[0];
}

async function openReport(page) {
    try {
        return await findReport(page);
    } catch (error) {
        if (!error.message.startsWith('주문실적조회 화면을')) throw error;
    }
    for (const title of ['집배관리', '집배일일현황', '주문실적조회(거래처)']) {
        const link = page.locator(`a[title="${title}"], a:has(span[title="${title}"])`);
        await link.waitFor({ state: 'visible', timeout: 300000 });
        if (await link.count() !== 1) throw new Error(`${title} 메뉴를 유일하게 확인할 수 없습니다.`);
        if (title === '주문실적조회(거래처)' || !(await link.evaluate(el => el.classList.contains('opened')))) await link.click();
    }
    await page.waitForFunction(() => [...document.querySelectorAll('iframe')].some(frame => {
        try { return !!frame.contentDocument?.querySelector('#ldm01f0029_sheet1'); } catch { return false; }
    }), null, { timeout: 30000 });
    return findReport(page);
}

async function readInvoiceNumbers(frame, expectedNumbers) {
    const result = await frame.locator('#ldm01f0029_sheet1').evaluate(sheet => {
        const footer = sheet.innerText.match(/\[\s*(\d+)\s*\/\s*(\d+)\s*\]/);
        const cells = [...sheet.querySelectorAll('tr.IBDataRow td.HideCol1slipNo')];
        return { footer: footer && [Number(footer[1]), Number(footer[2])], numbers: cells.map(cell => cell.textContent.trim()) };
    });
    const numbers = result.numbers.map(normalizeInvoice);
    if (new Set(numbers).size !== numbers.length) throw new Error('조회 결과에 중복 운송장번호가 있습니다.');
    const sorted = [...numbers].sort();
    if (sorted.length !== expectedNumbers.length || sorted.some((number, index) => number !== expectedNumbers[index]) ||
        (!numbers.length && (!result.footer || result.footer[0] !== 0 || result.footer[1] !== 0))) {
        throw new Error('조회 결과 전체 행을 확인하지 못했습니다. 목록의 행 수와 로젠 화면을 확인하세요.');
    }
    return numbers;
}

async function queryReport(page, frame, today) {
    const date = frame.locator('#searchFromToDate');
    const expected = `${today} ~ ${today}`;
    if ((await date.inputValue()).trim() !== expected) {
        await date.fill(expected);
        await date.press('Tab');
    }
    if ((await date.inputValue()).trim() !== expected) throw new Error('당일 조회 기간을 설정하지 못했습니다.');
    const [response] = await Promise.all([
        page.waitForResponse(response => {
            const request = response.request();
            return request.frame() === frame && request.method() === 'POST' &&
                new URL(response.url()).pathname.endsWith('/ldm01f0029/getOrdRslt');
        }, { timeout: 30000 }),
        frame.getByRole('button', { name: /조회\(F2\)/ }).click(),
    ]);
    if (!response.ok()) throw new Error(`로젠 조회 요청이 실패했습니다 (HTTP ${response.status()}).`);
    const result = await response.json();
    if (!Array.isArray(result) || result.some(row => !row || typeof row.slipNo !== 'string')) {
        throw new Error('로젠 주문실적 조회 응답을 확인할 수 없습니다.');
    }
    const expectedNumbers = result.map(row => normalizeInvoice(row.slipNo)).sort();
    if (new Set(expectedNumbers).size !== expectedNumbers.length) throw new Error('조회 결과에 중복 운송장번호가 있습니다.');
    try {
        await frame.waitForFunction(expected => {
            const sheet = document.querySelector('#ldm01f0029_sheet1');
            if (!sheet) return false;
            const footer = sheet.innerText.match(/\[\s*(\d+)\s*\/\s*(\d+)\s*\]/);
            const numbers = [...sheet.querySelectorAll('tr.IBDataRow td.HideCol1slipNo')]
                .map(cell => cell.textContent.trim().replace(/[\s-]/g, '')).sort();
            return numbers.length === expected.length && numbers.every((number, index) => number === expected[index]) &&
                (expected.length > 0 || (footer && Number(footer[1]) === 0 && Number(footer[2]) === 0));
        }, expectedNumbers, { timeout: 30000 });
    } catch (error) {
        if (error.name !== 'TimeoutError') throw error;
        const displayed = await frame.locator('#ldm01f0029_sheet1 tr.IBDataRow td.HideCol1slipNo').count();
        throw new Error(`로젠 조회 응답과 화면의 송장 목록이 일치하지 않습니다 (응답 ${expectedNumbers.length}건, 화면 ${displayed}건). 조회 결과를 확인하세요.`);
    }
    if ((await date.inputValue()).trim() !== expected) throw new Error('로젠 조회 기간이 변경되었습니다.');
    return readInvoiceNumbers(frame, expectedNumbers);
}

async function readInvoiceDetail(page, frame, number) {
    const cells = frame.locator('#ldm01f0029_sheet1 tr.IBDataRow td.HideCol1slipNo');
    const matches = [];
    for (let i = 0; i < await cells.count(); i++) {
        if (normalizeInvoice(await cells.nth(i).innerText()) === number) matches.push(cells.nth(i));
    }
    if (matches.length !== 1) throw new Error('운송장 행이 변경되어 수집을 중단했습니다.');
    await matches[0].scrollIntoViewIfNeeded();
    const [popup] = await Promise.all([
        page.waitForEvent('popup', { timeout: 30000 }),
        matches[0].dblclick({ force: true, timeout: 30000 }),
    ]);
    try {
        await popup.waitForURL(/^https:\/\/logis\.ilogen\.com\/ltk01f-tracking\/ltk01f0001\.html(?:[?#].*)?$/, { timeout: 30000 });
        await popup.locator('#trackingInput').waitFor({ state: 'visible', timeout: 30000 });
        await popup.waitForFunction(expected => {
            const input = document.querySelector('#trackingInput');
            const fields = ['rcvCustNm', 'rcvTelno', 'rcvCellNo', 'rcvAddr', 'rcvNAddr'].map(id => document.getElementById(id));
            return input && input.value.replace(/[\s-]/g, '') === expected &&
                fields.every(Boolean) && fields[0].value.trim() && (fields[1].value.trim() || fields[2].value.trim()) && fields[3].value.trim();
        }, number, { timeout: 30000 });
        const fields = await popup.evaluate(() => Object.fromEntries(
            ['rcvCustNm', 'rcvTelno', 'rcvCellNo', 'rcvAddr', 'rcvNAddr'].map(id => [id, document.getElementById(id).value.trim()])
        ));
        if (!fields.rcvCustNm || !fields.rcvAddr || !(fields.rcvTelno || fields.rcvCellNo) ||
            Object.values(fields).some(value => value.includes('*'))) {
            throw new Error('수하인 상세 정보가 비어 있거나 마스킹되어 있습니다. 로젠 화면을 확인하세요.');
        }
        return {
            number, recipient: fields.rcvCustNm, phone: fields.rcvTelno || fields.rcvCellNo,
            address: [fields.rcvAddr, fields.rcvNAddr].filter(Boolean).join(' '),
        };
    } finally {
        await popup.close();
    }
}

function createInvoiceCollector() {
    let context;
    return {
        async collect(store) {
            if (!context) {
                context = await chromium.launchPersistentContext(PROFILE_DIR, { channel: 'chrome', headless: false });
                context.once('close', () => { context = undefined; });
            }
            const page = context.pages().find(candidate => !candidate.isClosed()) || await context.newPage();
            if (!page.url().startsWith('https://logis.ilogen.com/')) await page.goto(MAIN_URL, { waitUntil: 'domcontentloaded' });
            const frame = await openReport(page);
            const today = todayInSeoul();
            const numbers = await queryReport(page, frame, today);
            let saved = 0;
            for (const number of numbers) {
                if (store.has(number)) continue;
                const detail = await readInvoiceDetail(page, frame, number);
                if (store.save(detail, today)) saved++;
            }
            return { checked: numbers.length, saved };
        },
        async close() { if (context) await context.close(); },
    };
}

module.exports = { createInvoiceCollector, todayInSeoul, normalizeInvoice, readInvoiceNumbers, queryReport, readInvoiceDetail, openReport };
