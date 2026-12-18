import { routes, modes, protectionNames, time } from './insights.js?v=2.4.0-beta.1';

const number = n => Number.isFinite(n) ? n : '—';
const pick = (table, key) => Object.hasOwn(table, key) ? table[key] : '—';
const statuses = ['已完成','已停止','酒馆流中断','请求中断','接口报错','达到输出上限','内容被过滤',
    '酒馆已输出 · 统计不完整','统计读取中断','流结束，未收到完成标记','已尝试续写','续写已取消',
    '停顿 10 秒，准备续写','无法停止，跳过续写','正在输出正文','收到推理片段','等待正文首字','等待完整回复','等待流结束'];

// Only copy known labels and numeric measurements. Never copy arbitrary DOM or server text.
export function diagnosis(row) {
    const status = statuses.includes(row.status) || /^HTTP \d{3}$/.test(row.status) ? row.status : '—';
    const family = ['Neon','Carbon'].includes(row.family) ? row.family : '自定义';
    if (row.idle) return [
        'Puppy ThinkLess 2.4.0-beta.1 · 暂无本轮数据',
        family + (row.vertex ? ' · Vertex AI' : ' · OpenAI 兼容'),
        '统计开关 ' + (row.monitor ? '开' : '关'),
        '思考控制 ' + (row.mode === 'off' ? '关闭' : pick(modes,row.mode)),
        '当前设置 ' + (row.vertex ? 'Vertex 原生' : pick(routes,row.transport)),
        '篇幅保护 ' + (row.protect ? pick(protectionNames,row.protection) : '关闭'),
    ].join('\n');
    const usage = row.thoughts == null ? '未收到分项' : number(row.thoughts) + ' tokens';
    const tag = row.ambiguous ? '多标签' : row.malformed ? '嵌套异常' : row.chars == null ? '未识别' : row.closed ? '已闭合' : '未闭合';
    return [
        'Puppy ThinkLess 2.4.0-beta.1 · ' + status,
        [family, row.vertex ? 'Vertex AI' : 'OpenAI 兼容', row.stream ? '流式' : '非流式'].join(' · '),
        '思考控制 ' + pick(modes,row.mode) + (row.target == null ? '' : ' · 软目标 ' + number(row.target)),
        '本地请求 ' + pick(routes,row.route) + (['standard','vertex','google'].includes(row.route) ? ' LOW' : ''),
        '提示词 ' + (row.hintMissing ? '未确认' : row.hintSent ? '已写入' : '未追加'),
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

export function renderDaily(list, rows, previous, selected, onSelect) {
    const dates = week();
    const days = summarize(rows,previous,dates);
    const key = Object.hasOwn(days,selected) ? selected : dates.at(-1).key;
    const d = days[key];
    const title = dates.find(x => x.key === key).label;
    const max = Math.max(1,...Object.values(days).map(day => day.count));
    const seconds = Math.round(d.wait);
    const wait = !d.samples ? '—' : seconds < 60 ? time(d.wait) : Math.floor(seconds/60)+' 分 ' + seconds%60 + ' 秒';
    const box = document.createElement('section');
    box.className = 'daily';
    box.innerHTML = '<h3>小狗每日报告</h3><small></small><div class="day-bars"></div><div class="daily-grid"></div>';
    box.querySelector('small').textContent = d.count ? title + '陪你生成了 ' + d.count + ' 次，完成 ' + d.complete + ' 次。' : title + '还没有生成记录。';
    for (const date of dates) {
        const btn = document.createElement('button');
        const count = days[date.key].count;
        btn.type = 'button';
        btn.setAttribute('aria-pressed',String(date.key === key));
        btn.setAttribute('aria-label',date.label + ' 生成 ' + count + ' 次');
        const bar = document.createElement('i');
        bar.style.height = Math.max(3,Math.round(48*count/max)) + 'px';
        btn.append(String(count),bar,date.label);
        btn.onclick = () => onSelect(date.key);
        box.querySelector('.day-bars').append(btn);
    }
    for (const [name,value] of [['收到文字',d.chars.toLocaleString('zh-CN')+' 字'],['累计等待首字',wait],
        ['平均首字',d.samples ? time(d.wait/d.samples) : '—'],['完成率',d.count ? Math.round(100*d.complete/d.count)+'%' : '—']]) {
        const item = document.createElement('div');
        const b = document.createElement('b');
        b.textContent = value;
        item.append(name,b);
        box.querySelector('.daily-grid').append(item);
    }
    const info = document.createElement('small');
    info.textContent = '按本机发起日期统计，含未完成请求。文字计入可见预设段落与正文的文字和数字。首字仅计实测的 ' + d.samples + ' 次。';
    box.append(info);
    list.append(box);
}
