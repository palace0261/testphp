'use strict';

const crypto = require('node:crypto');
const { sendChatMessage } = require('../erp-our/flow_api');
const { formatInvoiceFlowMessage } = require('./invoice_flow_format');

class InvoiceSendError extends Error {}

function required(config, key) {
    const value = config[key];
    if (typeof value !== 'string' || !value.trim() || (key !== 'ROOM_SRNO' && value.trim() === '123')) {
        throw new InvoiceSendError(`${key} 설정을 확인해 주세요.`);
    }
    return value.trim();
}

function createInvoiceSender(config, fetchImpl = fetch, timing = {}) {
    const now = timing.now || (() => performance.now());
    const wait = timing.wait || (ms => new Promise(resolve => setTimeout(resolve, ms)));
    return {
        async kakao(invoices, callbacks = {}) {
            const apiKey = required(config, 'SOLAPI_API_KEY');
            const apiSecret = required(config, 'SOLAPI_API_SECRET');
            const pfId = required(config, 'SOLAPI_PF_ID');
            const templateId = required(config, 'SOLAPI_TEMPLATE_ID');
            const messages = [];
            for (const invoice of invoices) {
                if (typeof invoice.phone !== 'string' || !/^[\d\s()-]+$/.test(invoice.phone)) {
                    throw new InvoiceSendError(`운송장 ${invoice.number}의 연락처를 확인해 주세요.`);
                }
                const to = invoice.phone.replace(/\D/g, '');
                const recipient = invoice.recipient.trim().replace(/\s+/g, ' ');
                const address = typeof invoice.address === 'string' ? invoice.address.trim().replace(/\s+/g, ' ') : '';
                if (!/^0\d{8,10}$/.test(to) || !recipient || !address) {
                    throw new InvoiceSendError(`운송장 ${invoice.number}의 수하인, 연락처와 주소를 확인해 주세요.`);
                }
                const key = JSON.stringify([recipient, to, address]);
                messages.push({
                    key,
                    numbers: [invoice.number],
                    message: {
                        to,
                        kakaoOptions: {
                            pfId, templateId, disableSms: true,
                            variables: { '#{수령인명}': recipient, '#{택배사}': '로젠', '#{송장번호}': invoice.number },
                        },
                    },
                });
            }
            const results = [];
            const lastSent = new Map();
            while (messages.length) {
                const current = now();
                const index = messages.findIndex(group => !lastSent.has(group.key) || current - lastSent.get(group.key) >= 60000);
                if (index === -1) {
                    const remaining = Math.min(...messages.map(group => 60000 - (current - lastSent.get(group.key))));
                    await wait(Math.ceil(remaining));
                    continue;
                }
                const [group] = messages.splice(index, 1);
                if (callbacks.start) callbacks.start(group.numbers);
                const date = new Date().toISOString();
                const salt = crypto.randomBytes(16).toString('hex');
                const signature = crypto.createHmac('sha256', apiSecret).update(date + salt).digest('hex');
                let response;
                try {
                    lastSent.set(group.key, now());
                    response = await fetchImpl('https://api.solapi.com/messages/v4/send-many/detail', {
                        method: 'POST', redirect: 'error',
                        headers: {
                            'Content-Type': 'application/json',
                            Authorization: `HMAC-SHA256 apiKey=${apiKey}, date=${date}, salt=${salt}, signature=${signature}`,
                        },
                        body: JSON.stringify({ messages: [group.message] }),
                        signal: AbortSignal.timeout(30000),
                    });
                } catch {
                    if (callbacks.result) callbacks.result(group.numbers, 'unknown');
                    results.push(...group.numbers.map(number => ({ number, status: 'unknown', error: '통신 오류로 접수 여부를 확인할 수 없습니다.' })));
                    continue;
                }
                let body;
                try {
                    body = await response.json();
                } catch {
                    if (callbacks.result) callbacks.result(group.numbers, 'unknown');
                    results.push(...group.numbers.map(number => ({ number, status: 'unknown', error: `응답을 확인할 수 없습니다 (HTTP ${response.status}).` })));
                    continue;
                }
                const count = body?.groupInfo?.count;
                let result;
                if (response.ok && count?.total === 1 && count.registeredSuccess === 1 && count.registeredFailed === 0 &&
                    Array.isArray(body.failedMessageList) && body.failedMessageList.length === 0) {
                    result = { status: 'accepted' };
                } else if (response.ok && count?.total === 1 && count.registeredSuccess === 0 && count.registeredFailed === 1 &&
                    Array.isArray(body.failedMessageList) && body.failedMessageList.length === 1) {
                    const code = body.failedMessageList[0]?.statusCode;
                    result = { status: 'failed', error: `솔라피에서 접수를 거부했습니다${typeof code === 'string' && /^\d{4}$/.test(code) ? ` (${code})` : ''}.` };
                } else if (response.status >= 400 && response.status < 500) {
                    const code = body?.errorCode;
                    result = { status: 'failed', error: `솔라피 요청이 거부되었습니다 (HTTP ${response.status}${typeof code === 'string' && /^[a-zA-Z0-9_]{1,60}$/.test(code) ? `, ${code}` : ''}).` };
                } else {
                    result = { status: 'unknown', error: `접수 여부를 확인할 수 없습니다 (HTTP ${response.status}).` };
                }
                if (callbacks.result) callbacks.result(group.numbers, result.status);
                results.push(...group.numbers.map(number => ({ number, ...result })));
            }
            return { results };
        },
        async flow(invoices, callbacks = {}) {
            const apiKey = required(config, 'FLOW_API_KEY');
            const registerId = required(config, 'FLOW_API_ID');
            const roomId = required(config, 'ROOM_SRNO');
            const contents = formatInvoiceFlowMessage(invoices);
            if (!/^\d{1,15}$/.test(roomId) || contents.length > 10000) throw new InvoiceSendError('Flow 설정이나 메시지 길이를 확인해 주세요.');
            const numbers = invoices.map(invoice => invoice.number);
            if (callbacks.start) callbacks.start(numbers);
            const result = await sendChatMessage({ apiKey, registerId, roomId, contents }, fetchImpl);
            if (callbacks.result) callbacks.result(numbers, result.status);
            return result;
        },
    };
}

module.exports = { createInvoiceSender, InvoiceSendError };
