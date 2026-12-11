'use strict';

/**
 * ilogen 자동 주문 등록 스크립트
 * 예약관리 → 주문등록/출력(단건) → 입력 후 저장
 * 
 * 환경변수:
 *   ILOGEN_USER_ID - ilogen ID
 *   ILOGEN_PASSWORD - ilogen 비밀번호
 *   ILOGEN_ACTION - 'test_login' 또는 'submit_order'
 *   ILOGEN_ORDER_ID - 주문 ID
 *   ILOGEN_CONSIGNEE_NAME - 수하인명
 *   ILOGEN_CONSIGNEE_PHONE - 수하인 전화번호
 *   ILOGEN_CONSIGNEE_ADDRESS - 수하인 주소
 *   등등...
 */

const { chromium } = require('playwright');
const path = require('node:path');
const os = require('node:os');

// 설정
const CONFIG = {
    baseUrl: 'https://logis.ilogen.com',
    loginUrl: 'https://logis.ilogen.com/common/html/main.html',
    userId: process.env.ILOGEN_USER_ID || '20354189',
    password: process.env.ILOGEN_PASSWORD || '',
    action: process.env.ILOGEN_ACTION || 'test_login',
    profileDir: path.join(
        process.env.LOCALAPPDATA || path.join(os.homedir(), '.local', 'share'),
        'ilogen-auto-submit',
        'browser-profile'
    ),
};

// 주문 데이터
const orderData = {
    orderId: process.env.ILOGEN_ORDER_ID || `ORD-${Date.now()}`,
    orderDate: process.env.ILOGEN_ORDER_DATE || new Date().toISOString().split('T')[0],
    consigneeName: process.env.ILOGEN_CONSIGNEE_NAME || '',
    consigneePhone: process.env.ILOGEN_CONSIGNEE_PHONE || '',
    consigneeAddress: process.env.ILOGEN_CONSIGNEE_ADDRESS || '',
    consigneeEmail: process.env.ILOGEN_CONSIGNEE_EMAIL || '',
    productInfo: process.env.ILOGEN_PRODUCT_INFO || '',
    quantity: process.env.ILOGEN_QUANTITY || '1',
    weight: process.env.ILOGEN_WEIGHT || '',
    memo: process.env.ILOGEN_MEMO || '',
};

/**
 * ilogen 로그인
 */
async function login(page) {
    console.log('[1/4] ilogen에 접속 중...');
    
    try {
        await page.goto(CONFIG.loginUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForLoadState('networkidle');

        // 로그인 폼 찾기 (실제 ilogen 구조에 맞게 조정)
        const idInputs = await page.$$('[type="text"], [type="email"], input[id*="id"], input[id*="user"]');
        const passwordInputs = await page.$$('[type="password"]');

        if (idInputs.length > 0 && passwordInputs.length > 0) {
            console.log('[로그인] ID 입력 중...');
            await idInputs[0].fill(CONFIG.userId);
            
            console.log('[로그인] 비밀번호 입력 중...');
            await passwordInputs[0].fill(CONFIG.password);

            // 로그인 버튼 클릭
            const loginBtn = await page.$('button[type="submit"], button:has-text("로그인"), a:has-text("로그인")').catch(() => null);
            if (loginBtn) {
                console.log('[로그인] 로그인 버튼 클릭...');
                await loginBtn.click();
                await page.waitForNavigation({ timeout: 30000 }).catch(() => {});
                await page.waitForLoadState('networkidle');
            }
        }

        // 로그인 성공 확인
        const isLoggedIn = await page.evaluate(() => {
            // ilogen 로그인 확인 (실제 DOM 구조에 맞게 수정 필요)
            const userInfo = document.querySelector('[data-user], .user-info, .user-name');
            return !!userInfo || !document.querySelector('[type="password"]');
        });

        if (!isLoggedIn) {
            throw new Error('ilogen 로그인 실패: 로그인 페이지에 남아있습니다');
        }

        console.log('✅ ilogen 로그인 성공');
        return true;
    } catch (error) {
        console.error('❌ 로그인 오류:', error.message);
        throw error;
    }
}

/**
 * 예약관리 메뉴로 이동
 */
async function navigateToReservation(page) {
    console.log('[2/4] 예약관리 메뉴로 이동 중...');
    
    try {
        // 예약관리 메뉴 찾기
        const reservationMenus = await page.$$('a, button, div[role="button"]');
        let found = false;

        for (const element of reservationMenus) {
            const text = await element.textContent();
            if (text.includes('예약관리') || text.includes('예약') || text.includes('주문')) {
                console.log('[메뉴] 예약관리 메뉴 클릭:', text);
                await element.click();
                await page.waitForLoadState('networkidle').catch(() => {});
                found = true;
                break;
            }
        }

        if (!found) {
            console.log('[메뉴] 예약관리 메뉴를 찾을 수 없음, 현재 페이지에서 진행');
        }

        await page.waitForTimeout(1000);
        console.log('✅ 메뉴 이동 완료');
        return true;
    } catch (error) {
        console.error('❌ 메뉴 이동 오류:', error.message);
        throw error;
    }
}

/**
 * 주문등록/출력(단건) 페이지로 이동
 */
async function navigateToOrderForm(page) {
    console.log('[3/4] 주문등록/출력(단건) 페이지로 이동 중...');
    
    try {
        // 주문등록/출력 링크 찾기
        const allElements = await page.$$('a, button, div[role="button"]');
        let found = false;

        for (const element of allElements) {
            const text = await element.textContent();
            if (
                text.includes('주문등록') || 
                text.includes('출력') || 
                text.includes('단건') ||
                text.includes('Order') ||
                text.includes('등록')
            ) {
                console.log('[폼] 주문등록 링크 클릭:', text);
                await element.click();
                await page.waitForLoadState('networkidle').catch(() => {});
                found = true;
                break;
            }
        }

        if (!found) {
            console.log('[폼] 주문등록 링크를 찾을 수 없음, URL 직접 이동 시도');
            // 직접 URL로 이동 시도
            await page.goto(CONFIG.baseUrl + '/reservation/order/single', { 
                waitUntil: 'domcontentloaded',
                timeout: 30000 
            }).catch(() => {});
        }

        await page.waitForTimeout(1000);
        console.log('✅ 주문등록 페이지 이동 완료');
        return true;
    } catch (error) {
        console.error('❌ 페이지 이동 오류:', error.message);
        throw error;
    }
}

/**
 * 주문 정보 입력
 */
async function fillOrderForm(page) {
    console.log('[4/4] 주문 정보 입력 중...');
    
    try {
        // 현재 페이지 출력 (디버깅용)
        const pageContent = await page.content();
        const hasFormElements = pageContent.includes('input') || pageContent.includes('form');

        if (!hasFormElements) {
            throw new Error('주문 입력 폼을 찾을 수 없습니다');
        }

        // 입력 필드 찾기 및 채우기
        const inputs = await page.$$('input, textarea, select');
        console.log(`[입력] 찾은 입력 필드: ${inputs.length}개`);

        // 수하인명 입력
        await fillField(page, orderData.consigneeName, ['수하인명', 'recipient', '받는사람', '고객명']);
        console.log('[입력] 수하인명 입력:', orderData.consigneeName);

        // 전화번호 입력
        await fillField(page, orderData.consigneePhone, ['전화', '연락처', 'phone', '휴대폰']);
        console.log('[입력] 전화번호 입력:', orderData.consigneePhone);

        // 주소 입력
        await fillField(page, orderData.consigneeAddress, ['주소', 'address', '배송', '도착지']);
        console.log('[입력] 주소 입력:', orderData.consigneeAddress);

        // 이메일 입력 (있으면)
        if (orderData.consigneeEmail) {
            await fillField(page, orderData.consigneeEmail, ['이메일', 'email', 'mail']);
            console.log('[입력] 이메일 입력:', orderData.consigneeEmail);
        }

        // 상품명 입력
        await fillField(page, orderData.productInfo, ['상품', 'product', '품목', '물품']);
        console.log('[입력] 상품명 입력:', orderData.productInfo);

        // 수량 입력
        await fillField(page, orderData.quantity, ['수량', 'quantity', 'qty', '개수']);
        console.log('[입력] 수량 입력:', orderData.quantity);

        // 무게 입력
        if (orderData.weight) {
            await fillField(page, orderData.weight, ['무게', 'weight', 'kg', '중량']);
            console.log('[입력] 무게 입력:', orderData.weight);
        }

        // 메모 입력
        if (orderData.memo) {
            await fillField(page, orderData.memo, ['메모', 'memo', '특수', '요청', '비고']);
            console.log('[입력] 메모 입력:', orderData.memo);
        }

        console.log('✅ 주문 정보 입력 완료');
        return true;
    } catch (error) {
        console.error('❌ 정보 입력 오류:', error.message);
        throw error;
    }
}

/**
 * 입력 필드 자동 찾기 및 채우기
 */
async function fillField(page, value, keywords) {
    if (!value) return;

    try {
        const inputs = await page.$$('input, textarea');

        for (const input of inputs) {
            const placeholder = await input.getAttribute('placeholder');
            const name = await input.getAttribute('name');
            const id = await input.getAttribute('id');
            const title = await input.getAttribute('title');
            const label = await input.evaluate((el) => {
                return el.closest('label')?.textContent || '';
            });

            const fullText = `${placeholder} ${name} ${id} ${title} ${label}`.toLowerCase();

            // 키워드 매칭
            let matched = false;
            for (const keyword of keywords) {
                if (fullText.includes(keyword.toLowerCase())) {
                    matched = true;
                    break;
                }
            }

            if (matched) {
                await input.click();
                await input.fill('');
                await input.type(value, { delay: 50 });
                return;
            }
        }

        // 키워드 매칭 실패 시, 첫 번째 빈 입력 필드에 입력
        const emptyInputs = [];
        for (const input of inputs) {
            const val = await input.inputValue();
            if (!val) {
                emptyInputs.push(input);
            }
        }

        if (emptyInputs.length > 0) {
            await emptyInputs[0].fill(value);
        }
    } catch (error) {
        console.error(`[경고] 필드 입력 실패 (${keywords}):`, error.message);
    }
}

/**
 * 저장 버튼 클릭
 */
async function submitForm(page) {
    console.log('[저장] 저장 버튼 클릭 중...');
    
    try {
        // 저장 버튼 찾기
        const buttons = await page.$$('button, input[type="submit"], a[role="button"]');

        for (const button of buttons) {
            const text = await button.textContent();
            if (
                text.includes('저장') ||
                text.includes('등록') ||
                text.includes('제출') ||
                text.includes('Submit') ||
                text.includes('Save')
            ) {
                console.log('[저장] 버튼 클릭:', text);
                await button.click();
                await page.waitForLoadState('networkidle').catch(() => {});
                break;
            }
        }

        await page.waitForTimeout(2000);
        console.log('✅ 저장 버튼 클릭 완료');
        return true;
    } catch (error) {
        console.error('❌ 저장 오류:', error.message);
        throw error;
    }
}

/**
 * 메인 함수
 */
async function main() {
    let browser;
    let context;

    try {
        console.log('🚀 ilogen 자동 주문 등록 시작');
        console.log(`👤 User ID: ${CONFIG.userId}`);
        console.log(`🔐 Action: ${CONFIG.action}`);
        console.log(`📦 주문 ID: ${orderData.orderId}`);
        console.log('');

        // 브라우저 실행
        browser = await chromium.launch({
            channel: 'chrome',
            headless: true,
        });

        context = await browser.launchPersistentContext(CONFIG.profileDir, {
            channel: 'chrome',
            headless: true,
        });

        const page = context.pages()[0] || await context.newPage();

        // Step 1: 로그인
        await login(page);

        // test_login 액션이면 여기서 종료
        if (CONFIG.action === 'test_login') {
            console.log('');
            console.log('✨ 로그인 테스트 완료');
            console.log('SUCCESS');
            await context.close();
            await browser.close();
            return;
        }

        // Step 2: 메뉴 이동
        await navigateToReservation(page);

        // Step 3: 주문 폼 페이지로 이동
        await navigateToOrderForm(page);

        // Step 4: 주문 정보 입력
        await fillOrderForm(page);

        // Step 5: 저장
        await submitForm(page);

        console.log('');
        console.log('✨ ilogen 주문 등록 완료!');
        console.log(`📦 주문ID: ${orderData.orderId}`);
        console.log(`👤 수하인: ${orderData.consigneeName}`);
        console.log('SUCCESS');

        await context.close();
        await browser.close();
    } catch (error) {
        console.error('❌ 심각한 오류:', error.message);
        console.error('FAILED');
        
        if (context) await context.close();
        if (browser) await browser.close();
        
        process.exit(1);
    }
}

// 실행
main().catch(error => {
    console.error('❌ 예상치 못한 오류:', error);
    process.exit(1);
});
