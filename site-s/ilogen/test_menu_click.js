'use strict';

/**
 * ilogen 메뉴 클릭 시뮬레이션 및 상태 기록
 */

const { chromium } = require('playwright');
const fs = require('node:fs');
const path = require('node:path');

const CONFIG = {
    baseUrl: 'https://logis.ilogen.com',
    loginUrl: 'https://logis.ilogen.com/common/html/main.html',
};

async function interactiveTest() {
    let browser;
    let context;

    try {
        console.log('🔍 ilogen 메뉴 클릭 시뮬레이션 시작');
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

        // 메뉴 버튼 찾기 (메뉴 아이콘)
        console.log('🔍 메뉴 버튼 검색...');
        const menuButtons = await page.evaluate(() => {
            // 여러 가지 메뉴 선택자 시도
            const selectors = [
                '.menu',
                '[class*="menu"]',
                'aside',
                'nav',
                '.sidebar',
                '[role="navigation"]',
            ];
            
            const buttons = [];
            for (const selector of selectors) {
                try {
                    const els = document.querySelectorAll(selector);
                    els.forEach(el => {
                        buttons.push({
                            tag: el.tagName,
                            class: el.className,
                            id: el.id,
                            text: el.textContent.substring(0, 100),
                        });
                    });
                } catch (e) {}
            }
            return buttons;
        });

        console.log(`발견된 메뉴 관련 요소: ${menuButtons.length}개\n`);
        menuButtons.slice(0, 10).forEach((btn, i) => {
            console.log(`[${i + 1}] ${btn.tag} - ${btn.text.substring(0, 40)}`);
            if (btn.id) console.log(`    ID: ${btn.id}`);
            console.log(`    클래스: ${btn.class.substring(0, 60)}`);
        });

        console.log('\n');

        // 왼쪽 사이드 메뉴 있는지 확인
        console.log('🔍 왼쪽 사이드 메뉴 확인...');
        const sideMenu = await page.$('aside');
        
        if (sideMenu) {
            console.log('✅ aside 태그 발견!\n');
            
            // aside 내부의 모든 메뉴 항목 출력
            const menuItems = await page.evaluate(() => {
                const aside = document.querySelector('aside');
                if (!aside) return [];
                
                const items = Array.from(aside.querySelectorAll('a, button, li, [role="button"]'));
                return items.map(item => ({
                    tag: item.tagName,
                    text: item.textContent.trim(),
                    class: item.className,
                    id: item.id,
                    href: item.href,
                    onclick: item.getAttribute('onclick'),
                }));
            });

            console.log(`aside 내의 메뉴 항목: ${menuItems.length}개\n`);
            menuItems.forEach((item, i) => {
                console.log(`[${i + 1}] ${item.text}`);
                if (item.id) console.log(`    ID: ${item.id}`);
                console.log('');
            });

            // 예약관리 메뉴 찾기
            const reservationIndex = menuItems.findIndex(item => 
                item.text.includes('예약관리') || item.text.includes('예약') || item.text.includes('관리')
            );

            if (reservationIndex !== -1) {
                console.log(`✅ 예약관리 메뉴 발견! (인덱스: ${reservationIndex})`);
                console.log(`   텍스트: ${menuItems[reservationIndex].text}\n`);

                // 메뉴 클릭 시도
                console.log('🔗 예약관리 메뉴 클릭 시도...');
                try {
                    await page.evaluate((index) => {
                        const aside = document.querySelector('aside');
                        const items = Array.from(aside.querySelectorAll('a, button, li, [role="button"]'));
                        const target = items[index];
                        
                        if (target) {
                            console.log('클릭 대상:', target.textContent);
                            target.click();
                        }
                    }, reservationIndex);

                    await page.waitForTimeout(2000);
                    console.log('✅ 클릭 완료\n');

                    // 클릭 후 페이지 상태 확인
                    console.log('📊 클릭 후 현재 상태:');
                    const newState = await page.evaluate(() => {
                        return {
                            url: window.location.href,
                            title: document.title,
                            inputCount: document.querySelectorAll('input').length,
                            buttonCount: document.querySelectorAll('button').length,
                        };
                    });
                    console.log(JSON.stringify(newState, null, 2));

                } catch (error) {
                    console.log('❌ 클릭 실패:', error.message);
                }
            } else {
                console.log('❌ aside 내에서 예약관리 메뉴를 찾을 수 없습니다');
            }

        } else {
            console.log('❌ aside 태그를 찾을 수 없습니다');
        }

        console.log('\n');
        console.log('═══════════════════════════════════════════════════════════');
        console.log('💡 지침:');
        console.log('═══════════════════════════════════════════════════════════');
        console.log('');
        console.log('1. 왼쪽 메뉴에서 예약관리를 찾으세요');
        console.log('2. 개발자 도구(F12)에서 inspect element로:');
        console.log('   - 예약관리 메뉴의 HTML 구조 확인');
        console.log('   - onclick 이벤트 확인');
        console.log('   - href 속성 확인');
        console.log('3. 주문등록 폼의 input 필드들 확인');
        console.log('4. 저장 버튼의 onclick 또는 form 제출 방식 확인');
        console.log('');
        console.log('⏳ 브라우저 창을 닫으면 종료됩니다...');

        // 10분 대기
        await page.waitForTimeout(600000);

    } catch (error) {
        console.error('❌ 오류:', error.message);
    } finally {
        if (browser) {
            await browser.close().catch(() => {});
        }
    }
}

interactiveTest();
