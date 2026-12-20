import { channelName, routes, modes, protectionNames, time } from './insights.js?v=2.8.0-beta.2';
import { lockName, outlineNote } from './locks.js?v=2.8.0-beta.2';

const number = n => Number.isFinite(n) ? n : '—';
const pick = (table, key) => Object.hasOwn(table, key) ? table[key] : '—';
const statuses = ['已完成','已停止','酒馆流中断','请求中断','接口报错','达到输出上限','内容被过滤',
    '酒馆已输出 · 统计不完整','统计读取中断','流结束，未收到完成标记','已尝试续写','续写已取消',
    '停顿 10 秒，准备续写','无法停止，跳过续写','正在输出正文','收到推理片段','等待正文首字','等待完整回复','等待流结束'];

// Only copy known labels and numeric measurements. Never copy arbitrary DOM or server text.
export function diagnosis(row) {
    const status = statuses.includes(row.status) || /^HTTP \d{3}$/.test(row.status) ? row.status : '—';
    const family = row.mode === 'observe' ? '其他模型' : ['Neon','Carbon'].includes(row.family) ? row.family : '自定义';
    if (row.idle) return [
        'Puppy ThinkLess 2.8.0-beta.2 · 暂无本轮数据',
        family + ' · ' + channelName(row),
        '统计开关 ' + (row.monitor ? '开' : '关'),
        '思考控制 ' + (row.mode === 'off' ? '关闭' : pick(modes,row.mode)),
        '当前设置 ' + (row.mode === 'observe' ? routes.observe : row.openai ? 'OpenAI 原生' : row.vertex ? 'Vertex 原生' : row.openrouter ? routes.openrouter : pick(routes,row.transport)),
        '篇幅保护 ' + (row.protect ? pick(protectionNames,row.protection) : '关闭'),
    ].join('\n');
    const usage = row.thoughts == null ? '未收到分项' : number(row.thoughts) + ' tokens';
    const tag = row.ambiguous ? '多标签' : row.malformed ? '嵌套异常' : row.chars == null ? '未识别' : row.closed ? '已闭合' : '未闭合';
    return [
        'Puppy ThinkLess 2.8.0-beta.2 · ' + status,
        [family, channelName(row), row.stream ? '流式' : '非流式'].join(' · '),
        '思考控制 ' + pick(modes,row.mode) + (row.target == null ? '' : ' · 软目标 ' + number(row.target)),
        '本地请求 ' + pick(routes,row.route) + (['standard','vertex','google','openrouter'].includes(row.route) ? ' LOW' : ''),
        '提示词 ' + (row.hintMissing ? '未确认' : row.hintSent ? '已写入' : '未追加'),
        row.composition ? '思维链锁 '+lockName(row.lock) : row.lockSkipped && '思维链锁未写入',
        outlineNote(row),
        '篇幅保护 ' + (row.protect ? pick(protectionNames,row.protection) : '关闭'),
        row.protect && '预设段落 ' + number(row.chars) + (row.words ? ' / ' + number(row.words) : '') + ' 字 · ' + tag,
        '原生思考 ' + usage + ' · 输出总计 ' + number(row.total),
        '响应头 ' + time(row.headersAt) + ' · 首块 ' + time(row.packetAt),
        '推理 ' + time(row.reasoningAt) + ' · 正文首字 ' + time(row.first),
        '酒馆显示 ' + time(row.displayAt) + ' · 总耗时 ' + time(row.duration),
    ].filter(Boolean).join('\n');
}

export async function copyDiagnosis(button, row) {
    const text = diagnosis(row);
    const root = button.getRootNode();
    try {
        await navigator.clipboard.writeText(text);
    } catch {
        // HTTP LAN deployments often lack the Clipboard API.
        const area = document.createElement('textarea');
        area.readOnly = true;
        area.value = text;
        area.setAttribute('aria-label','诊断信息');
        area.className = 'copy-fallback';
        root.querySelector('.copy-fallback')?.remove();
        button.after(area);
        area.focus();
        area.select();
        try {
            if (!document.execCommand('copy')) throw Error();
        } catch {
            button.textContent = '请长按复制';
            area.onblur = () => { area.remove(); button.textContent = '复制诊断'; };
            return;
        }
        area.remove();
        button.focus({preventScroll:true});
    }
    button.textContent = '已复制';
    setTimeout(() => { if (button.textContent === '已复制') button.textContent = '复制诊断'; },1800);
}

export function localDay(date) {
    return [date.getFullYear(),date.getMonth()+1,date.getDate()].join('-');
}

export function week(now = new Date()) {
    return Array.from({length:7}, (_,i) => {
        const date = new Date(now.getFullYear(), now.getMonth(), now.getDate()-6+i);
        return {key:localDay(date), label:i===6 ? '今天' : (date.getMonth()+1)+'/'+date.getDate()};
    });
}

// Only retain day totals for entries that roll off the 50-row history.
export function summarize(rows, previous = {}, dates = week()) {
    const days = {};
    for (const {key} of dates) {
        days[key] = {count:0, complete:0, chars:0, wait:0, samples:0, ...previous[key]};
    }
    for (const row of rows) {
        const day = days[localDay(new Date(row.at))];
        if (!day) continue;
        day.count++;
        if (row.status === '已完成' || row.localDone) day.complete++;
        day.chars += row.outputChars || 0;
        if (Number.isFinite(row.first)) {
            day.wait += row.first;
            day.samples++;
        }
    }
    return days;
}
