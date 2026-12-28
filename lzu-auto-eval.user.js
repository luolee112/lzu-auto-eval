// ==UserScript==
// @name         兰大自动评教
// @namespace    https://github.com/luolee112/lzu-auto-eval
// @version      2.6.0
// @description  自动完成兰州大学评教任务（适配新入口 https://jwqe.lzu.edu.cn/hjjss）
// @author       代码见三
// @license      GPL-3.0-or-later
// @homepageURL  https://github.com/luolee112/lzu-auto-eval
// @supportURL   https://github.com/luolee112/lzu-auto-eval/issues
// @match        *://jwqe.lzu.edu.cn/*
// @run-at       document-idle
// @grant        none
// ==/UserScript==

(function () {
    'use strict';

    const COMMENT_1 = '课堂氛围很好，老师很认真';
    const COMMENT_2 = '无';
    const DONE_KEY = 'lzu-auto-evaluated';

    const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

    let running = false;
    let stopFlag = false;
    const logs = [];

    /* ---------------- 基础 ---------------- */

    function isVisible(el) {
        if (!el) return false;
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) return false;
        const s = getComputedStyle(el);
        return s.visibility !== 'hidden' && s.display !== 'none';
    }

    const flat = (el) => ((el && el.innerText) || '').replace(/\s+/g, ' ').trim();

    const dialogById = (id) => {
        const w = document.getElementById(id);
        return w && isVisible(w) ? w : null;
    };

    const anyDialog = () => [...document.querySelectorAll('.el-dialog__wrapper')].find(isVisible) || null;

    function isTeacherDialog(w) {
        if (!w) return false;
        return !!w.querySelector('#hjjs_skjs') || /授课教师/.test(flat(w.querySelector('.el-dialog__header') || w));
    }

    function teacherDialog() {
        return [...document.querySelectorAll('.el-dialog__wrapper')].find((w) => isVisible(w) && isTeacherDialog(w)) || null;
    }

    function mainRows() {
        return [...document.querySelectorAll('.el-table__row')]
            .filter((r) => !r.closest('.el-dialog__wrapper'));
    }

    const cellsOf = (row) => [...row.querySelectorAll('td')];
    const lastCell = (row) => {
        const cs = cellsOf(row);
        return cs[cs.length - 1] || null;
    };

    function needCount(row) {
        const cs = cellsOf(row);
        if (cs.length < 7) return 0;
        const m = flat(cs[4]).match(/\d+/);
        return m ? parseInt(m[0], 10) : 0;
    }

    const pendingRows = () => mainRows().filter((r) => needCount(r) > 0);
    const courseName = (row) => flat(cellsOf(row)[0]).replace(/\s+/g, '');
    const actionLink = (row) => {
        const c = lastCell(row);
        return c ? c.querySelector('a') : null;
    };

    function doneSet() {
        try { return new Set(JSON.parse(sessionStorage.getItem(DONE_KEY) || '[]')); }
        catch (e) { return new Set(); }
    }

    function saveDone(set) {
        try { sessionStorage.setItem(DONE_KEY, JSON.stringify([...set])); } catch (e) { }
    }

    async function waitFor(fn, ms, step) {
        const end = Date.now() + ms;
        while (Date.now() < end) {
            const v = fn();
            if (v) return v;
            await sleep(step || 150);
        }
        return null;
    }

    function log(msg) {
        console.log('[自动评教]', msg);
        logs.push(msg);
        while (logs.length > 8) logs.shift();
        const el = document.getElementById('lzu-auto-log');
        if (el) {
            el.style.display = 'block';
            el.textContent = logs.join('\n');
        }
    }

    /* ---------------- 点击 ---------------- */

    function mouseClick(el) {
        const r = el.getBoundingClientRect();
        const opt = {
            bubbles: true, cancelable: true, view: window,
            clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0
        };
        ['mousedown', 'mouseup', 'click'].forEach((t) => {
            try { el.dispatchEvent(new MouseEvent(t, opt)); } catch (e) { }
        });
    }

    function closeStray() {
        [...document.querySelectorAll('.el-dialog__wrapper')]
            .filter((w) => isVisible(w) && w.id !== 'pjcz' && !isTeacherDialog(w))
            .forEach((w) => {
                const c = w.querySelector('.el-dialog__headerbtn');
                if (c) c.click();
            });
    }

    async function openCourse(row) {
        const td = row.querySelector('td');
        if (td) { td.click(); await sleep(250); }

        const cands = [];
        const sk = row.querySelector('a.skjs');
        if (sk) cands.push(['授课教师', sk]);
        const act = actionLink(row);
        if (act && act !== sk) cands.push(['操作列', act]);

        for (const [label, el] of cands) {
            log('点击' + label + ' …');
            try { el.click(); } catch (e) { }

            const dlg = await waitFor(() => anyDialog(), 8000);
            if (dlg) {
                if (dlg.id === 'pjcz' || isTeacherDialog(dlg)) return true;
                closeStray();
                await sleep(500);
                continue;
            }
            mouseClick(el);
            const dlg2 = await waitFor(() => anyDialog(), 5000);
            if (dlg2) {
                if (dlg2.id === 'pjcz' || isTeacherDialog(dlg2)) return true;
                closeStray();
            }
        }
        return false;
    }

    async function openTeacherForm(row, link) {
        const td = row.querySelector('td');
        if (td) { td.click(); await sleep(300); }

        try { link.click(); } catch (e) { }
        if (await waitFor(() => dialogById('pjcz'), 8000)) return true;

        mouseClick(link);
        if (await waitFor(() => dialogById('pjcz'), 6000)) return true;

        const wrap = link.closest('div') || link.parentElement;
        if (wrap && wrap !== link) {
            try { wrap.click(); } catch (e) { }
            if (await waitFor(() => dialogById('pjcz'), 6000)) return true;
        }
        return false;
    }

    /* ---------------- 选择题 ---------------- */

    function groupAt(root, i) {
        return [...root.querySelectorAll('.pjlb .el-radio-group')][i] || null;
    }

    function targetLabel(root, i) {
        const g = groupAt(root, i);
        if (!g) return null;
        const labels = [...g.querySelectorAll('label.el-radio')];
        if (!labels.length) return null;
        const total = root.querySelectorAll('.pjlb .el-radio-group').length;
        return (i === total - 1 && labels.length > 1) ? labels[1] : labels[0];
    }

    function isChecked(root, i) {
        const g = groupAt(root, i);
        if (!g) return false;
        if (g.querySelector('input:checked')) return true;
        return !!g.querySelector('label.el-radio.is-checked') || !!g.querySelector('.el-radio__input.is-checked');
    }

    async function clickGroup(root, i) {
        if (isChecked(root, i)) return true;

        let lab = targetLabel(root, i);
        if (!lab) return false;

        try { lab.click(); } catch (e) { }
        await sleep(130);
        if (isChecked(root, i)) return true;

        lab = targetLabel(root, i);
        const input = lab && (lab.querySelector('input.el-radio__original') || lab.querySelector('input'));
        if (input) {
            try {
                input.checked = true;
                input.dispatchEvent(new Event('change', { bubbles: true }));
                input.dispatchEvent(new Event('input', { bubbles: true }));
            } catch (e) { }
        }
        await sleep(130);
        if (isChecked(root, i)) return true;

        lab = targetLabel(root, i);
        const inner = (lab && (lab.querySelector('.el-radio__inner') || lab.querySelector('.el-radio__label'))) || lab;
        if (inner) mouseClick(inner);
        await sleep(150);
        if (isChecked(root, i)) return true;

        lab = targetLabel(root, i);
        const input2 = lab && lab.querySelector('input');
        if (input2) { try { input2.click(); } catch (e) { } }
        await sleep(150);
        return isChecked(root, i);
    }

    async function fillRadios(root) {
        await sleep(1200);

        let total = root.querySelectorAll('.pjlb .el-radio-group').length;
        if (!total) return { ok: false, msg: '打分框里没找到选择题' };

        for (let i = 0; i < total; i++) await clickGroup(root, i);

        await sleep(700);
        total = root.querySelectorAll('.pjlb .el-radio-group').length;
        for (let i = 0; i < total; i++) await clickGroup(root, i);
        await sleep(500);

        const bad = [];
        for (let i = 0; i < total; i++) if (!isChecked(root, i)) bad.push(i);

        const score = flat(root.querySelector('.all_score'));

        if (bad.length) {
            const lab = targetLabel(root, bad[0]);
            const input = lab && lab.querySelector('input');

            let atPoint = '?';
            if (lab) {
                const r = lab.getBoundingClientRect();
                const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
                atPoint = hit ? (hit.tagName + '.' + (typeof hit.className === 'string' ? hit.className : '')) : 'null';
            }
            const mask = [...document.querySelectorAll('.el-loading-mask')].find(isVisible);

            return {
                ok: false,
                msg: '选择题没选中：共 ' + total + ' 题，失败 ' + bad.length + ' 题（第 '
                    + bad.map((i) => i + 1).join('、') + ' 题）\n'
                    + 'input.checked=' + (input ? input.checked : '无')
                    + ' disabled=' + (input ? input.disabled : '?')
                    + ' label.class=' + (lab ? lab.className : '?')
                    + '\n点击位置实际命中=' + atPoint
                    + '\n有 loading 遮罩=' + (mask ? '有' : '无')
                    + '\n总得分=' + (score || '未知')
            };
        }

        return { ok: true, count: total, score };
    }

    /* ---------------- 问答题 ---------------- */

    function focusEl(el) {
        try { el.scrollIntoView({ block: 'center' }); } catch (e) { }
        try { el.click(); } catch (e) { }
        if (document.activeElement !== el) { try { el.focus(); } catch (e) { } }
        if (document.activeElement !== el) { try { el.focus({ preventScroll: true }); } catch (e) { } }
        return document.activeElement === el;
    }

    function typeTextarea(el, value) {
        const focused = focusEl(el);
        let viaExec = false;

        if (focused) {
            try { viaExec = document.execCommand('insertText', false, value); } catch (e) { viaExec = false; }
        }

        if (el.value !== value) {
            const desc = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value');
            desc.set.call(el, value);
            el.dispatchEvent(new InputEvent('input', { bubbles: true, data: value, inputType: 'insertText' }));
            el.dispatchEvent(new Event('input', { bubbles: true }));
            el.dispatchEvent(new Event('change', { bubbles: true }));
        }

        el.dispatchEvent(new Event('blur'));
        try { el.blur(); } catch (e) { }

        return { ok: el.value === value, focused, viaExec };
    }

    async function fillTextareas(root) {
        const values = [COMMENT_1, COMMENT_2];

        const fillOnce = () => {
            const areas = [...root.querySelectorAll('textarea')];
            areas.forEach((el, i) => {
                const v = values[i] || values[values.length - 1];
                if (!el.value || !el.value.trim()) typeTextarea(el, v);
            });
        };

        fillOnce();
        await sleep(700);
        fillOnce();
        await sleep(700);

        const areas = [...root.querySelectorAll('textarea')];
        const empty = areas.filter((a) => !a.value || !a.value.trim());
        if (!empty.length) return { ok: true, count: areas.length };

        return {
            ok: false,
            msg: '问答题没填进去（共 ' + areas.length + ' 个，空 ' + empty.length + ' 个）\n'
                + areas.map((a, i) => '第' + (i + 1) + '个: readonly=' + a.readOnly + ' disabled=' + a.disabled).join('\n')
        };
    }

    function clickSubmit(root) {
        const btn = [...root.querySelectorAll('.dialog__header .el-button')]
            .find((b) => /提\s*交/.test(flat(b)));
        if (!btn) return false;
        btn.click();
        return true;
    }

    async function confirmBox() {
        for (let i = 0; i < 10; i++) {
            const box = [...document.querySelectorAll('.el-message-box__wrapper')].find(isVisible);
            if (!box) return;
            const btns = [...box.querySelectorAll('button')];
            const ok = btns.find((b) => /确\s*定|确认|是/.test(flat(b)))
                || box.querySelector('.el-message-box__btns .el-button--primary')
                || btns[0];
            if (ok) ok.click();
            await sleep(500);
        }
    }

    async function closeTeacherDialog(tdlg) {
        const okBtn = [...tdlg.querySelectorAll('.el-dialog__footer .el-button')]
            .find((b) => /确\s*定/.test(flat(b)));
        if (okBtn) {
            okBtn.click();
            if (await waitFor(() => !teacherDialog(), 3000)) return true;
        }
        const close = tdlg.querySelector('.el-dialog__headerbtn');
        if (close) close.click();
        return !!(await waitFor(() => !teacherDialog(), 3000));
    }

    /* ---------------- 主流程 ---------------- */

    async function run() {
        if (running) return;
        running = true;
        stopFlag = false;
        setButton('停止');
        logs.length = 0;

        const done = doneSet();
        const skipped = new Set();
        const countByCourse = new Map();
        let currentCourse = '';
        let pendingKey = '';
        let submits = 0;

        log('开始，待评 ' + pendingRows().length + ' 门');

        try {
            while (!stopFlag) {
                if (dialogById('pjcz')) {
                    const ready = await waitFor(() => {
                        const f = dialogById('pjcz');
                        return f && f.querySelector('.pjlb .el-radio-group') ? f : null;
                    }, 10000);
                    if (!ready) { log('打分框没加载出题目，停止'); break; }

                    const r1 = await fillRadios(ready);
                    if (!r1.ok) { log('选择题没选中，停止'); alert(r1.msg); break; }

                    const r2 = await fillTextareas(ready);
                    if (!r2.ok) { log('问答题没填进去，停止'); alert(r2.msg); break; }

                    if (!clickSubmit(ready)) { log('没找到「提交」按钮，停止'); break; }

                    await sleep(1200);
                    await confirmBox();

                    if (!await waitFor(() => !dialogById('pjcz'), 5000)) {
                        const err = [...document.querySelectorAll('.el-message--error')].find(isVisible);
                        if (err) { log('提交被拒：' + flat(err)); break; }

                        const c = document.querySelector('#pjcz .el-dialog__headerbtn');
                        if (c) c.click();
                        if (!await waitFor(() => !dialogById('pjcz'), 3000)) { log('关不掉，停止'); break; }
                    }

                    submits++;
                    if (pendingKey) { done.add(pendingKey); saveDone(done); }
                    log('已提交第 ' + submits + ' 份：' + (pendingKey || currentCourse));

                    countByCourse.set(currentCourse, (countByCourse.get(currentCourse) || 0) + 1);
                    if (countByCourse.get(currentCourse) > 8) {
                        log('这门课评太多次了，跳过');
                        skipped.add(currentCourse);
                    }
                    pendingKey = '';
                    await sleep(1200);
                    continue;
                }

                const tdlg = teacherDialog();
                if (tdlg) {
                    const rows = [...tdlg.querySelectorAll('#hjjs_skjs .el-table__row')];
                    if (!rows.length) { await sleep(700); continue; }

                    const info = rows.map((row) => {
                        const cs = cellsOf(row);
                        const cell = cs[cs.length - 1] || row;
                        const code = flat(cs[0]).replace(/\s+/g, '');
                        const link = cell.querySelector('a');
                        return {
                            row,
                            name: flat(cs[1]),
                            code,
                            link,
                            linkText: flat(link),
                            key: currentCourse + '|' + code
                        };
                    });

                    log('教师列表：' + info.map((x) => x.name + '(' + (x.linkText || '无链接') + ')').join('、'));

                    const pick = info.find((x) => x.link && /评\s*价/.test(x.linkText) && !done.has(x.key));

                    if (pick) {
                        log('→ 选教师 ' + pick.name);
                        pendingKey = pick.key;

                        if (await openTeacherForm(pick.row, pick.link)) continue;

                        log('教师 ' + pick.name + ' 的打分框打不开，停止');
                        break;
                    }

                    log('本课没有可评教师了，关闭');
                    if (!await closeTeacherDialog(tdlg)) { log('授课教师窗口关不掉，停止'); break; }

                    if (currentCourse) skipped.add(currentCourse);
                    currentCourse = '';
                    await sleep(900);
                    continue;
                }

                const rows = pendingRows().filter((r) => !skipped.has(courseName(r)));
                if (!rows.length) { log('没有待评课程了'); break; }

                const row = rows[0];
                currentCourse = courseName(row);
                log('打开课程 ' + currentCourse + '（还需 ' + needCount(row) + '）');
                if (!await openCourse(row)) { log('课程打不开，停止'); break; }
                await sleep(700);
            }
        } finally {
            running = false;
            setButton('自动评教');
        }

        const left = pendingRows().length;
        const tail = logs.slice(-6).join('\n');
        if (left === 0) alert('已完成评教（本次提交 ' + submits + ' 份）');
        else alert('本次提交 ' + submits + ' 份，还有 ' + left + ' 门没评完。\n\n最近日志：\n' + tail
            + '\n\n（刷新页面后可再点一次继续）');
    }

    /* ---------------- 界面 ---------------- */

    function setButton(t) {
        const b = document.getElementById('lzu-auto-btn');
        if (b) b.textContent = t;
    }

    function injectUI() {
        if (document.getElementById('lzu-auto-btn')) return;

        const btn = document.createElement('div');
        btn.id = 'lzu-auto-btn';
        btn.textContent = '自动评教';
        btn.style.cssText = 'position:fixed;top:10px;right:14px;z-index:2147483647;'
            + 'background:#FF8F2B;color:#fff;padding:10px 16px;border-radius:6px;'
            + 'font:14px/1 system-ui;cursor:pointer;box-shadow:0 3px 10px rgba(0,0,0,.35);user-select:none';
        btn.addEventListener('click', () => {
            if (running) { stopFlag = true; setButton('停止中…'); return; }
            run();
        });

        const box = document.createElement('div');
        box.id = 'lzu-auto-log';
        box.style.cssText = 'position:fixed;top:52px;right:14px;z-index:2147483647;'
            + 'background:rgba(0,0,0,.78);color:#fff;padding:8px 10px;border-radius:5px;'
            + 'font:12px/1.5 Consolas,monospace;max-width:380px;white-space:pre-wrap;display:none;cursor:pointer';
        box.title = '点一下复制日志';
        box.addEventListener('click', () => {
            try { navigator.clipboard.writeText(logs.join('\n')); } catch (e) { }
        });

        document.body.appendChild(btn);
        document.body.appendChild(box);
    }

    setInterval(() => {
        if (document.querySelector('.el-table__row')) injectUI();
    }, 800);
})();
