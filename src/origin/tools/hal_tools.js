/**
 * HAL 板卡专用小工具（Mixly 右下角浮动面板）
 *
 *   工程：新建工程（从干净的 temp 模板复制）/ 打开工程（选文件夹）
 *   写入：main.c（分段插入 USER CODE 区）/ app.c（整份覆盖）
 *   构建：调用当前工程里的 build-flash.bat，编译 + 烧录
 *
 * 依赖 Mixly 的板卡资源加载（index.xml 里的 SCRIPT 节点 → LazyLoad）
 * 以及 Electron 渲染进程的 nodeIntegration（require('fs') / require('child_process')）。
 * 不修改 Mixly 核心；删掉 index.xml 末尾那个 script 标签就完全回到原样。
 */
(function () {
    'use strict';
    if (window.__halDeployTools) return;
    window.__halDeployTools = true;

    var TEMPLATE = 'D:\\fz\\stm32\\temp';        // 干净模板，永远不放用户代码
    var PROJECTS_ROOT = 'D:\\fz\\stm32';        // 新工程建在这个目录下
    var LS_KEY = 'hal_tools_project';

    var fs, cp, pathMod;
    try {
        fs = require('fs');
        cp = require('child_process');
        pathMod = require('path');
    } catch (e) {
        console.error('[hal-tools] 无法加载 node 模块（nodeIntegration 关闭？）', e);
        return;
    }

    var PROJECT = TEMPLATE;
    try {
        var saved = localStorage.getItem(LS_KEY);
        if (saved && fs.existsSync(pathMod.join(saved, 'Core', 'Src', 'main.c'))) {
            PROJECT = saved;
        }
    } catch (e) { /* 用默认模板 */ }

    function appCPath() { return pathMod.join(PROJECT, 'Core', 'Src', 'app.c'); }
    function mainCPath() { return pathMod.join(PROJECT, 'Core', 'Src', 'main.c'); }
    function batPath() { return pathMod.join(PROJECT, 'build-flash.bat'); }
    function projName() { return pathMod.basename(PROJECT); }

    /* ---------- 取代码 ---------- */
    function getWorkspace() {
        try {
            if (window.Mixly && Mixly.Editor && Mixly.Editor.blockEditor) {
                return Mixly.Editor.blockEditor;
            }
        } catch (e) { /* 走下面的兜底 */ }
        if (window.Blockly && Blockly.getMainWorkspace) {
            return Blockly.getMainWorkspace();
        }
        return null;
    }

    /* Mixly 生成阶段会把中文编码成 _E4_B8_AD 形式，显示前再解码 */
    function decodePlaceholders(code) {
        return code.replace(/(_E[0-9A-F]{1}_[0-9A-F]{2}_[0-9A-F]{2})+/g, function (s) {
            try { return decodeURIComponent(s.replace(/_/g, '%')); } catch (e) { return s; }
        });
    }

    function generateCode() {
        var gen = window.Blockly && Blockly.Arduino;
        var ws = getWorkspace();
        if (!gen) throw new Error('Blockly.Arduino 不存在（板卡还没加载完？）');
        if (!ws) throw new Error('找不到工作区');
        try {
            var ed = window.Mixly && Mixly.Editor;
            if (ed && typeof ed.getCode === 'function' && ed.blockEditor === ws) {
                var c = ed.getCode(ws, gen);
                if (c) return c;
            }
        } catch (e) { /* 落回兜底 */ }
        return decodePlaceholders(gen.workspaceToCode(ws) || '');
    }

    /* 原始块代码：只要 workspaceToCode 的结果，不要 finish() 包的外壳。
       Mixly 的 getCode() 返回的是整份 app.c（含 include、app_init/app_loop、回调），
       直接丢给 sections() 会把整份文件当成主循环体塞进 USER CODE 3，函数就嵌进 main 里了。 */
    function generateRaw() {
        var gen = window.Blockly && Blockly.Arduino;
        var ws = getWorkspace();
        if (!gen) throw new Error('Blockly.Arduino 不存在（板卡还没加载完？）');
        if (!ws) throw new Error('找不到工作区');
        gen.finish = function (code) { return code; };
        try {
            return decodePlaceholders(gen.workspaceToCode(ws) || '');
        } finally {
            delete gen.finish;   /* 原型上的方法，删掉自有属性即可恢复 */
        }
    }

    /* ---------- 面板 ---------- */
    var panel = document.createElement('div');
    panel.id = 'hal-tools-panel';
    panel.style.cssText = [
        'position:fixed', 'right:22px', 'bottom:22px', 'z-index:99999',
        'width:340px', 'padding:10px 12px', 'border-radius:10px',
        'background:rgba(28,32,38,0.94)', 'color:#e8ecf1',
        'font:13px/1.5 "Microsoft YaHei",Segoe UI,sans-serif',
        'box-shadow:0 6px 20px rgba(0,0,0,0.35)',
        'border:1px solid rgba(255,255,255,0.10)'
    ].join(';');

    var title = document.createElement('div');
    title.textContent = 'HAL 部署工具';
    title.style.cssText = 'font-weight:600;margin-bottom:8px;opacity:.9;display:flex;justify-content:space-between;align-items:center';
    var meta = document.createElement('span');
    meta.style.cssText = 'font-weight:400;font-size:11px;opacity:.65';
    title.appendChild(meta);
    panel.appendChild(title);

    /* 拖动 */
    title.style.cursor = 'move';
    title.style.userSelect = 'none';
    title.addEventListener('mousedown', function (ev) {
        var rect = panel.getBoundingClientRect();
        var dx = ev.clientX - rect.left;
        var dy = ev.clientY - rect.top;
        panel.style.right = 'auto';
        panel.style.bottom = 'auto';
        panel.style.left = rect.left + 'px';
        panel.style.top = rect.top + 'px';
        function move(e2) {
            panel.style.left = (e2.clientX - dx) + 'px';
            panel.style.top = (e2.clientY - dy) + 'px';
        }
        function up() {
            document.removeEventListener('mousemove', move);
            document.removeEventListener('mouseup', up);
        }
        document.addEventListener('mousemove', move);
        document.addEventListener('mouseup', up);
        ev.preventDefault();
    });

    function makeBtn(label, color) {
        var b = document.createElement('button');
        b.textContent = label;
        b.style.cssText = [
            'flex:1', 'padding:7px 6px', 'border:0', 'border-radius:6px',
            'cursor:pointer', 'font-size:13px', 'color:#fff',
            'background:' + color, 'transition:filter .15s'
        ].join(';');
        b.onmouseenter = function () { b.style.filter = 'brightness(1.12)'; };
        b.onmouseleave = function () { b.style.filter = 'none'; };
        return b;
    }

    function row() {
        var d = document.createElement('div');
        d.style.cssText = 'display:flex;gap:8px;margin-top:8px';
        return d;
    }

    var rowA = row();
    rowA.style.marginTop = '0';
    var btnNew = makeBtn('新建工程', '#8b5cf6');
    var btnOpen = makeBtn('打开工程', '#0f766e');
    rowA.appendChild(btnNew);
    rowA.appendChild(btnOpen);
    panel.appendChild(rowA);

    var rowB = row();
    var btnMain = makeBtn('写入 main.c', '#2f7ae5');
    var btnApp = makeBtn('写入 app.c', '#646b76');
    rowB.appendChild(btnMain);
    rowB.appendChild(btnApp);
    panel.appendChild(rowB);

    var rowC = row();
    var btnBuild = makeBtn('编译 + 烧录', '#2ea36b');
    rowC.appendChild(btnBuild);
    panel.appendChild(rowC);

    /* 新建工程的输入行（默认隐藏） */
    var newBox = document.createElement('div');
    newBox.style.cssText = 'display:none;gap:8px;margin-top:8px';
    var nameInput = document.createElement('input');
    nameInput.placeholder = '工程名（字母/数字/_）';
    nameInput.style.cssText = [
        'flex:2', 'padding:6px 8px', 'border-radius:6px', 'border:1px solid rgba(255,255,255,.18)',
        'background:rgba(0,0,0,.35)', 'color:#e8ecf1', 'font-size:12px', 'outline:none'
    ].join(';');
    var btnCreate = makeBtn('创建', '#8b5cf6');
    btnCreate.style.flex = '0 0 64px';
    newBox.appendChild(nameInput);
    newBox.appendChild(btnCreate);
    panel.appendChild(newBox);

    var hint = document.createElement('div');
    hint.style.cssText = 'margin-top:6px;font-size:11px;opacity:.5;line-height:1.3';
    panel.appendChild(hint);

    var logBox = document.createElement('div');
    logBox.style.cssText = [
        'margin-top:8px', 'max-height:150px', 'overflow:auto', 'padding:6px 8px',
        'border-radius:6px', 'background:rgba(0,0,0,0.32)',
        'font:11px/1.45 Consolas,monospace', 'white-space:pre-wrap', 'word-break:break-all',
        'display:none'
    ].join(';');
    panel.appendChild(logBox);

    function log(text, kind) {
        logBox.style.display = 'block';
        var line = document.createElement('div');
        line.textContent = String(text).replace(/\s+$/, '');
        if (kind === 'ok') line.style.color = '#7ee2a8';
        if (kind === 'err') line.style.color = '#ff8f8f';
        if (kind === 'dim') line.style.color = '#9aa4b2';
        logBox.appendChild(line);
        logBox.scrollTop = logBox.scrollHeight;
    }

    var busy = false;
    function setBusy(v, text) {
        busy = v;
        [btnNew, btnOpen, btnMain, btnApp, btnBuild, btnCreate].forEach(function (b) {
            b.disabled = v;
            b.style.opacity = v ? '.55' : '1';
        });
        if (text) log(text, 'dim');
    }

    /* ---------- 工程切换 ---------- */
    function refreshTitle() {
        meta.textContent = projName() + (PROJECT === TEMPLATE ? '（模板）' : '');
        meta.title = PROJECT;
        hint.textContent = (PROJECT === TEMPLATE)
            ? '当前是模板工程：先点「新建工程」再写代码，模板要保持干净'
            : '写入 / 编译都作用在当前工程；可随时切回别的工程';
    }

    function setProject(p, why) {
        PROJECT = p;
        try { localStorage.setItem(LS_KEY, p); } catch (e) { }
        refreshTitle();
        log((why || '已切换工程') + ': ' + p, 'ok');
    }

    function copyProject(src, dst) {
        var SKIP_DIR = { build: 1, '.git': 1, '.vscode': 1 };
        var SKIP_FILE = /^(build-log\.txt)$|\.bak$|\.user$/;
        function walk(from, to) {
            fs.mkdirSync(to, { recursive: true });
            fs.readdirSync(from, { withFileTypes: true }).forEach(function (ent) {
                var s = pathMod.join(from, ent.name);
                var d = pathMod.join(to, ent.name);
                if (ent.isDirectory()) {
                    if (SKIP_DIR[ent.name]) return;
                    walk(s, d);
                } else {
                    if (SKIP_FILE.test(ent.name)) return;
                    fs.copyFileSync(s, d);
                }
            });
        }
        walk(src, dst);
    }

    btnNew.onclick = function () {
        if (busy) return;
        newBox.style.display = 'flex';
        nameInput.value = '';
        nameInput.focus();
    };

    btnCreate.onclick = function () {
        if (busy) return;
        var name = (nameInput.value || '').trim();
        if (!/^[A-Za-z0-9_-]{1,32}$/.test(name)) {
            log('[错误] 工程名只能用字母/数字/下划线/短横线（1~32 字符）', 'err');
            return;
        }
        if (name.toLowerCase() === 'temp') {
            log('[错误] temp 是模板工程，换个名字', 'err');
            return;
        }
        var dst = pathMod.join(PROJECTS_ROOT, name);
        if (fs.existsSync(dst)) {
            log('[错误] 目录已存在: ' + dst, 'err');
            return;
        }
        logBox.textContent = '';
        setBusy(true, '$ 复制模板 ' + TEMPLATE + ' -> ' + dst);
        try {
            var t0 = Date.now();
            copyProject(TEMPLATE, dst);
            log('已创建工程 ' + name + '（' + ((Date.now() - t0) / 1000).toFixed(1) + ' s）', 'ok');
            newBox.style.display = 'none';
            setProject(dst, '已切换到新工程');
        } catch (e) {
            log('[创建失败] ' + e.message, 'err');
            try { fs.rmSync(dst, { recursive: true, force: true }); } catch (e2) { }
        } finally {
            setBusy(false);
        }
    };

    btnOpen.onclick = function () {
        if (busy) return;
        var picker = document.createElement('input');
        picker.type = 'file';
        picker.webkitdirectory = true;
        picker.style.display = 'none';
        document.body.appendChild(picker);
        picker.onchange = function () {
            var f = picker.files && picker.files[0];
            document.body.removeChild(picker);
            if (!f || !f.path) return;
            /* 从被选中的文件路径里剥掉相对层级，得到工程根目录 */
            var rel = f.webkitRelativePath || '';
            var root = f.path;
            var parts = rel.split(/[\\/]/);
            for (var i = 0; i < parts.length; i++) {
                root = root.replace(/[\\/][^\\/]*$/, '');
            }
            if (!fs.existsSync(pathMod.join(root, 'Core', 'Src', 'main.c'))) {
                logBox.textContent = '';
                log('[错误] 不是 CubeMX 工程（缺 Core\\Src\\main.c）: ' + root, 'err');
                return;
            }
            setProject(root, '已打开工程');
        };
        picker.click();
    };

    /* ---------- 写入 main.c：五段分别落到 USER CODE 区 ---------- */
    var MIXLY_START = '/* <<< MIXLY START >>> */';
    var MIXLY_END = '/* <<< MIXLY END >>> */';

    /* 不能整段替换 USER CODE 内容：CubeMX 把 while(1) 的右花括号放在
       BEGIN 3 和 END 3 之间，替换会把结构吃掉。所以在标记之间插入。 */
    function setSection(text, name, body) {
        var beginTok = '/* USER CODE BEGIN ' + name + ' */';
        var endTok = '/* USER CODE END ' + name + ' */';
        var i = text.indexOf(beginTok);
        if (i < 0) return null;
        var j = text.indexOf(endTok, i);
        if (j < 0) return null;

        var head = text.slice(0, i + beginTok.length);
        var inner = text.slice(i + beginTok.length, j);
        var tail = text.slice(j);

        var block = MIXLY_START + '\n'
            + ((body && body.trim().length) ? body.replace(/\s+$/, '') + '\n' : '')
            + MIXLY_END;

        var s = inner.indexOf(MIXLY_START);
        if (s >= 0) {
            var e = inner.indexOf(MIXLY_END, s);
            if (e >= 0) {
                inner = inner.slice(0, s) + block + inner.slice(e + MIXLY_END.length);
            } else {
                inner = inner.slice(0, s) + block + '\n' + inner.slice(s);
            }
        } else {
            inner = '\n' + block + '\n' + inner.replace(/^\n+/, '');
        }
        return head + inner + tail;
    }

    function applySections(pairs) {
        var file = mainCPath();
        var text = fs.readFileSync(file, 'utf8');
        /* 先清掉上一轮的胶水调用（main.c 模式下这些符号不存在，会链接失败） */
        text = text.replace(/^[ \t]*app_(?:init|loop)\(\);[ \t]*\r?\n/gm, '');
        for (var i = 0; i < pairs.length; i++) {
            var next = setSection(text, pairs[i][0], pairs[i][1]);
            if (next === null) {
                throw new Error('main.c 里找不到 USER CODE ' + pairs[i][0] + ' 标记');
            }
            text = next;
        }
        fs.copyFileSync(file, file + '.bak');
        fs.writeFileSync(file, text, 'utf8');
    }

    btnMain.onclick = function () {
        if (busy) return;
        logBox.textContent = '';
        var code;
        try {
            code = generateRaw();   /* 必须用原始块代码，不能用 getCode() 的整份文件 */
        } catch (e) {
            log('[错误] ' + e.message, 'err');
            return;
        }
        var gen = window.Blockly && Blockly.Arduino;
        if (!gen || typeof gen.sections !== 'function') {
            log('[错误] 当前生成器不支持分段（板卡包版本旧了，重启 Mixly）', 'err');
            return;
        }
        if (!code || !code.trim()) {
            log('[错误] 画布上没有积木', 'err');
            return;
        }
        try {
            var sec = gen.sections(code);
            applySections([
                ['Includes', sec.includes],
                ['0', sec.defs],
                ['2', sec.init],
                ['3', sec.loop],
                ['4', sec.callbacks]
            ]);
            /* app.c 置空：它还在 CMakeLists 里，但不再提供任何符号。
               留一个占位函数，避免 -Wpedantic 报 "ISO C forbids an empty translation unit" */
            fs.writeFileSync(appCPath(),
                '/* main.c 模式：生成代码在 Core/Src/main.c 的 USER CODE 区 */\n'
                + '#include "app.h"\n'
                + 'void app_stub_reserved(void) { }\n',
                'utf8');
            log('[' + projName() + '] 已写入 main.c：Includes / 0 / 2 / 3 / 4 五段', 'ok');
            log('defs ' + sec.defs.length + ' 字符，loop ' + sec.loop.length + ' 字符', 'dim');
            log('app.c 已置空（不再重复定义 _write / 回调）', 'dim');
        } catch (e) {
            log('[失败] ' + e.message, 'err');
        }
    };

    /* ---------- 写入 app.c：恢复成独立编译单元 ---------- */
    btnApp.onclick = function () {
        if (busy) return;
        logBox.textContent = '';
        var code;
        try {
            code = generateCode();
        } catch (e) {
            log('[错误] ' + e.message, 'err');
            return;
        }
        if (!code || code.indexOf('void app_loop') < 0) {
            log('[错误] 生成的代码里没有 app_loop，确认选中了 HAL 板卡、画布上有积木', 'err');
            return;
        }
        try {
            var appFile = appCPath();
            if (fs.existsSync(appFile)) {
                fs.copyFileSync(appFile, appFile + '.bak');
            }
            fs.writeFileSync(appFile, code, 'utf8');
            applySections([
                ['Includes', '#include "app.h"'],
                ['0', ''],
                ['2', '  app_init();'],
                ['3', '    app_loop();'],
                ['4', '']
            ]);
            var kb = (Buffer.byteLength(code, 'utf8') / 1024).toFixed(1);
            log('[' + projName() + '] 已写入 app.c  ' + kb + ' KB / ' + code.split('\n').length + ' 行', 'ok');
            log('main.c 已恢复为 app_init/app_loop 胶水（备份 main.c.bak）', 'dim');
        } catch (e) {
            log('[写入失败] ' + e.message, 'err');
        }
    };

    /* ---------- 编译 + 烧录 ---------- */
    btnBuild.onclick = function () {
        if (busy) return;
        var bat = batPath();
        if (!fs.existsSync(bat)) {
            logBox.textContent = '';
            log('[错误] 找不到 ' + bat, 'err');
            return;
        }
        logBox.textContent = '';
        setBusy(true, '$ ' + projName() + '\\build-flash.bat');

        /* 命令串里不能有引号：Node 会把 " 转义成 \"，cmd 不认 */
        var LOG_FILE = pathMod.join(PROJECT, 'build-log.txt');
        try { fs.writeFileSync(LOG_FILE, '', 'utf8'); } catch (e) { }

        function record(text, kind) {
            log(text, kind);
            try { fs.appendFileSync(LOG_FILE, String(text).replace(/\s+$/, '') + '\r\n', 'utf8'); } catch (e) { }
        }

        var child = cp.execFile(
            process.env.ComSpec || 'C:\\Windows\\System32\\cmd.exe',
            ['/d', '/c', 'chcp 65001 >nul && build-flash.bat /nopause'],
            { cwd: PROJECT, windowsHide: true, maxBuffer: 32 * 1024 * 1024 }
        );
        child.stdout.on('data', function (d) { record(d.toString()); });
        child.stderr.on('data', function (d) { record(d.toString()); });
        child.on('error', function (e) {
            record('[启动失败] ' + (e.code || '') + ' ' + e.message, 'err');
            setBusy(false);
        });
        child.on('close', function (code) {
            setBusy(false);
            record('—— 结束，退出码 ' + code + ' ——', code === 0 ? 'ok' : 'err');
            record('完整日志: ' + LOG_FILE, 'dim');
        });
    };

    /* ---------- 等界面就绪再挂上去 ---------- */
    var tries = 0;
    var timer = setInterval(function () {
        tries++;
        if (window.Blockly && Blockly.Arduino) {
            clearInterval(timer);
            refreshTitle();
            document.body.appendChild(panel);
            if (PROJECT === TEMPLATE) {
                log('当前是模板工程 temp（干净状态，不含用户代码）', 'dim');
                log('先点「新建工程」，之后写入/编译都作用在新工程里', 'dim');
            }
            console.log('[hal-tools] 面板已加载');
        } else if (tries > 300) {
            clearInterval(timer);
            console.warn('[hal-tools] 等待界面超时，放弃挂载');
        }
    }, 100);
})();
