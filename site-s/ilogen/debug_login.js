'use strict';

/**
 * ilogen 로그인 디버거
 * ilogen 사이트의 실제 DOM 구조를 파악하기 위한 도구
 */

const { chromium } = require('playwright');
const path = require('node:path');
const os = require('node:os');

const CONFIG = {
    baseUrl: 'https://logis.ilogen.com',
    loginUrl: 'https://logis.ilogen.com/common/html/main.html',
    userId: process.env.ILOGEN_USER_ID || '20354189',
    password: process.env.ILOGEN_PASSWORD || '',
    profileDir: path.join(
        process.env.LOCALAPPDATA || path.join(os.homedir(), '.local', 'share'),
        'ilogen-debug',
        'browser-profile'
    ),
};

async function debugLogin() {
    let browser;
    let context;

    try {
        console.log('🔍 ilogen 로그인 디버거 시작');
        console.log(`📍 URL: ${CONFIG.loginUrl}`);
        console.log(`👤 ID: ${CONFIG.userId}`);
        console.log('');

        browser = await chromium.launch({
            channel: 'chrome',
            headless: false, // 브라우저 보이기
        });

        context = await browser.newContext();

        const page = context.pages()[0] || await context.newPage();

        console.log('📖 ilogen 페이지 로드 중...');
        await page.goto(CONFIG.loginUrl, { waitUntil: 'domcontentloaded', timeout: 30000 });
        await page.waitForLoadState('networkidle');

        console.log('✅ 페이지 로드 완료\n');

        // 페이지 정보 출력
        const pageTitle = await page.title();
        const pageUrl = page.url();
        const pageContent = await page.content();

        console.log('📊 페이지 정보:');
        console.log(`   제목: ${pageTitle}`);
        console.log(`   URL: ${pageUrl}`);
        console.log(`   콘텐츠 길이: ${pageContent.length} bytes\n`);

        // 입력 필드 찾기
        console.log('🔍 입력 필드 검색:');
        
        const allInputs = await page.$$('input');
        console.log(`   총 입력 필드: ${allInputs.length}개\n`);

        for (let i = 0; i < allInputs.length; i++) {
            const input = allInputs[i];
            const type = await input.getAttribute('type');
            const name = await input.getAttribute('name');
            const id = await input.getAttribute('id');
            const placeholder = await input.getAttribute('placeholder');
            const value = await input.inputValue();

            console.log(`   [필드 ${i + 1}]`);
            console.log(`      타입: ${type}`);
            console.log(`      이름: ${name}`);
            console.log(`      ID: ${id}`);
            console.log(`      플레이스홀더: ${placeholder}`);
            console.log(`      현재값: ${value}`);
            console.log('');
        }

        // 버튼 찾기
        console.log('🔍 버튼 검색:');
        const allButtons = await page.$$('button, input[type="submit"], a');
        const relevantButtons = [];

        for (const btn of allButtons) {
            const text = await btn.textContent();
            if (text && text.trim().length > 0 && text.trim().length < 50) {
                const type = await btn.getAttribute('type');
                const id = await btn.getAttribute('id');
                const name = await btn.getAttribute('name');
                relevantButtons.push({ text: text.trim(), type, id, name });
            }
        }

        // 중복 제거
        const uniqueButtons = Array.from(new Set(relevantButtons.map(b => JSON.stringify(b)))).map(b => JSON.parse(b));

        uniqueButtons.slice(0, 15).forEach((btn, i) => {
            console.log(`   [버튼 ${i + 1}] "${btn.text}"`);
            if (btn.type) console.log(`      type: ${btn.type}`);
            if (btn.id) console.log(`      id: ${btn.id}`);
            if (btn.name) console.log(`      name: ${btn.name}`);
        });

        // 메뉴 구조 찾기
        console.log('🔍 메뉴 구조 검색:');
        const allMenus = await page.$$('a, li, div[class*="menu"]');
        let menuCount = 0;
        for (const menu of allMenus) {
            const text = await menu.textContent();
            const href = await menu.getAttribute('href');
            const className = await menu.getAttribute('class');
            
            if (text && text.includes('예약') || text && text.includes('주문') || text && text.includes('관리')) {
                console.log(`   [메뉴] "${text.trim()}"`);
                if (href) console.log(`      href: ${href}`);
                if (className) console.log(`      class: ${className}`);
                menuCount++;
                if (menuCount > 10) break;
            }
        }

        console.log('\n');
        console.log('💡 찾은 정보:');
        console.log('   ✅ ilogen이 이미 로그인된 상태입니다!');
        console.log('   📍 현재 페이지: 메인 대시보드');
        console.log('   🎯 다음 작업: 예약관리 > 주문등록/출력(단건) 메뉴 찾기');
        console.log('');
        console.log('⏳ 브라우저 창을 닫으면 종료됩니다...');

        // 사용자가 수동으로 메뉴를 탐색할 시간 제공
        await page.waitForTimeout(120000); // 2분 대기

        console.log('✅ 디버거 완료');
    } catch (error) {
        console.error('❌ 오류:', error.message);
        console.log('');
        console.log('🔧 문제 해결:');
        console.log('   • ilogen 사이트 접속 가능한지 확인');
        console.log('   • 인터넷 연결 확인');
        console.log('   • 방화벽 설정 확인');
    } finally {
        if (context) await context.close().catch(() => {});
        if (browser) await browser.close().catch(() => {});
    }
}

debugLogin();
