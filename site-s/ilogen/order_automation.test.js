'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { submitOrder, recoverAddressLookup, resolveAddressLookup } = require('./order_automation');

const order = {
    recipientName: 'Recipient',
    recipientPhone: '01011112222',
    recipientAddress: 'Road address',
    recipientAddressDetail: 'Unit 4',
    deliveryMessage: 'Leave at door',
    senderPhone: '01022223333',
    senderName: 'Sender',
    quantity: 2,
    itemName: 'Item',
};

async function runFixture(customerMode, saveResult, verify, fixtureOrder = order, addressMode = 'direct') {
    const browser = await chromium.launch({ channel: 'chrome', headless: true });
    try {
        const page = await browser.newPage();
        await page.route('https://logis.ilogen.com/**', async route => {
            const url = route.request().url();
            if (url.endsWith('/lrm01b0050/saveResv')) {
                return route.fulfill({ contentType: 'application/json', body: JSON.stringify(saveResult) });
            }
            if (url.endsWith('/lrm01f0050.html')) {
                return route.fulfill({
                    contentType: 'text/html; charset=utf-8',
                    body: `
                        <script>
                            let gGubun = 'S';
                            let saveFlag = false;
                            window.addressMode = ${JSON.stringify(addressMode)};
                            function lookup() {
                                const popup = document.querySelector('#popupModal_MultiCust');
                                popup.setAttribute('running', 'running');
                                setTimeout(() => {
                                    if (${JSON.stringify(customerMode)} === 'multiple') {
                                        popup.innerHTML = '<button class="closeBtn" onclick="fn_pop701Close();">close</button>';
                                        popup.style.display = 'block';
                                    } else {
                                        document.querySelector('#strRcvCustNm').value = 'matched customer';
                                        popup.setAttribute('running', '');
                                    }
                                }, 100);
                            }
                            function fn_pop701Close() {
                                window.customerClosed = true;
                                document.querySelector('#strRcvCustNm').value = 'matched customer';
                                const popup = document.querySelector('#popupModal_MultiCust');
                                popup.setAttribute('running', '');
                                popup.style.display = 'none';
                            }
                            function selectAddress(input) {
                                window.searchAddress = input.value;
                                if (window.addressMode === 'stuck') {
                                    document.querySelector('#popupModal_Address').style.display = 'block';
                                } else if (window.addressMode === 'grid' || window.addressMode === 'blankGrid' || window.addressMode === 'mismatchGrid' || window.addressMode === 'houseGrid') {
                                    if (window.addressMode === 'blankGrid') {
                                        document.querySelector('.HideCol8sigunguNam').textContent = '파주시';
                                        document.querySelector('.HideCol8dongRoadNam').textContent = '검산로';
                                        document.querySelector('.HideCol8strcNum').textContent = '301-50';
                                        document.querySelector('.HideCol8bldgNam').textContent = '';
                                        document.querySelector('.HideCol8bldgDtlInf').textContent = '';
                                    } else if (window.addressMode === 'houseGrid') {
                                        document.querySelector('.HideCol8sidoNam').textContent = '경남';
                                        document.querySelector('.HideCol8sigunguNam').textContent = '김해시';
                                        document.querySelector('.HideCol8dongRoadNam').textContent = '가락로164번길';
                                        const number = document.querySelector('.HideCol8strcNum');
                                        number.textContent = '22';
                                        number.className = 'IBClassReadOnly HideCol13strcNum';
                                        number.addEventListener('dblclick', event => { window.clickedCell = event.target.className; });
                                        document.querySelector('.HideCol8bldgNam').remove();
                                        document.querySelector('.HideCol8bldgDtlInf').remove();
                                    }
                                    document.querySelector('#addressResults').style.display = 'block';
                                } else {
                                    input.value = '12345';
                                    document.querySelector('#strRcvCustAddr1').value = 'Address';
                                    document.querySelector('#strRcvBldgCd').value = 'building';
                                    document.querySelector('#strDlvBranNm').value = 'branch';
                                }
                            }
                            function fn_comm_popClose() { document.querySelector('#popupModal_Address').style.display = 'none'; }
                            function fn_initRegist() {
                                document.querySelector('#strRcvCustNm').value = '';
                                document.querySelector('#strRcvCustAddr2').value = '';
                                window.addressMode = 'direct';
                            }
                            function confirmAddress() {
                                window.savedAddressDetail = document.querySelector('#commAddr2').value;
                                document.querySelector('#strRcvZipCd').value = '15802';
                                document.querySelector('#strRcvCustAddr1').value = window.addressMode === 'blankGrid'
                                    ? '경기 파주시 검산로 301-50(검산동)'
                                    : window.addressMode === 'houseGrid' ? '경남 김해시 가락로164번길 22(대성동)'
                                    : window.addressMode === 'mismatchGrid' ? '경기 군포시 고산로677번길 13' : '경기 군포시 고산로677번길 12(산본동 1059)';
                                document.querySelector('#strRcvBldgCd').value = 'building';
                                document.querySelector('#strDlvBranNm').value = '서군포';
                                document.querySelector('#addressResults').style.display = 'none';
                                document.querySelector('#addressDetail').style.display = 'none';
                            }
                            function fn_save() {
                                window.savedValues = {
                                    name: document.querySelector('#strRcvCustNm').value,
                                    detail: document.querySelector('#strRcvCustAddr2').value,
                                    price: document.querySelector('#strTotPrice').value,
                                };
                                fetch('/lrm01b0050/saveResv', { method: 'POST' })
                                    .then(response => response.json())
                                    .then(result => {
                                        const modal = document.createElement('div');
                                        modal.className = 'modalContainer';
                                        modal.innerHTML = '<span class="conts-tit">' +
                                            (result.rtnNo === 99 ? 'MSG012' : 'MSG000') +
                                            '</span><button id="btn-popupModal1">OK</button>';
                                        modal.querySelector('button').addEventListener('mouseup', () => {
                                            window.confirmed = true;
                                            document.querySelector('#strRcvCustNm').value = '';
                                            modal.remove();
                                        });
                                        document.body.append(modal);
                                    });
                            }
                        </script>
                        <div id="popupModal_MultiCust" style="display:none"></div>
                        <div id="popupModal_Address" style="display:none">주소 검색(결과)
                            <div class="closeBtn" onclick="fn_comm_popClose('none')">닫기</div>
                        </div>
                        <input id="strRcvCustTelNo">
                        <input id="strRcvCustNm" onblur="lookup()">
                        <input id="strDlvMsg"><input id="strSndCustTelNo"><input id="strSndCustNm">
                        <input id="strQty"><input id="strTotPrice"><input id="strItemNm">
                        <input id="strRcvZipCd" onblur="selectAddress(this)">
                        <input id="strRcvCustAddr1" disabled><input id="strRcvCustAddr2">
                        <input id="strRcvBldgCd"><input id="strDlvBranCd"><input id="strDlvBranNm">
                        <table id="addressResults" style="display:none"><tbody>
                            <tr class="IBDataRow" ondblclick="document.querySelector('#addressDetail').style.display='block'">
                                <td class="HideCol8sidoNam">경기</td><td class="HideCol8sigunguNam">군포시</td>
                                <td class="HideCol8dongRoadNam">고산로677번길</td><td class="HideCol8strcNum">12</td>
                                <td class="HideCol8bldgNam">동백(우성)아파트</td><td class="HideCol8bldgDtlInf">1311</td>
                            </tr>
                        </tbody></table>
                        <div id="addressDetail" style="display:none"><input id="commAddr2">
                            <button id="btnCommAddrConfim" onclick="confirmAddress()">확인</button>
                        </div>
                        <button onclick="fn_initRegist('ALL')">신규(F3)</button>
                        <button onclick="fn_save()">save</button>`,
                });
            }
            return route.fulfill({
                contentType: 'text/html',
                body: '<iframe src="/lrm01f0050.html"></iframe>',
            });
        });
        await page.goto('https://logis.ilogen.com/');
        const frame = page.frames().find(item => item.url().includes('lrm01f0050'));
        await frame.locator('#strRcvCustNm').focus();
        const result = await submitOrder(fixtureOrder, page);
        await verify(result, frame, page);
    } finally {
        await browser.close();
    }
}

test('closes multiple-customer popup, preserves entered data and confirms save', async () => {
    await runFixture('multiple', { rtnNo: 99 }, async (result, frame) => {
        assert.equal(result.success, true);
        assert.equal(await frame.evaluate(() => window.customerClosed), true);
        const values = await frame.evaluate(() => window.savedValues);
        assert.equal(values.name, order.recipientName);
        assert.equal(values.detail, order.recipientAddressDetail);
        assert.equal(values.price, '6300');
        assert.equal(await frame.evaluate(() => window.confirmed), true);
    });
});

test('saves the selected apartment and unit in the order', async () => {
    const data = { ...order, recipientAddress: '경기도 군포시 고산로677번길 12', recipientAddressDetail: '1311동 1203호' };
    await runFixture('single', { rtnNo: 99 }, async (result, frame) => {
        assert.equal(result.success, true);
        assert.equal(await frame.evaluate(() => window.savedAddressDetail), '1311동 1203호');
        assert.equal(await frame.evaluate(() => window.savedValues.detail), '동백(우성)아파트 1311동 1203호');
    }, data, 'grid');
});

test('does not duplicate a building name already present in the ERP address', async () => {
    const data = { ...order, recipientAddress: '경기도 군포시 고산로677번길 12', recipientAddressDetail: '동백(우성)아파트 1311동 1203호' };
    await runFixture('single', { rtnNo: 99 }, async (result, frame) => {
        assert.equal(result.success, true);
        assert.equal(await frame.evaluate(() => window.savedAddressDetail), '1311동 1203호');
        assert.equal(await frame.evaluate(() => window.savedValues.detail), data.recipientAddressDetail);
    }, data, 'grid');
});

test('saves an address with no unit using a blank building result', async () => {
    const data = { ...order, recipientAddress: '경기도 파주시 검산로 301-50', recipientAddressDetail: '' };
    await runFixture('single', { rtnNo: 99 }, async (result, frame) => {
        assert.equal(result.success, true);
        assert.equal(await frame.evaluate(() => window.savedAddressDetail), '');
        assert.equal(await frame.evaluate(() => window.savedValues.detail), '');
    }, data, 'blankGrid');
});

test('searches without the province and enters house detail in the result dialog', async () => {
    const data = { ...order, recipientAddress: '경상남도 김해시 가락로164번길 22', recipientAddressDetail: '(대성동) 단독주택 1층' };
    await runFixture('single', { rtnNo: 99 }, async (result, frame) => {
        assert.equal(result.success, true);
        assert.equal(await frame.evaluate(() => window.searchAddress), '김해시 가락로164번길 22');
        assert.match(await frame.evaluate(() => window.clickedCell), /HideCol13strcNum/);
        assert.equal(await frame.evaluate(() => window.savedAddressDetail), data.recipientAddressDetail);
        assert.equal(await frame.evaluate(() => window.savedValues.detail), data.recipientAddressDetail);
    }, data, 'houseGrid');
});

test('enters house detail on the order form when the address resolves without a result dialog', async () => {
    const data = { ...order, recipientAddress: '경상남도 김해시 가락로164번길 22', recipientAddressDetail: '(대성동) 단독주택 1층' };
    await runFixture('single', { rtnNo: 99 }, async (result, frame) => {
        assert.equal(result.success, true);
        assert.equal(await frame.evaluate(() => window.searchAddress), '김해시 가락로164번길 22');
        assert.equal(await frame.evaluate(() => window.savedAddressDetail), undefined);
        assert.equal(await frame.evaluate(() => window.savedValues.detail), data.recipientAddressDetail);
    }, data);
});

test('does not save when the selected address differs from the requested address', async () => {
    const data = { ...order, recipientAddress: '경기도 군포시 고산로677번길 12', recipientAddressDetail: '1311동 1203호' };
    await runFixture('single', { rtnNo: 99 }, async (result, frame) => {
        assert.equal(result.success, false);
        assert.equal(result.outcome, 'failed');
        assert.equal(await frame.evaluate(() => window.savedValues), undefined);
    }, data, 'mismatchGrid');
});

test('preserves entered name after a single-customer lookup', async () => {
    await runFixture('single', { rtnNo: 99 }, async (result, frame) => {
        assert.equal(result.success, true);
        assert.equal(await frame.evaluate(() => window.savedValues.name), order.recipientName);
        assert.equal(await frame.evaluate(() => window.confirmed), true);
    });
});

test('processes another order only after the previous form was refreshed', async () => {
    await runFixture('single', { rtnNo: 99 }, async (result, frame, page) => {
        assert.equal(result.success, true);
        const second = await submitOrder({ ...order, recipientName: 'Another' }, page);
        assert.equal(second.success, true);
        assert.equal(await frame.evaluate(() => window.savedValues.name), 'Another');
    });
});

test('does not confirm a save failure modal', async () => {
    await runFixture('single', { rtnNo: 0, rtnMsg: 'rejected' }, async (result, frame) => {
        assert.equal(result.success, false);
        assert.match(result.error, /rejected/);
        await frame.locator('.conts-tit:text-is("MSG000")').waitFor();
        assert.equal(await frame.evaluate(() => window.confirmed), undefined);
    });
});

test('closes a stuck address search and initializes a new order', async () => {
        const browser = await chromium.launch({ channel: 'chrome', headless: true });
        try {
            const page = await browser.newPage();
            await page.setContent(`
                <script>
                    let gGubun = 'S', saveFlag = false;
                    function fn_comm_popClose() { document.querySelector('#popupModal_Address').style.display = 'none'; }
                    function fn_initRegist() {
                        document.querySelector('#strRcvCustNm').value = '';
                        document.querySelector('#strRcvCustAddr2').value = '';
                    }
                </script>
                <div id="popupModal_Address">주소 검색(입력)<div class="closeBtn" onclick="fn_comm_popClose('none')">닫기</div></div>
                <input id="strRcvCustNm" value="old"><input id="strRcvCustAddr2" value="old">
                <button onclick="fn_initRegist('ALL')">신규(F3)</button>
            `);
            await recoverAddressLookup(page);
            assert.equal(await page.locator('#popupModal_Address').isVisible(), false);
            assert.equal(await page.locator('#strRcvCustNm').inputValue(), '');
            await assert.rejects(recoverAddressLookup(page), /유일하게 확인/);
        } finally { await browser.close(); }
});

test('selects the uniquely matching building row and confirms its unit detail', async () => {
    const browser = await chromium.launch({ channel: 'chrome', headless: true });
    try {
        const page = await browser.newPage();
        await page.setContent(`
            <input id="strRcvZipCd" value="경기도 군포시 고산로677번길 12">
            <input id="strRcvCustAddr1"><input id="strRcvBldgCd"><input id="strDlvBranNm">
            <table><tbody><tr class="IBDataRow" ondblclick="showDetail()">
                <td class="HideCol8sidoNam">경기</td><td class="HideCol8sigunguNam">군포시</td>
                <td class="HideCol8dongRoadNam">고산로677번길</td><td class="HideCol8strcNum">12</td>
                <td class="HideCol8bldgNam">동백(우성)아파트</td><td class="HideCol8bldgDtlInf">1311</td>
            </tr></tbody></table>
            <div id="detail" style="display:none">
                <input id="commAddr2"><button id="btnCommAddrConfim" onclick="confirmAddress()">확인</button>
            </div>
            <script>
                function showDetail() { document.querySelector('#detail').style.display = 'block'; }
                function confirmAddress() {
                    window.confirmedDetail = document.querySelector('#commAddr2').value;
                    document.querySelector('#strRcvZipCd').value = '15802';
                    document.querySelector('#strRcvCustAddr1').value = '경기 군포시 고산로677번길 12(산본동 1059)';
                    document.querySelector('#strRcvBldgCd').value = 'building';
                    document.querySelector('#strDlvBranNm').value = '서군포';
                }
            </script>
        `);
        const result = await resolveAddressLookup(page, {
            recipientAddress: '경기도 군포시 고산로677번길 12',
            recipientAddressDetail: '1311동 1203호',
        });
        assert.equal(await page.evaluate(() => window.confirmedDetail), '1311동 1203호');
        assert.equal(result, '동백(우성)아파트 1311동 1203호');
    } finally { await browser.close(); }
});

test('does not select ambiguous or different-address building rows', async () => {
    const browser = await chromium.launch({ channel: 'chrome', headless: true });
    try {
        const page = await browser.newPage();
        await page.setContent(`
            <input id="strRcvZipCd"><input id="strRcvCustAddr1"><input id="strRcvBldgCd"><input id="strDlvBranNm">
            <table><tbody><tr class="IBDataRow" ondblclick="window.clicked = true">
                <td class="HideCol8sidoNam">경기</td><td class="HideCol8sigunguNam">군포시</td>
                <td class="HideCol8dongRoadNam">고산로677번길</td><td class="HideCol8strcNum">12</td>
                <td class="HideCol8bldgNam">동백(우성)아파트</td><td class="HideCol8bldgDtlInf">1311</td>
            </tr></tbody></table>
        `);
        const data = { recipientAddress: '경기도 군포시 고산로677번길 12', recipientAddressDetail: '1311동 1203호' };
        await page.locator('tr.IBDataRow').evaluate(row => row.after(row.cloneNode(true)));
        await assert.rejects(resolveAddressLookup(page, data, 300), /주소 검색 결과/);
        await page.locator('tr.IBDataRow').last().evaluate(row => row.remove());
        await assert.rejects(resolveAddressLookup(page, { ...data, recipientAddress: '경기도 군포시 고산로677번길 13' }, 300), /주소 검색 결과/);
        assert.equal(await page.evaluate(() => window.clicked), undefined);
    } finally { await browser.close(); }
});

test('selects the first matching blank building row when no unit is present', async () => {
    const browser = await chromium.launch({ channel: 'chrome', headless: true });
    try {
        const page = await browser.newPage();
        await page.setContent(`
            <input id="strRcvZipCd"><input id="strRcvCustAddr1"><input id="strRcvBldgCd"><input id="strDlvBranNm">
            <table><tbody>
              <tr class="IBDataRow" ondblclick="window.wrong = true">
                <td class="HideCol8sidoNam">경기</td><td class="HideCol8sigunguNam">파주시</td>
                <td class="HideCol8dongRoadNam">검산로</td><td class="HideCol8strcNum">301-50</td>
                <td class="HideCol8bldgNam">다른 건물</td><td class="HideCol8bldgDtlInf">101</td>
              </tr>
              <tr class="IBDataRow" ondblclick="document.querySelector('#detail').style.display='block'">
                <td class="HideCol8sidoNam">경기</td><td class="HideCol8sigunguNam">파주시</td>
                <td class="HideCol8dongRoadNam">검산로</td><td class="HideCol8strcNum">301-50</td>
                <td class="HideCol8bldgNam">&nbsp;</td><td class="HideCol8bldgDtlInf">&nbsp;</td>
              </tr>
            </tbody></table>
            <div id="detail" style="display:none"><input id="commAddr2">
              <button id="btnCommAddrConfim" onclick="
                window.detail = document.querySelector('#commAddr2').value;
                document.querySelector('#strRcvZipCd').value = '12345';
                document.querySelector('#strRcvCustAddr1').value = '경기 파주시 검산로 301-50(검산동)';
                document.querySelector('#strRcvBldgCd').value = 'building';
                document.querySelector('#strDlvBranNm').value = 'branch';
              ">확인</button>
            </div>
        `);
        const result = await resolveAddressLookup(page, { recipientAddress: '경기도 파주시 검산로 301-50', recipientAddressDetail: '' });
        assert.equal(result, '');
        assert.equal(await page.evaluate(() => window.detail), '');
        assert.equal(await page.evaluate(() => window.wrong), undefined);
    } finally { await browser.close(); }
});

test('times out a visible address result after ten seconds and closes it for the next order', async () => {
    const data = { ...order, recipientAddress: '경기도 파주시 검산로 301-50', recipientAddressDetail: '' };
    const started = Date.now();
    await runFixture('single', { rtnNo: 99 }, async (result, frame, page) => {
        const elapsed = Date.now() - started;
        assert.equal(result.success, false);
        assert.equal(result.outcome, 'failed');
        assert.equal(result.requiresAttention, undefined, JSON.stringify(result));
        assert.ok(elapsed >= 9900 && elapsed < 15000, `elapsed ${elapsed}ms`);
        assert.equal(await frame.locator('#popupModal_Address').isVisible(), false);
        assert.equal(await frame.evaluate(() => window.savedValues), undefined);
        const second = await submitOrder(order, page);
        assert.equal(second.success, true);
        assert.equal(await frame.evaluate(() => window.savedValues.name), order.recipientName);
    }, data, 'stuck');
});
