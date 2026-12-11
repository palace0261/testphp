'use strict';

/**
 * ilogen 자동 주문등록 시스템
 * 예약관리 > 주문등록/출력(단건)에서 배송정보 입력 및 저장
 */

const { chromium } = require('playwright');
const express = require('express');
const path = require('node:path');
const fs = require('node:fs');
const { hasBuildingOrUnit } = require('./address_utils');

const app = express();
app.use(express.json());
app.use(express.static('public'));

// 설정
const CONFIG = {
    baseUrl: 'https://logis.ilogen.com',
    port: 3000,
    headless: false,
};

let browser;
let page;
let orderInProgress = false;
let refreshPending = false;

/**
 * 웹 UI 생성
 */
function createUI() {
    const ui = `
<!DOCTYPE html>
<html lang="ko">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>ilogen 자동 주문등록</title>
    <style>
        * {
            margin: 0;
            padding: 0;
            box-sizing: border-box;
        }
        body {
            font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif;
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            min-height: 100vh;
            padding: 20px;
        }
        .container {
            max-width: 600px;
            margin: 0 auto;
            background: white;
            border-radius: 12px;
            box-shadow: 0 10px 40px rgba(0, 0, 0, 0.2);
            overflow: hidden;
        }
        .header {
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            color: white;
            padding: 30px;
            text-align: center;
        }
        .header h1 {
            font-size: 28px;
            margin-bottom: 10px;
        }
        .header p {
            opacity: 0.9;
            font-size: 14px;
        }
        .content {
            padding: 30px;
        }
        .status-box {
            background: #f8f9fa;
            border-left: 4px solid #667eea;
            padding: 15px;
            margin-bottom: 20px;
            border-radius: 4px;
            font-size: 14px;
            line-height: 1.6;
        }
        .status-box.success {
            border-left-color: #28a745;
            background: #d4edda;
            color: #155724;
        }
        .status-box.error {
            border-left-color: #dc3545;
            background: #f8d7da;
            color: #721c24;
        }
        .status-box.info {
            border-left-color: #17a2b8;
            background: #d1ecf1;
            color: #0c5460;
        }
        .form-group {
            margin-bottom: 20px;
        }
        .form-group label {
            display: block;
            margin-bottom: 8px;
            font-weight: 600;
            color: #333;
            font-size: 14px;
        }
        .form-group input {
            width: 100%;
            padding: 12px;
            border: 1px solid #ddd;
            border-radius: 6px;
            font-size: 14px;
            transition: border-color 0.3s;
        }
        .form-group input:focus {
            outline: none;
            border-color: #667eea;
            box-shadow: 0 0 0 3px rgba(102, 126, 234, 0.1);
        }
        .button-group {
            display: flex;
            gap: 10px;
            margin-top: 30px;
        }
        button {
            flex: 1;
            padding: 12px 24px;
            border: none;
            border-radius: 6px;
            font-size: 14px;
            font-weight: 600;
            cursor: pointer;
            transition: all 0.3s;
        }
        .btn-primary {
            background: linear-gradient(135deg, #667eea 0%, #764ba2 100%);
            color: white;
        }
        .btn-primary:hover {
            transform: translateY(-2px);
            box-shadow: 0 5px 20px rgba(102, 126, 234, 0.4);
        }
        .btn-primary:disabled {
            opacity: 0.5;
            cursor: not-allowed;
            transform: none;
        }
        .btn-secondary {
            background: #e9ecef;
            color: #333;
        }
        .btn-secondary:hover {
            background: #dee2e6;
        }
        .log {
            background: #2d2d2d;
            color: #00ff00;
            padding: 15px;
            border-radius: 6px;
            font-family: 'Courier New', monospace;
            font-size: 12px;
            max-height: 200px;
            overflow-y: auto;
            line-height: 1.4;
            margin-top: 20px;
        }
        .log-entry {
            margin-bottom: 4px;
        }
        .log-time {
            color: #888;
            margin-right: 8px;
        }
        .success {
            color: #00ff00;
        }
        .error {
            color: #ff4444;
        }
        .info {
            color: #44aaff;
        }
    </style>
</head>
<body>
    <div class="container">
        <div class="header">
            <h1>🚀 ilogen 자동 주문등록</h1>
            <p>배송정보 자동입력 및 저장 시스템</p>
        </div>
        
        <div class="content">
            <div class="status-box info" id="status">
                ⏳ 준비 중...
            </div>

            <form id="orderForm">
                <h2>수하인 (받으시는 분)</h2>
                <div class="form-group">
                    <label for="recipientName">📋 수하인명</label>
                    <input type="text" id="recipientName" placeholder="예: 김철수" required>
                </div>

                <div class="form-group">
                    <label for="recipientPhone">📱 전화번호</label>
                    <input type="tel" id="recipientPhone" placeholder="예: 010-1234-5678" required>
                </div>

                <div class="form-group">
                    <label for="recipientAddress">🏠 도로명주소</label>
                    <input type="text" id="recipientAddress" placeholder="예: 서울시 강남구 테헤란로 123" required>
                </div>

                <div class="form-group">
                    <label for="recipientAddressDetail">상세주소</label>
                    <input type="text" id="recipientAddressDetail" maxlength="50">
                </div>
                <div class="form-group">
                    <label for="deliveryMessage">배송메시지</label>
                    <input type="text" id="deliveryMessage" maxlength="100">
                </div>

                <h2>송하인 (보내는 분)</h2>
                <div class="form-group">
                    <label for="senderPhone">전화번호</label>
                    <input type="tel" id="senderPhone" value="010-3319-1171" required>
                </div>
                <div class="form-group">
                    <label for="senderName">송하인명</label>
                    <input type="text" id="senderName" value="소다미디어" maxlength="25" required>
                </div>

                <h2>운임정보</h2>
                <div class="form-group">
                    <label for="quantity">총 수량</label>
                    <input type="number" id="quantity" min="1" max="31746" step="1" value="1" required>
                </div>
                <div class="form-group">
                    <label for="totalFare">택배총운임 (수량 × 3,150원)</label>
                    <input type="text" id="totalFare" value="3,150" readonly>
                </div>

                <h2>물품정보</h2>
                <div class="form-group">
                    <label for="itemName">물품명</label>
                    <input type="text" id="itemName" maxlength="1000" required>
                </div>

                <div class="button-group">
                    <button type="submit" class="btn-primary" id="submitBtn">
                        💾 주문 저장
                    </button>
                    <button type="button" class="btn-secondary" id="clearBtn">
                        🗑️ 초기화
                    </button>
                </div>
            </form>

            <div class="log" id="log"></div>
        </div>
    </div>

    <script>
        const log = (message, type = 'info') => {
            const logEl = document.getElementById('log');
            const entry = document.createElement('div');
            entry.className = \`log-entry \${type}\`;
            const time = new Date().toLocaleTimeString('ko-KR');
            entry.textContent = \`[\${time}] \${message}\`;
            logEl.appendChild(entry);
            logEl.scrollTop = logEl.scrollHeight;
        };

        const updateStatus = (message, type = 'info') => {
            const statusEl = document.getElementById('status');
            statusEl.textContent = message;
            statusEl.className = \`status-box \${type}\`;
        };

        const quantityInput = document.getElementById('quantity');
        const updateFare = () => {
            const quantity = Number(quantityInput.value);
            document.getElementById('totalFare').value =
                quantityInput.validity.valid && Number.isSafeInteger(quantity) && quantity > 0
                    ? (quantity * 3150).toLocaleString('ko-KR') : '';
        };
        quantityInput.addEventListener('input', updateFare);

        document.getElementById('orderForm').addEventListener('submit', async (e) => {
            e.preventDefault();
            
            const data = {
                recipientName: document.getElementById('recipientName').value,
                recipientPhone: document.getElementById('recipientPhone').value,
                recipientAddress: document.getElementById('recipientAddress').value,
                recipientAddressDetail: document.getElementById('recipientAddressDetail').value,
                deliveryMessage: document.getElementById('deliveryMessage').value,
                senderPhone: document.getElementById('senderPhone').value,
                senderName: document.getElementById('senderName').value,
                quantity: Number(quantityInput.value),
                itemName: document.getElementById('itemName').value,
            };

            log('주문 등록 시작...', 'info');
            updateStatus('⏳ 주소 확인 및 주문 저장 중... 로젠에 검색 결과가 나타나면 주소를 선택하세요.', 'info');
            document.getElementById('submitBtn').disabled = true;

            try {
                const response = await fetch('/api/submit-order', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(data),
                });

                const result = await response.json();

                if (result.success) {
                    log(result.message, 'success');
                    updateStatus(result.message, 'success');
                    document.getElementById('orderForm').reset();
                    updateFare();
                } else {
                    log('❌ ' + result.error, 'error');
                    updateStatus('❌ 오류: ' + result.error, 'error');
                }
            } catch (error) {
                log('❌ ' + error.message, 'error');
                updateStatus('❌ 오류: ' + error.message, 'error');
            } finally {
                document.getElementById('submitBtn').disabled = false;
            }
        });

        document.getElementById('clearBtn').addEventListener('click', () => {
            document.getElementById('orderForm').reset();
            updateFare();
            log('🗑️ 폼이 초기화되었습니다', 'info');
        });

        // 페이지 로드 시 상태 확인
        window.addEventListener('load', async () => {
            log('🔄 상태 확인 중...', 'info');
            try {
                const response = await fetch('/api/status');
                const result = await response.json();
                updateStatus(result.message, result.ready ? 'success' : 'info');
            } catch (error) {
                log('상태 확인 실패: ' + error.message, 'error');
            }
        });
    </script>
</body>
</html>
    `;
    return ui;
}

/**
 * Playwright 초기화
 */
async function initBrowser() {
    try {
        console.log('🚀 브라우저 시작...');
        browser = await chromium.launch({
            channel: 'chrome',
            headless: CONFIG.headless,
        });

        const context = await browser.newContext();
        page = await context.newPage();

        console.log('✅ 브라우저 준비 완료');
        return true;
    } catch (error) {
        console.error('❌ 브라우저 초기화 실패:', error.message);
        return false;
    }
}

/**
 * ilogen 페이지 이동
 */
async function navigateToIlogen() {
    try {
        console.log('📖 ilogen 페이지 로드 중...');
        await page.goto(`${CONFIG.baseUrl}/common/html/main.html`, {
            waitUntil: 'domcontentloaded',
            timeout: 30000,
        });
        console.log('✅ ilogen 페이지 로드 완료');
        return true;
    } catch (error) {
        console.error('❌ 페이지 로드 실패:', error.message);
        return false;
    }
}

/**
 * 주문 정보 저장
 */
async function waitForCustomerLookup(orderFrame) {
    const deadline = Date.now() + 15000;
    const popup = orderFrame.locator('#popupModal_MultiCust');
    while (Date.now() < deadline) {
        if (await popup.count() === 0) return;
        if (await popup.isVisible()) {
            const closeButton = popup.locator('.closeBtn[onclick^="fn_pop701Close"]');
            await closeButton.click({ timeout: 5000 });
        } else if (await popup.getAttribute('running') !== 'running') {
            return;
        }
        await new Promise(resolve => setTimeout(resolve, 100));
    }
    throw new Error('다수고객관리 창을 닫지 못했습니다. 로젠 창을 확인해주세요. 저장은 실행되지 않았습니다.');
}

async function recoverAddressLookup(orderFrame) {
    const dialogs = orderFrame.locator('.modalContainer, [role="dialog"], [id^="popupModal"]')
        .filter({ hasText: /주소\s*(?:검색|입력)\s*\((?:입력|결과)\)/ }).filter({ visible: true });
    if (await dialogs.count() !== 1) throw new Error('주소 검색 창을 유일하게 확인할 수 없습니다.');
    const dialog = dialogs.first();
    const close = dialog.locator('.closeBtn[onclick*="fn_comm_popClose"]');
    if (await close.count() !== 1) throw new Error('주소 검색 창의 닫기 버튼을 확인할 수 없습니다.');
    await close.click({ timeout: 5000 });
    await dialog.waitFor({ state: 'hidden', timeout: 5000 });
    const newButton = orderFrame.locator('button[onclick="fn_initRegist(\'ALL\')"]:visible');
    if (await newButton.count() !== 1) throw new Error('로젠 신규 버튼을 확인할 수 없습니다.');
    await newButton.click({ timeout: 5000 });
    await orderFrame.waitForFunction(() =>
        typeof gGubun !== 'undefined' && gGubun === 'S' &&
        typeof saveFlag !== 'undefined' && !saveFlag &&
        document.querySelector('#strRcvCustNm')?.value === '' &&
        document.querySelector('#strRcvCustAddr2')?.value === '',
    null, { timeout: 10000 });
}

const PROVINCE_NAMES = {
    경상남: '경남', 경상북: '경북', 충청남: '충남', 충청북: '충북',
    전라남: '전남', 전라북: '전북',
};

function normalizeProvince(value) {
    const name = value.replace(/(?:특별자치도|특별자치시|특별시|광역시|도)$/, '');
    return PROVINCE_NAMES[name] || name;
}

function sameRoadAddress(expected, actual) {
    const pattern = /^(.+?)\s+([가-힣0-9·.\-]+(?:대로|로|길))\s+(\d+(?:-\d+)?)(?=$|[\s(,])/;
    const left = pattern.exec(expected.trim());
    const right = pattern.exec(actual.trim());
    if (!left || !right) return false;
    const normalizeRegion = region => {
        const parts = region.trim().split(/\s+/);
        parts[0] = normalizeProvince(parts[0]);
        return parts.join(' ');
    };
    return normalizeRegion(left[1]) === normalizeRegion(right[1]) && left[2] === right[2] && left[3] === right[3];
}

async function resolveAddressLookup(orderFrame, data, timeout = 30000) {
    const road = /^(.+?)\s+([가-힣0-9·.\-]+(?:대로|로|길))\s+(\d+(?:-\d+)?)$/.exec(data.recipientAddress.trim());
    const unit = /(?:^|\s)(\d+)\s*동\s*\d+\s*호/.exec(data.recipientAddressDetail);
    const emptyUnit = !hasBuildingOrUnit(data.recipientAddressDetail);
    const search = road && (unit || emptyUnit) ? {
        region: road[1], road: road[2], number: road[3], building: unit ? unit[1] : '',
        detail: unit ? data.recipientAddressDetail.slice(unit.index).trim() : data.recipientAddressDetail,
        provinceNames: PROVINCE_NAMES,
    } : null;
    const deadline = Date.now() + timeout;
    let resultDeadline;
    while (Date.now() < deadline) {
        const dialog = orderFrame.locator('.modalContainer, [role="dialog"], [id^="popupModal"]')
            .filter({ hasText: /주소\s*(?:검색|입력)\s*\((?:입력|결과)\)/ }).filter({ visible: true });
        const rows = orderFrame.locator('tr.IBDataRow:visible').filter({
            has: orderFrame.locator('td[class*="strcNum"]'),
        });
        if (!resultDeadline && (await dialog.count() > 0 || await rows.count() > 0)) resultDeadline = Date.now() + 10000;
        if (resultDeadline && Date.now() >= resultDeadline) throw new Error('주소 검색 창에서 10초가 지나 처리를 중단했습니다.');
        const resolved = await orderFrame.evaluate(() => {
            const zip = document.getElementById('strRcvZipCd');
            const address = document.getElementById('strRcvCustAddr1');
            const building = document.getElementById('strRcvBldgCd');
            const branch = document.getElementById('strDlvBranNm');
            return zip && /^\d{5}$/.test(zip.value.trim()) && address && address.value.trim() &&
                building && building.value.trim() && branch && branch.value.trim();
        });
        if (resolved) return data.recipientAddressDetail;
        if (search) {
            const matches = await rows.evaluateAll((elements, expected) => {
                const normalizeProvince = value => {
                    const name = value.replace(/(?:특별자치도|특별자치시|특별시|광역시|도)$/, '');
                    return expected.provinceNames[name] || name;
                };
                const parts = expected.region.trim().split(/\s+/);
                const province = normalizeProvince(parts.shift());
                const district = parts.join(' ');
                const cell = (row, name) => [...row.querySelectorAll(':scope > td')]
                    .find(td => [...td.classList].some(className => new RegExp(`^HideCol\\d+${name}$`).test(className)))?.textContent.trim();
                return elements.map((row, index) => {
                    const rowDistrict = cell(row, 'sigunguNam');
                    const rowProvince = cell(row, 'sidoNam');
                    if (!rowProvince || normalizeProvince(rowProvince) !== province || !rowDistrict ||
                        !(district === rowDistrict || district.startsWith(`${rowDistrict} `)) ||
                        cell(row, 'dongRoadNam') !== expected.road || cell(row, 'strcNum') !== expected.number ||
                        (expected.building && cell(row, 'bldgDtlInf') !== expected.building)) return null;
                    const name = cell(row, 'bldgNam');
                    if (expected.building && !name) return null;
                    return { index, name: name || '', building: cell(row, 'bldgDtlInf') || '' };
                }).filter(Boolean);
            }, search);
            if (matches.length === 1 || (emptyUnit && matches.length > 0)) {
                const match = emptyUnit ? matches.find(item => !item.building) || matches[0] : matches[0];
                const fullDetail = emptyUnit || !match.name || data.recipientAddressDetail.includes(match.name)
                    ? data.recipientAddressDetail : `${match.name} ${data.recipientAddressDetail}`.trim();
                if (fullDetail.length > 50) throw new Error('로젠 상세주소는 50자까지 입력할 수 있습니다.');
                const remaining = () => Math.max(1, Math.min(5000, deadline - Date.now(), (resultDeadline || deadline) - Date.now()));
                const detailInput = orderFrame.locator('#commAddr2:visible');
                const confirm = orderFrame.locator('#btnCommAddrConfim:visible');
                // IBSheet 포커스 오버레이가 셀을 가리므로 강제 더블클릭하고, 상세주소창이 열릴 때까지 후보를 바꿔 시도한다.
                const cellSelector = emptyUnit ? 'td[class*="strcNum"]' : 'td[class*="bldgDtlInf"]';
                const candidates = emptyUnit
                    ? [match, ...matches.filter(item => item !== match)].reverse().sort((a, b) => !b.building - !a.building)
                    : [match];
                let opened = false;
                for (const candidate of candidates) {
                    try {
                        await rows.nth(candidate.index).locator(cellSelector).first().dblclick({ force: true, timeout: Math.min(3000, remaining()) });
                        await detailInput.waitFor({ state: 'visible', timeout: Math.min(2500, remaining()) });
                        opened = true;
                        break;
                    } catch (error) {
                        if (Date.now() >= deadline) throw error;
                    }
                }
                if (!opened) throw new Error('주소 결과 행을 더블클릭해도 상세주소 입력창이 열리지 않았습니다.');
                if (await detailInput.count() !== 1 || await confirm.count() !== 1) throw new Error('주소 상세 입력창을 유일하게 확인할 수 없습니다.');
                await detailInput.fill(search.detail, { timeout: remaining() });
                await confirm.click({ timeout: remaining() });
                await orderFrame.waitForFunction(() => {
                    const zip = document.getElementById('strRcvZipCd');
                    return zip && /^\d{5}$/.test(zip.value.trim()) &&
                        document.getElementById('strRcvCustAddr1')?.value.trim() &&
                        document.getElementById('strRcvBldgCd')?.value.trim() &&
                        document.getElementById('strDlvBranNm')?.value.trim();
                }, null, { timeout: remaining() });
                if (!sameRoadAddress(data.recipientAddress, await orderFrame.locator('#strRcvCustAddr1').inputValue())) {
                    throw new Error('선택된 로젠 주소가 요청한 주소와 일치하지 않습니다.');
                }
                return fullDetail;
            }
        }
        await orderFrame.waitForTimeout(100);
    }
    throw new Error('주소 검색 결과를 확인하지 못했습니다.');
}

async function submitOrder(data, pageOverride = page) {
    let saveStarted = false;
    let saveRejected = false;
    try {
        const page = pageOverride;
        console.log('🔍 주문 입력 준비 시작');

        if (!page) {
            throw new Error('페이지가 준비되지 않았습니다');
        }

        console.log('📍 메뉴 네비게이션...');
        if (!await page.$('iframe[src*="lrm01f0050"]')) {
            for (const menuText of ['예약관리', '주문등록/출력(단건)']) {
                await page.waitForFunction((text) => {
                    return Array.from(document.querySelectorAll('.aside-menu a, .aside-menu button, .aside-menu li, .aside-menu [role="button"]'))
                        .some(element => element.textContent.trim() === text);
                }, menuText, { timeout: 15000 });
                await page.evaluate((text) => {
                    const items = Array.from(document.querySelectorAll('.aside-menu a, .aside-menu button, .aside-menu li, .aside-menu [role="button"]'));
                    const matches = items.filter(element => element.textContent.trim() === text);
                    matches[matches.length - 1].click();
                }, menuText);
            }
        }
        await page.waitForFunction(() => {
            const iframe = document.querySelector('iframe[src*="lrm01f0050"]');
            return iframe && iframe.contentDocument && iframe.contentDocument.getElementById('strRcvZipCd');
        }, null, { timeout: 15000 });
        const orderFrame = page.frames().find(frame => frame.url().includes('/lrm01f0050.html'));
        if (!orderFrame) {
            throw new Error('주문등록 화면을 찾을 수 없습니다');
        }
        if (refreshPending) {
            const refreshed = await orderFrame.evaluate(() =>
                typeof gGubun !== 'undefined' && gGubun === 'S' &&
                typeof saveFlag !== 'undefined' && !saveFlag &&
                document.querySelector('#strRcvCustNm')?.value === ''
            );
            if (!refreshed) {
                throw new Error('이전 주문 저장 후 로젠 화면이 아직 초기화되지 않았습니다. 확인 후 다시 시도하세요.');
            }
            refreshPending = false;
        }
        const isNewOrder = await orderFrame.evaluate(() => typeof gGubun !== 'undefined' && gGubun === 'S' && typeof saveFlag !== 'undefined' && !saveFlag);
        if (!isNewOrder) {
            throw new Error('로젠 주문등록 화면에서 신규(F3)를 눌러 새 주문을 준비해주세요');
        }

        await orderFrame.evaluate(() => {
            const active = document.activeElement;
            if (active && ['strRcvCustTelNo', 'strRcvCustNm', 'strSndCustTelNo', 'strSndCustNm'].includes(active.id)) {
                active.blur();
            }
        });
        await waitForCustomerLookup(orderFrame);

        const fields = [
            ['strRcvCustTelNo', data.recipientPhone],
            ['strRcvCustNm', data.recipientName],
            ['strDlvMsg', data.deliveryMessage],
            ['strSndCustTelNo', data.senderPhone],
            ['strSndCustNm', data.senderName],
            ['strQty', String(data.quantity)],
            ['strTotPrice', String(data.quantity * 3150)],
            ['strItemNm', data.itemName],
        ];
        await orderFrame.evaluate((values) => {
            for (const [id, value] of values) {
                const input = document.getElementById(id);
                if (!input) throw new Error(`로젠 입력 필드를 찾을 수 없습니다: ${id}`);
                if ((input.disabled || input.readOnly) && input.value !== value) {
                    throw new Error(`로젠 입력 필드를 수정할 수 없습니다: ${id}`);
                }
            }
            for (const id of ['strRcvCustAddr1', 'strRcvCustAddr2', 'strRcvBldgCd', 'strDlvBranCd', 'strDlvBranNm']) {
                const input = document.getElementById(id);
                if (!input) throw new Error(`로젠 주소 필드를 찾을 수 없습니다: ${id}`);
                input.value = '';
            }
            for (const [id, value] of values) {
                const input = document.getElementById(id);
                if (!input.disabled && !input.readOnly) {
                    input.value = value;
                    input.dispatchEvent(new Event('input', { bubbles: true }));
                    input.dispatchEvent(new Event('change', { bubbles: true }));
                }
            }
        }, fields);

        const zipInput = orderFrame.locator('#strRcvZipCd');
        const searchAddress = data.recipientAddress.replace(
            /^(?:경기도|강원도|강원특별자치도|충청북도|충청남도|전라북도|전북특별자치도|전라남도|경상북도|경상남도|제주도|제주특별자치도|경기|강원|충북|충남|전북|전남|경북|경남|제주)\s+(?=[가-힣]+(?:시|군|구)\s)/,
            ''
        );
        await zipInput.fill(searchAddress);
        await waitForCustomerLookup(orderFrame);
        await zipInput.press('Tab');

        let addressDetail;
        try {
            addressDetail = await resolveAddressLookup(orderFrame, data);
        } catch (error) {
            try {
                await recoverAddressLookup(orderFrame);
            } catch (recoveryError) {
                return { success: false, outcome: 'failed', requiresAttention: true,
                    error: `주소 검색 실패: ${error.message} 화면을 초기화하지 못했습니다: ${recoveryError.message} 저장은 실행되지 않았습니다.` };
            }
            throw new Error(`주소 검색 실패: ${error.message} 창을 닫고 신규 주문을 준비했습니다. 저장은 실행되지 않았습니다.`);
        }
        await waitForCustomerLookup(orderFrame);
        await orderFrame.locator('#strRcvCustAddr2').fill(addressDetail);
        await waitForCustomerLookup(orderFrame);
        await orderFrame.evaluate((values) => {
            for (const [id, expected] of values) {
                const input = document.getElementById(id);
                let actual = input ? input.value : '';
                let value = expected;
                if (['strQty', 'strTotPrice'].includes(id)) {
                    actual = actual.replace(/,/g, '');
                } else if (['strRcvCustTelNo', 'strSndCustTelNo'].includes(id)) {
                    actual = actual.replace(/\D/g, '');
                    value = value.replace(/\D/g, '');
                }
                if (actual !== value) {
                    throw new Error(`로젠 입력값이 일치하지 않습니다: ${id}. 저장은 실행되지 않았습니다.`);
                }
            }
        }, [...fields, ['strRcvCustAddr2', addressDetail]]);

        const saveButton = orderFrame.locator('button[onclick="fn_save()"]');
        if (await saveButton.count() !== 1) {
            throw new Error('로젠 저장 버튼을 찾지 못했습니다. 저장은 실행되지 않았습니다.');
        }
        const successModal = orderFrame.locator('.modalContainer').filter({
            has: orderFrame.locator('.conts-tit:text-is("MSG012")'),
        });
        if (await successModal.count() !== 0) {
            throw new Error('이전 로젠 처리 완료창을 먼저 확인해주세요. 저장은 실행되지 않았습니다.');
        }
        let response;
        try {
            saveStarted = true;
            [response] = await Promise.all([
                page.waitForResponse(response => {
                    const url = new URL(response.url());
                    return url.origin === CONFIG.baseUrl && response.request().frame() === orderFrame &&
                        response.request().method() === 'POST' &&
                        (url.pathname.endsWith('/lrm01b0050/saveResv') || url.pathname.endsWith('/lrm01b0070/saveResv'));
                }, { timeout: 30000 }),
                saveButton.click({ timeout: 5000 }),
            ]);
        } catch (error) {
            console.error('로젠 저장 요청 확인 오류:', error.message);
            throw new Error('저장 결과를 확인하지 못했습니다. 로젠 창의 필수항목이나 확인 메시지를 확인하고, 재시도 전 주문 목록에서 중복 저장 여부를 확인하세요.');
        }
        if (!response.ok()) {
            throw new Error(`로젠 저장 응답 오류 (HTTP ${response.status()}). 재시도 전 주문 목록에서 저장 여부를 확인하세요.`);
        }
        let saveResult;
        try {
            saveResult = await response.json();
        } catch (error) {
            throw new Error('로젠 저장 응답을 읽지 못했습니다. 재시도 전 주문 목록에서 저장 여부를 확인하세요.');
        }
        if (!saveResult || Number(saveResult.rtnNo) !== 99) {
            saveRejected = !!(saveResult && saveResult.rtnNo !== undefined);
            throw new Error(saveResult && saveResult.rtnMsg ? `로젠 저장 실패: ${saveResult.rtnMsg}` : '로젠 저장 응답을 확인하지 못했습니다. 재시도 전 주문 목록을 확인하세요.');
        }
        refreshPending = true;
        try {
            const confirmButton = successModal.locator('button[id^="btn-popupModal"]');
            await confirmButton.click({ timeout: 10000 });
            await successModal.waitFor({ state: 'hidden', timeout: 5000 });
        } catch (error) {
            console.error('저장 성공 확인창 처리 실패:', error.message);
            return {
                success: true,
                requiresAttention: true,
                message: '주문은 저장됐지만 로젠 확인창을 닫지 못했습니다. 중복 저장하지 말고 로젠 창에서 확인을 눌러주세요.',
            };
        }
        try {
            await orderFrame.waitForFunction(() =>
                typeof gGubun !== 'undefined' && gGubun === 'S' &&
                typeof saveFlag !== 'undefined' && !saveFlag &&
                document.querySelector('#strRcvCustNm')?.value === '',
            null, { timeout: 15000 });
            refreshPending = false;
        } catch (error) {
            console.error('저장 후 로젠 화면 초기화 확인 실패:', error.message);
            return {
                success: true,
                requiresAttention: true,
                message: '주문은 저장됐지만 다음 주문 화면의 초기화를 확인하지 못했습니다. 로젠 창을 확인해주세요.',
            };
        }
        return {
            success: true,
            message: '로젠 주문 저장과 확인창 처리가 완료되었습니다.',
        };
    } catch (error) {
        console.error('❌ 주문 저장 실패:', error.message);
        return {
            success: false,
            error: error.message,
            outcome: !saveStarted || saveRejected ? 'failed' : 'unknown',
        };
    }
}

/**
 * API 엔드포인트
 */
app.get('/', (req, res) => {
    res.send(createUI());
});

app.get('/api/status', (req, res) => {
    const ready = browser && page;
    res.json({
        service: 'ilogen-order-automation',
        ready: !!ready,
        message: ready ? '✅ 시스템 준비 완료' : '⏳ 시스템 준비 중...',
    });
});

app.post('/api/submit-order', async (req, res) => {
    const {
        recipientName, recipientPhone, recipientAddress, recipientAddressDetail,
        deliveryMessage, senderPhone, senderName, quantity, itemName,
    } = req.body || {};

    if (![recipientName, recipientPhone, recipientAddress, senderPhone, senderName, itemName]
        .every(value => typeof value === 'string' && value.trim() && !value.includes('(없음)')) ||
        ![recipientAddressDetail, deliveryMessage].every(value => typeof value === 'string')) {
        return res.status(400).json({
            success: false,
            error: '필수 항목을 입력해주세요',
        });
    }
    if (!Number.isSafeInteger(quantity) || quantity < 1 || quantity > 31746 ||
        recipientAddressDetail.length > 50 || deliveryMessage.length > 100 ||
        senderName.trim().length > 25 || itemName.trim().length > 1000) {
        return res.status(400).json({
            success: false,
            error: '수량 또는 입력 항목의 길이를 확인해주세요',
        });
    }

    if (orderInProgress) {
        return res.status(409).json({ success: false, error: '다른 주문을 처리 중입니다. 완료 후 다시 시도하세요.' });
    }
    orderInProgress = true;
    try {
        const result = await submitOrder({
            recipientName: recipientName.trim(),
            recipientPhone: recipientPhone.trim(),
            recipientAddress: recipientAddress.trim(),
            recipientAddressDetail: recipientAddressDetail.trim(),
            deliveryMessage: deliveryMessage.trim(),
            senderPhone: senderPhone.trim(),
            senderName: senderName.trim(),
            quantity,
            itemName: itemName.trim(),
        });
        res.json(result);
    } finally {
        orderInProgress = false;
    }
});

/**
 * 서버 시작
 */
async function start() {
    // 퍼블릭 폴더 생성
    const publicDir = path.join(__dirname, 'public');
    if (!fs.existsSync(publicDir)) {
        fs.mkdirSync(publicDir, { recursive: true });
    }

    // 브라우저 초기화
    const browserReady = await initBrowser();
    if (!browserReady) {
        console.error('❌ 브라우저 초기화 실패');
        process.exit(1);
    }

    // ilogen 페이지 로드
    const pageReady = await navigateToIlogen();
    if (!pageReady) {
        console.error('❌ ilogen 페이지 로드 실패');
        await browser.close();
        process.exit(1);
    }

    // 서버 시작
    app.listen(CONFIG.port, '127.0.0.1', () => {
        console.log('');
        console.log('════════════════════════════════════════════════════════════');
        console.log('🎯 ilogen 자동 주문등록 시스템 시작');
        console.log('════════════════════════════════════════════════════════════');
        console.log('');
        console.log(`🌐 웹 UI: http://localhost:${CONFIG.port}`);
        console.log(`🔗 ilogen: ${CONFIG.baseUrl}`);
        console.log('');
        console.log('📝 사용방법:');
        console.log('   1. 웹 브라우저에서 http://localhost:3000 접속');
        console.log('   2. 수하인, 송하인, 운임 및 물품 정보 입력');
        console.log('   3. "주문 저장" 버튼 클릭');
        console.log('   4. 주소 검색과 로젠 저장 결과를 확인합니다');
        console.log('');
        console.log('⏹️  종료: Ctrl+C');
        console.log('════════════════════════════════════════════════════════════');
        console.log('');
    });
}

// 시작
if (require.main === module) {
    start().catch(console.error);

    process.on('SIGINT', async () => {
        console.log('\n⏹️  시스템 종료 중...');
        if (browser) {
            await browser.close();
        }
        process.exit(0);
    });
}

module.exports = { submitOrder, recoverAddressLookup, resolveAddressLookup };
