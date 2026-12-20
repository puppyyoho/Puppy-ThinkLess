// SHA-256 of the exact LF-normalized backend, in the same order as variants.
// Reject edits outside the known release + patch combinations.
import { editOpenAiPatch } from './openai-patch.js?v=2.8.2';
const variants = ['stock', 'vertex', 'neon', 'carbon', 'beta3', 'current'];
const releases = [
    // 1.13.0
    [
        'e641557efe002ce82ed09474bfc6f28651bd33625b8caca1a3c47a6c28575bc6',
        '614e3794e7060e828ccdbca45e756be0854f9f31d4eb2ff796d5aba3975e8551',
        '10702046360802b47c96de36e38aa0be8eeaa362d9805b9246e1278a0bb6e2ac',
        '8e0de618634e755c14ad067848b29f5cdab9a7d0f5a3bc5311ff9aa4793704e4',
        '89736ccfe1443feed0b8d630c1146ed5182f309e9a99aa0013c73117575c8482',
        '3d1caf8cee5c51e8ca971f1bab79488198f99828d1eaecd229660d31efa69c38',
    ],
    // 1.13.1
    [
        'b14d36ae8f5101842abfb6d2e2e94d1351dfbb7311e240a6dc5faafde4dc3502',
        '58c6c04bc5e0d9824ce3518148b7b89107c01ba24d4983e941c6377292eff9c9',
        '875a36fc12209691b34f584d61d924b2d3b27d1f4c987c9186f73f027deec1ba',
        '52f1813587055de129e427d60a13b8dcd7f7a1eb9eddd5c414a8edf8f50fc8b0',
        'a4db39f7d2d1274efa2f017c997d8053c45d24ff233165106453e7957615e7fd',
        'a31c7120cb73adb8c083b47016565ffe1e66f519ce4df2ddd563ac043d9eb3d2',
    ],
    // 1.13.2
    [
        '73fc11bc9af360886f7a4b35dadee3ea751227cfbe5942693b076545d4de2356',
        '2840fbf90bfa6cf0733351dfc0c3ef3ff0a77682f9b19d04e346e215532e42a8',
        'e4295e5db9111d668de22d99b2a86fc1246558fa31e652e2fb31b646234267b9',
        'a574629adb2cc69037a10bcf1b0f3d0e319e710f4fa5e6b83bf75c7ef1de2277',
        '9057340d1c62df509bb2b034ff28234f49bf02b01d3c18e26e0ec6082930a9e0',
        'a0d39385388cf89a4e823dea6e0cdd7a13e8223b05af007448be3a1e6c4fcc71',
    ],
    // 1.13.3
    [
        '4a345975c5e7febf2944d9f20ef4faeae3b5537ce806f60a6beadf5b136a1ce4',
        'e71f229e7b5c9a2b0bc9aee94c67e78a88e4829adea9874f249ea6a60896c745',
        'a4437a9290b4cf35f144f4956cf29cf5bcba7110c311e5e8878efd3d9aa99978',
        '045c07dd6f5321fa12ec687d0d3d58e0826bf8b6f41a05a4bf170a6d1d2ba059',
        '73fa6e491b449b5d11bc030d31b2f5e917599cf1a5c415cab2fbf026325c0954',
        '4db85f4e93defe53385a43dcbcec66e264961df374ba9262dfdfe0629f0bbfbe',
    ],
    // 1.13.4
    [
        'e848e3274cd0b654f1da205aee830d1593175abf7631d12ed0c3aa7e3a0e011b',
        'd472ae9ea4c1f8499fd4190859b3e95b95a88137c0d347e73f29aa4d517aff7d',
        'b6e6118d4f4234af6fdd2f448ce338c48e73dc72c7eeb6ea3f4ab871b9628448',
        'f90351dc75abcedda06dc6cfe6e65f86bec4568f02882f8a5b73b540ec62782c',
        '3c09d3cfe78e5c95da6b695c6c38b68128a9ad26f3e720ef6075a69aa6de0445',
        'c87d11fe772e6c878d697b7fac6f73bb39ee28e7d35f6f624791263a1722261f',
    ],
    // 1.13.5
    [
        '9c4753683b644ec1ccd2280e1a16db6dc69be2329ec913fe0f75a245c40a4d50',
        'e41128edd70c8128f1ac1e02bbf41f303fa80862f5f299393062e88bff70b051',
        'daa6eddb16206dc536956b69dbc99e8cb67ee1807b0429417a5c939b413f345e',
        'dd4bdb4b61013decd27d924344cdd998377f67b5a178ecd0fe37192694050b3e',
        'cb24bdcd2e0fe96748ccb98bdc37cd5f26291093adc4b4d4e99546fb2661aab7',
        '3f3c161972d5c025bc0f881f93cde2ae7f961a00eb197bd86dc5edee8ae27590',
    ],
    // 1.14.0
    [
        'c6c0c439b6abbc985c48b02a7830d8a439d484be16fd87cf08a176374d411aac',
        'ceaea412f901a85fdd122fac2743ad7afa5375253cc441f46c3b14fb07be2361',
        'f72382c4237e4ffb7cdf9a93fc4a3c9cb6edd98ecadfdd51978531c2ad587247',
        '2ed61e1c7ae12a344020e885f96ee154a3b157499016c634ddb7abbe22eb7df6',
        '428d9796c77a1023f5a7828fea1c38414c012506ff423dcf26af3b2f0e226c80',
        '1dea0b44f28501ce008d68b3b435f61256ede4a8cd9725507e43520fa93d77d1',
    ],
    // 1.15.0
    [
        '5d39e2503a064eb331ef0bfb8a3cd3e2c79d9c2285d4643070465920711fee03',
        '58037f31ff6780caab58d08d74093724e31439cc8c023a7f092af9f4dbd8a63b',
        'e5102d3e680bb6ad408b986c4c23db324554e8b82efbba7ccf42bf0c841045f9',
        '87d0f79882ef90db0a7cac3bf6c98046544bb0c1ecc81bc4813d6e05ed331f03',
        '748bc1ec6dfd93b7ce49bcaf6527240b32f53245f4ff9566aa9754b9b74b4bee',
        'd1894dd486cceeab43e0a55a202931e8f08dd4737aa574e280ee6b02358116d3',
    ],
    // 1.16.0
    [
        'bdf722e2c79bdbeba3e8bd0fcf5d0b8a5771ef00d19b2237744f526cd772ccb4',
        'dad8690ebdc7c91d78e5a7f37539a08532a58c9cbda86ac57f6ea1295b35864f',
        '7d88793b890143996b2a3f69662ffa1c3b539abe91c3a116fbe3837ac2787169',
        'c795e435d32b8567bb8f18ffda47e2817b00a3043185846ced9326babfe61a40',
        '7416d68b9f3a98fbf3b8bf4922a7c2390efb3672190473206d06e38365055cb5',
        '6199d01ae525aec17f8fb1ab7f31fee113b56b964768591ec416499ff67e4582',
    ],
    // 1.17.0
    [
        'f8eaddec63dd22dc5fc5d1e101428dd56c7d85f9cd1fe2f6dc350d12005a88ea',
        '2abc986027871a36e2a5c71e3f76ff0bbbf518800958e1dc4190ff63b7caa0f5',
        'dc26ea3049c2bc9e246f29b85b9d8f5a15f5a8f5431e14b1e58e1d753ad3256d',
        '7ea19be9112922a9a284dd48b798616ffd9cce1ee85ea2cf18426b7db73bfbc4',
        '7cfb652d825e74302bbaa37d3b569e93b5e92d3c5768314c61cf3848860eedb4',
        'b5c43d0cf6c97c8a7e4713b62d4d09745bd23dc65e14c074282a8767aeb89d3d',
    ],
    // 1.18.0
    [
        '43b70de92b41d0992a957589863b29c7342849e1201ae08c3c26cba6844cf052',
        '7c1b04cd9e84d12defc900c00dd82c17c8bfdd97af1251264cb2aea8c3143c47',
        'cac974695a95911b423f596ff24e6dfc84ff82709a60a6a33fdb8e448b99c47f',
        'c50a750901dcde5bc897dbaa4f1d0cd7bc58313c6e18221f6a81cfb1e277145c',
        '79f5b01612c84a50f5378d43a3645557cab69d1cd6a664c5014da6bfd327f755',
        '187947afdbc3eadf00fe6e0d7cc21aa79b116e8dbd51107783150868b6b9bfc6',
    ],
    // 1.19.0 / 1.19.1
    [
        '53f429859efcfb29dd8becfebf7ff0ae49256ea795a0c81c320930fab5a407e7',
        '8b34b0c0cb2e4243c88070dd0eaae51ea595cf56d66f5e64536804bb00d22db1',
        '70cc65aeb831372035c45bf88758dd9ea2436cd3738089ea55b8174856721e9d',
        'f08c07c6fc786f3e100d55eac23fec897b7471e75ec2962636f20dcd6df04cb7',
        '41377d3e4fac78318068dd62c05e773734b41108c1056edf84e7af87c8143f9f',
        '0c69754522e330756e1a9a597653b4f4945a32ad060e8d6ac7ae7ad67b64a7bf',
    ],
];
const filename = 'chat-completions.js';
const backupKey = 'puppyThinkLess.vertexBackup.v1';

async function identify(text) {
    const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    const hex = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, '0')).join('');
    const row = releases.find(hashes => hashes.includes(hex));
    return row && {row, version:variants[row.indexOf(hex)]};
}

function anchor(lines, marker) {
    const start = lines.findIndex(line => line.startsWith('async function sendMakerSuiteRequest('));
    const i = lines.findIndex((line,index) => index >= start && line.startsWith(marker));
    if (start < 0 || i < 0) throw new InstallError('找不到对应的 Vertex 代码，未修改文件。');
    return i;
}

function addPatch(lines) {
    lines.splice(anchor(lines, '            return response.send(reply);'), 0,
        '            if (puppyGemini4 && generateResponseJson.usageMetadata) {',
        '                reply.usageMetadata = generateResponseJson.usageMetadata;',
        '            }');
    lines.splice(anchor(lines, '        if (stream) {'), 0,
        '        if (puppyGemini4 && generateResponse.ok && body.generationConfig?.thinkingConfig?.thinkingLevel) {',
        "            response.setHeader('X-Puppy-Vertex-Thinking', body.generationConfig.thinkingConfig.thinkingLevel);",
        '        }', '');
    lines.splice(anchor(lines, '        if (isThinkingConfigModel(model)) {'), 1,
        '        if (puppyGemini4 && request.body.puppy_neon_low === true &&',
        "            (reasoningEffort === 'low' || (model === 'gemini-helium' && ['min', 'minimal'].includes(reasoningEffort)))) {",
        "            generationConfig.thinkingConfig = { thinkingLevel: reasoningEffort === 'low' ? 'LOW' : 'MINIMAL', includeThoughts: includeReasoning };",
        '        } else if (isThinkingConfigModel(model)) {');
    lines.splice(anchor(lines, '    const model = String(request.body.model);') + 1, 0,
        "    const puppyGemini4 = useVertexAi && request.body.puppy_neon === true && ['gemini-4-neon', 'gemini-4-carbon', 'gemini-4-hydrogen', 'gemini-helium'].includes(model);");
}

function removePatch(lines, version) {
    const hasHeader = ['beta3','vertex','current'].includes(version);
    lines.splice(anchor(lines, '    const puppy'), 1);
    lines.splice(anchor(lines, '        if (puppy'), hasHeader ? 4 : 3, '        if (isThinkingConfigModel(model)) {');
    if (hasHeader) lines.splice(anchor(lines, '        if (puppyGemini4 && generateResponse.ok'), 4);
    lines.splice(anchor(lines, '            if (puppy'), 3);
}

class InstallError extends Error {}

// Follow only fixed paths from the granted directory. Never enumerate,
// ascend from the chosen folder or create missing entries.
export async function findVertexFile(root) {
    const dirs = ['src','endpoints','backends'];
    const selected = (root.name || '').toLowerCase();
    const depth = dirs.indexOf(selected);
    const candidates = depth >= 0 ? [dirs.slice(depth+1),dirs] : [dirs];
    if (depth < 0 && selected !== 'sillytavern') candidates.push(['SillyTavern',...dirs]);
    for (const parts of candidates) {
        try {
            let dir = root;
            for (const name of parts) dir = await dir.getDirectoryHandle(name, {create:false});
            const handle = await dir.getFileHandle(filename, {create:false});
            return {handle, path:[root.name,...parts].join(' › ')};
        } catch (error) {
            if (!['NotFoundError','TypeMismatchError'].includes(error.name)) throw error;
        }
    }
    throw new InstallError('没找到目标文件，请重新选择酒馆根目录，或按上方路径手动选文件。');
}

export async function planPatch(file, { removeOnly = false } = {}) {
    if (file.name !== filename || file.size > 256 * 1024) throw new InstallError('请选酒馆 backends 文件夹里的 chat-completions.js。');
    const before = new TextDecoder('utf-8', { fatal:true, ignoreBOM:true }).decode(await file.arrayBuffer());
    const newline = before.includes('\r\n') ? '\r\n' : '\n';
    const lines = before.split(newline);
    const match = await identify(lines.join('\n'));
    if (!match) {
        if (before.includes('isGemini4Model(m) ||') && before.includes('isGemini4 ? thinkingBudget.toUpperCase()')) {
            throw new InstallError('该版本已有 Vertex 原生档位支持，未适配此联合补丁。文件未改动。');
        }
        throw new InstallError('文件与已验证的酒馆版本不符，未修改。');
    }
    const {version, row} = match;
    if (removeOnly && version === 'stock') return { before, after:before, version, uninstall:false };
    const uninstall = removeOnly || version === 'current';
    if (version !== 'stock') removePatch(lines, version);
    if (!uninstall) addPatch(lines);
    if (!uninstall || version === 'current') editOpenAiPatch(lines, uninstall);
    const target = await identify(lines.join('\n'));
    if (target?.row !== row || target.version !== (uninstall ? 'stock' : 'current')) {
        throw new InstallError('补丁校验失败，未修改文件。');
    }
    return { before, after:lines.join(newline), version, uninstall };
}

export async function writePatch(handle, plan, storage) {
    if (handle.requestPermission && await handle.requestPermission({mode:'readwrite'}) !== 'granted') {
        throw new InstallError('未获得写入权限，原文件未改动。');
    }
    const file = await handle.getFile();
    const current = await planPatch(file);
    if (current.before !== plan.before || current.after !== plan.after) {
        throw new InstallError('文件已变化，请重新选择。');
    }
    try {
        storage.setItem(backupKey, current.before);
        if (storage.getItem(backupKey) !== current.before) throw new Error();
    } catch {
        throw new InstallError('浏览器无法保存备份，已停止安装。');
    }
    const writer = await handle.createWritable();
    try {
        await writer.write(current.after);
        await writer.close();
        const saved = await handle.getFile();
        if (await saved.text() !== current.after) throw new Error();
    } catch {
        try { await writer.abort(); } catch { /* Already closed. */ }
        throw new InstallError('写入未确认，请先检查文件。可下载上次备份恢复。');
    }
}

function download(text) {
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([text], {type:'application/octet-stream'}));
    link.download = filename;
    try { link.click(); }
    finally { setTimeout(() => URL.revokeObjectURL(link.href), 30000); }
}

export function mountVertexInstaller(box, onWritten = () => {}) {
    const get = name => box.querySelector('[data-v-' + name + ']');
    const pick = get('pick'), apply = get('apply'), cancel = get('cancel');
    const backup = get('backup'), status = get('status'), input = get('input');
    const notice = get('download');
    function downloadCopy(text, kind, next = '') {
        const title = document.createElement('strong');
        try {
            download(text);
            title.textContent = kind + '已发起下载';
            notice.replaceChildren(title, '请在浏览器下载列表中确认 ' + filename + ' 是否已保存。' + next);
        } catch {
            title.textContent = kind + '未能发起下载';
            notice.replaceChildren(title, '请换用独立浏览器重试。');
        }
        notice.scrollIntoView({block:'nearest'});
    }
    const folder = get('folder'), hint = get('hint'), path = get('path');
    const fileImport = get('import'), help = get('help');
    const folders = typeof window.showDirectoryPicker === 'function';
    const picker = typeof window.showOpenFilePicker === 'function';
    let selected, fallback = '';
    const canCheck = !!window.crypto?.subtle;
    function setBusy(busy) {
        folder.disabled = pick.disabled = input.disabled = backup.disabled = busy;
        if (busy) notice.textContent = '';
    }
    function reset(message = '', showPath = false) {
        selected = null;
        notice.textContent = '';
        get('root').textContent = 'SillyTavern › src › endpoints › backends';
        status.textContent = message;
        folder.hidden = !folders || !canCheck;
        hint.hidden = folder.hidden || !!fallback;
        path.hidden = !canCheck || (!hint.hidden && !showPath);
        pick.hidden = !picker || !canCheck;
        fileImport.hidden = !canCheck || (!fallback && folders && picker);
        help.hidden = fileImport.hidden;
        const primary = !folder.hidden && !fallback ? folder : !pick.hidden && fallback!=='file' ? pick : fileImport;
        for (const option of [folder,pick,fileImport]) option.classList.toggle('primary',option===primary);
        folder.textContent = fallback ? '重试文件夹' : '选择酒馆文件夹';
        pick.textContent = fallback === 'file' ? '重试选文件' : folders ? '手动选文件' : '选择文件安装';
        apply.hidden = cancel.hidden = true;
        setBusy(false);
        apply.disabled = cancel.disabled = false;
        try { backup.hidden = !localStorage.getItem(backupKey); } catch { backup.hidden = true; }
    }
    // A WebView can expose a picker but immediately reject it, even without
    // displaying a dialog. A new picker must always follow a new user action.
    function failed(error, stage) {
        if (error instanceof InstallError) {
            if (stage==='write') fallback='file';
            reset(error.message,true);
            return;
        }
        fallback = stage==='folder' && picker ? 'folder' : 'file';
        const message = {
            folder: picker ? '未选到文件夹。请点「手动选文件」，按上方路径选择文件。'
                : '未选到文件夹。可用系统选文件生成副本。',
            file: '未选到文件。可重试或生成副本。',
            read: '无法读取文件，请检查权限后重新选择。',
            write: '未能完成写入，请检查权限。也可以用系统选文件生成副本。',
        };
        reset(message[stage],true);
    }
    async function inspect(file, handle) {
        const plan = await planPatch(file);
        const writable = !!handle?.createWritable;
        const action = plan.uninstall ? '卸载' : plan.version === 'stock' ? '安装' : '升级';
        selected = {plan, handle, writable};
        backup.hidden = true;
        status.textContent = (plan.uninstall ? '已安装联合补丁。卸载会同时移除 Vertex 和 OpenAI 补丁。' :
            plan.version === 'vertex' ? '已安装 Vertex 补丁，可升级并加入 OpenAI 支持。' :
            plan.version === 'stock' ? '已识别酒馆原版。' : '已识别旧补丁。') +
            (writable ? '确认后在此浏览器备份并修改所选文件。' : '浏览器只支持下载，请自行替换文件。');
        folder.hidden = hint.hidden = pick.hidden = fileImport.hidden = help.hidden = true;
        path.hidden = false;
        apply.hidden = cancel.hidden = false;
        apply.classList.toggle('uninstall',plan.uninstall);
        apply.textContent = writable ? '确认' + action : plan.uninstall ? '下载原版' : '下载补丁版';
    }
    async function choose(useFolder) {
        setBusy(true);
        let stage = useFolder ? 'folder' : 'file';
        try {
            const root = useFolder ? await window.showDirectoryPicker({mode:'read'}) : null;
            if (useFolder && !root) return failed(null,stage);
            const found = root
                ? await findVertexFile(root)
                : {handle:(await window.showOpenFilePicker({multiple:false}))?.[0]};
            if (!found.handle) return failed(null,stage);
            stage = 'read';
            if (root) get('root').textContent = found.path;
            await inspect(await found.handle.getFile(), found.handle);
        } catch (error) { failed(error,stage); }
    }
    folder.onclick = () => choose(true);
    pick.onclick = () => choose(false);
    // Use a real, single-file input. Never import the whole SillyTavern tree.
    input.onchange = () => {
        const file = input.files?.[0];
        input.value = '';
        if (!file) return;
        setBusy(true);
        inspect(file).catch(error => failed(error,'read'));
    };
    cancel.onclick = () => reset();
    apply.onclick = async () => {
        if (!selected) return;
        const {plan, handle, writable} = selected;
        apply.disabled = cancel.disabled = true;
        if (!writable) {
            reset('未修改原文件。',true);
            downloadCopy(plan.after, plan.uninstall ? '原版文件' : '补丁版文件', '保存后请备份并替换原文件，再重启酒馆。');
            return;
        }
        try {
            await writePatch(handle, plan, localStorage);
            fallback = '';
            reset((plan.uninstall ? '已卸载' : '已安装') + '，文件校验通过。请重启酒馆。');
            onWritten();
        } catch (error) { failed(error,'write'); }
    };
    backup.onclick = async () => {
        setBusy(true);
        try {
            const text = localStorage.getItem(backupKey);
            const plan = await planPatch(new File([text], filename));
            downloadCopy(plan.before, '备份文件');
        } catch { notice.textContent = '未找到可用的备份。'; }
        finally { setBusy(false); }
    };
    reset(!canCheck ? '请在运行酒馆的设备上通过 127.0.0.1 或 HTTPS 打开。'
        : !folders && !picker ? '此浏览器只能生成副本，需手动替换原文件。' : '');
}
