'use strict';

/**
 * ilogen 페이지 상세 분석 도구
 * 실제 DOM 구조를 파악하여 자동화 로직을 수정하기 위한 도구
 */

const { chromium } = require('playwright');

const CONFIG = {
    baseUrl: 'https://logis.ilogen.com',
    loginUrl: 'https://logis.ilogen.com/common/html/main.html',
};

async function analyzeIlogen() {
    let browser;
    let context;

    try {
        console.log('🔍 ilogen 페이지 상세 분석 시작');
        console.log('');

        browser = await chromium.launch({
            channel: 'chrome',
            headless: false,
        });

        context = await browser.newContext();
        const page = context.pages()[0] || await context.newPage();

        console.log('📖 ilogen 페이지 로드 중...');
        await page.goto(CONFIG.loginUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForLoadState('networkidle');
        console.log('✅ 페이지 로드 완료\n');

        // 1. 전체 메뉴 구조 출력
        console.log('═══════════════════════════════════════════════════════════');
        console.log('1️⃣  전체 메뉴/링크 구조');
        console.log('═══════════════════════════════════════════════════════════');
        
        const allLinks = await page.evaluate(() => {
            const links = Array.from(document.querySelectorAll('a, button, [role="button"], li, div[class*="menu"]'));
            return links
                .map(el => ({
                    tag: el.tagName,
                    text: el.textContent.trim().substring(0, 50),
                    href: el.href || el.getAttribute('onclick') || '',
                    class: el.className,
                    id: el.id,
                }))
                .filter(el => el.text.length > 0)
                .slice(0, 30);
        });

        allLinks.forEach((link, i) => {
            console.log(`\n[${i + 1}] ${link.tag}`);
            console.log(`    텍스트: ${link.text}`);
            if (link.id) console.log(`    ID: ${link.id}`);
            if (link.class) console.log(`    클래스: ${link.class.substring(0, 60)}`);
            if (link.href) console.log(`    링크: ${link.href.substring(0, 60)}`);
        });

        console.log('\n');

        // 2. iframe 확인
        console.log('═══════════════════════════════════════════════════════════');
        console.log('2️⃣  iframe 확인');
        console.log('═══════════════════════════════════════════════════════════');
        
        const iframes = await page.$$('iframe');
        console.log(`발견된 iframe: ${iframes.length}개\n`);
        
        for (let i = 0; i < iframes.length; i++) {
            const src = await iframes[i].getAttribute('src');
            const id = await iframes[i].getAttribute('id');
            const name = await iframes[i].getAttribute('name');
            console.log(`[iframe ${i + 1}]`);
            console.log(`  ID: ${id}`);
            console.log(`  name: ${name}`);
            console.log(`  src: ${src}`);
            console.log('');
        }

        // 3. 메인 콘텐츠 영역 구조
        console.log('═══════════════════════════════════════════════════════════');
        console.log('3️⃣  메인 콘텐츠 영역 구조');
        console.log('═══════════════════════════════════════════════════════════');
        
        const mainContent = await page.evaluate(() => {
            const content = document.querySelector('main, [role="main"], .content, .container, #content');
            if (!content) return '메인 콘텐츠 영역을 찾을 수 없습니다';
            
            return {
                tag: content.tagName,
                classes: content.className,
                id: content.id,
                innerHTMLPreview: content.innerHTML.substring(0, 200),
            };
        });

        console.log(mainContent);
        console.log('');

        // 4. 예약관리 메뉴 찾기
        console.log('═══════════════════════════════════════════════════════════');
        console.log('4️⃣  예약관리 메뉴 검색');
        console.log('═══════════════════════════════════════════════════════════');
        
        const reservationMenu = await page.evaluate(() => {
            const elements = Array.from(document.querySelectorAll('*'));
            const found = elements.find(el => el.textContent.includes('예약관리'));
            
            if (!found) return null;
            
            return {
                tag: found.tagName,
                text: found.textContent.trim().substring(0, 50),
                id: found.id,
                class: found.className,
                onclick: found.getAttribute('onclick'),
                href: found.href,
                parent: found.parentElement?.tagName,
                parentClass: found.parentElement?.className,
            };
        });

        if (reservationMenu) {
            console.log('✅ 예약관리 메뉴 발견:');
            console.log(JSON.stringify(reservationMenu, null, 2));
        } else {
            console.log('❌ 예약관리 메뉴를 찾을 수 없습니다');
        }

        console.log('');

        // 5. 주문등록 메뉴 찾기
        console.log('═══════════════════════════════════════════════════════════');
        console.log('5️⃣  주문등록 관련 메뉴 검색');
        console.log('═══════════════════════════════════════════════════════════');
        
        const orderMenus = await page.evaluate(() => {
            const elements = Array.from(document.querySelectorAll('*'));
            return elements
                .filter(el => el.textContent.includes('주문') || el.textContent.includes('등록'))
                .slice(0, 15)
                .map(el => ({
                    tag: el.tagName,
                    text: el.textContent.trim().substring(0, 40),
                    id: el.id,
                    class: el.className.substring(0, 40),
                }));
        });

        orderMenus.forEach((menu, i) => {
            console.log(`\n[${i + 1}] ${menu.tag}`);
            console.log(`    텍스트: ${menu.text}`);
            if (menu.id) console.log(`    ID: ${menu.id}`);
            if (menu.class) console.log(`    클래스: ${menu.class}`);
        });

        console.log('\n');

        // 6. 입력 필드 분석
        console.log('═══════════════════════════════════════════════════════════');
        console.log('6️⃣  입력 필드 (전체)');
        console.log('═══════════════════════════════════════════════════════════');
        
        const allInputs = await page.evaluate(() => {
            const inputs = Array.from(document.querySelectorAll('input, textarea, select'));
            return inputs.map(input => ({
                tag: input.tagName,
                type: input.type,
                name: input.name,
                id: input.id,
                placeholder: input.placeholder,
                value: input.value,
                class: input.className.substring(0, 40),
                visible: input.offsetParent !== null,
                // 부모 정보
                parentTag: input.parentElement?.tagName,
                label: input.closest('label')?.textContent || 
                       input.previousElementSibling?.textContent ||
                       (input.parentElement?.querySelector('label')?.textContent || ''),
            }));
        });

        console.log(`발견된 입력 필드: ${allInputs.length}개\n`);
        
        allInputs.forEach((input, i) => {
            console.log(`[${i + 1}] ${input.tag} (type: ${input.type})`);
            console.log(`    ID: ${input.id || '없음'}`);
            console.log(`    name: ${input.name || '없음'}`);
            console.log(`    placeholder: ${input.placeholder || '없음'}`);
            console.log(`    label: ${(input.label || '없음').substring(0, 40)}`);
            console.log(`    visible: ${input.visible}`);
            if (input.value) console.log(`    value: ${input.value}`);
            console.log('');
        });

        console.log('');

        // 7. 버튼 분석
        console.log('═══════════════════════════════════════════════════════════');
        console.log('7️⃣  버튼 분석');
        console.log('═══════════════════════════════════════════════════════════');
        
        const buttons = await page.evaluate(() => {
            const btns = Array.from(document.querySelectorAll('button, input[type="submit"], input[type="button"], a[role="button"]'));
            return btns.map(btn => ({
                tag: btn.tagName,
                text: btn.textContent.trim().substring(0, 40),
                type: btn.type,
                id: btn.id,
                class: btn.className.substring(0, 40),
                onclick: btn.getAttribute('onclick'),
                visible: btn.offsetParent !== null,
            }));
        });

        console.log(`발견된 버튼: ${buttons.length}개\n`);
        
        buttons.filter(b => b.text.length > 0).slice(0, 20).forEach((btn, i) => {
            console.log(`[${i + 1}] ${btn.tag}`);
            console.log(`    텍스트: ${btn.text}`);
            if (btn.id) console.log(`    ID: ${btn.id}`);
            if (btn.class) console.log(`    클래스: ${btn.class}`);
            if (btn.onclick) console.log(`    onclick: ${btn.onclick.substring(0, 60)}`);
            console.log('');
        });

        console.log('\n');
        console.log('═══════════════════════════════════════════════════════════');
        console.log('💡 분석 완료');
        console.log('═══════════════════════════════════════════════════════════');
        console.log('');
        console.log('📝 개발자 도구(F12)를 열어 다음을 확인하세요:');
        console.log('   1. 예약관리 메뉴의 정확한 위치와 클릭 방법');
        console.log('   2. 주문등록 폼의 input 필드 ID/name');
        console.log('   3. 저장 버튼의 정확한 선택자');
        console.log('   4. iframe이 있는 경우 iframe 내부의 구조');
        console.log('');
        console.log('⏳ 브라우저 창을 닫으면 종료됩니다...');

        // 2분 대기
        await page.waitForTimeout(120000);

    } catch (error) {
        console.error('❌ 오류:', error.message);
    } finally {
        if (browser) {
            await browser.close().catch(() => {});
        }
    }
}

analyzeIlogen();
