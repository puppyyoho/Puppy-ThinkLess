// Invoked locally by the user, from the SillyTavern root. No server, remote
// requests, package installation, or access to account settings is required.
import { webcrypto, randomUUID } from 'node:crypto';
import { lstat, readFile, writeFile, rename, unlink, realpath, chmod } from 'node:fs/promises';
import { resolve, basename } from 'node:path';
import { planPatch } from './vertex-installer.js';

globalThis.crypto ??= webcrypto;
const target = resolve(await realpath('.'), 'src/endpoints/backends/chat-completions.js');

async function checkedRead() {
    const meta = await lstat(target);
    if (!meta.isFile() || meta.size > 256 * 1024 || await realpath(target) !== target) {
        throw new Error('目标文件不符合要求。');
    }
    return {bytes:await readFile(target), mode:meta.mode & 0o777};
}

async function main(action) {
    if (!['install','remove'].includes(action)) throw new Error('请选择安装或卸载。');
    const {bytes, mode} = await checkedRead();
    const plan = await planPatch({name:basename(target), size:bytes.length, arrayBuffer:async()=>bytes}, {removeOnly:action === 'remove'});
    if (action === 'install' && plan.uninstall) {
        console.log('已安装当前转发补丁，无需重复安装。');
        return;
    }
    if (action === 'remove' && !plan.uninstall) {
        console.log('已是酒馆原版，无需卸载。');
        return;
    }
    const id = randomUUID();
    const backup = target + '.puppy-' + id + '.bak';
    const temp = target + '.puppy-' + id + '.tmp';
    const next = Buffer.from(plan.after);
    await writeFile(backup, bytes, {flag:'wx', mode:0o600});
    if (!(await readFile(backup)).equals(bytes)) throw new Error('备份校验失败，已停止。');
    console.log('原文件备份 ' + backup);
    let staged = false;
    try {
        await writeFile(temp, next, {flag:'wx', mode:0o600});
        staged = true;
        await chmod(temp, mode);
        if (!(await readFile(temp)).equals(next)) throw new Error('临时文件校验失败，已停止。');
        if (!(await checkedRead()).bytes.equals(bytes)) throw new Error('文件已变化，请重新检查。');
        await rename(temp, target);
        staged = false;
        if (!(await checkedRead()).bytes.equals(next)) throw new Error('写入未确认，请检查上方备份。');
    } finally {
        if (staged) await unlink(temp).catch(()=>{});
    }
    console.log((action === 'install' ? '转发补丁已安装' : '已恢复酒馆原版文件') + '，校验通过。请重启酒馆。');
}

main(process.argv[2]).catch(error=>{
    console.error('小狗 · ' + (error.code === 'ENOENT' ? '未找到酒馆文件，请在酒馆根目录运行。' : error.message));
    process.exitCode = 1;
});
