import { channelName, groups, routes, time } from './insights.js?v=2.8.0-beta.7';

export function advise(rows,profile) {
    if (!profile?.id) return [];
    const recent = rows.filter(r=>r.mode!=='observe' && r.profileId===profile.id && r.protect && r.words>0 && r.route && r.route!=='skip' &&
        !r.hintMissing && ['已完成','达到输出上限'].includes(r.status));
    const last = recent[0];
    if (!last) return [];
    const matched = recent.filter(r=>r.words===last.words && r.stream===last.stream && r.tagId===last.tagId);
    return groups(matched.map(r=>r.ambiguous ? {...r,closed:false} : r))
        .filter(g=>g.firstN>=3 && g.pass>0)
        .sort((a,b)=>b.pass/b.checked-a.pass/a.checked || a.first-b.first);
}

export function channels(rows) {
    const map = new Map();
    for (const row of rows) {
        if (!row.channelId) continue;
        const key=row.channelId;
        if (!map.has(key)) map.set(key,{key,vertex:row.vertex,openai:row.openai,openrouter:row.openrouter,routes:new Map(),count:0,ok:0,stream:0,thoughts:0,usage:0});
        const entry=map.get(key);
        entry.count++;
        const route=row.route;
        const record=entry.routes.get(route) || {sent:0,ok:0,forwarded:0};
        record.sent++;
        if (row.forwarded) record.forwarded++;
        entry.routes.set(route,record);
        if (row.status!=='已完成') continue;
        entry.ok++; record.ok++;
        if (row.stream && Number.isFinite(row.packetAt)) entry.stream++;
        if (Number.isFinite(row.thoughts)) entry.thoughts++;
        if (Number.isFinite(row.total) || Number.isFinite(row.candidates)) entry.usage++;
    }
    return [...map.values()];
}

export function showAdvice(box,rows,profile) {
    function card(title,...lines) {
        const article=document.createElement('article');
        for (const [i,line] of [title,...lines].entries()) {
            const node=document.createElement(i?'small':'b');
            node.textContent=line;
            article.append(node);
        }
        box.append(article);
    }
    const picks=advise(rows,profile);
    if (!profile?.id) {
        card('智能推荐 · 暂无可比配置','请先选择模型和预设，记录将按配置分组。');
    } else {
        const rule='同渠道、模型和预设，按最近一次的篇幅目标、标签设置和流式方式比较。每组至少 3 次完成且测得首字，至少 1 次达标。';
        if (picks.length<2) card('智能推荐 · 等待更多样本',rule,'目前有 '+picks.length+' 组可用，需至少 2 组。');
        else {
            const [a,b]=picks;
            const tie=a.pass*b.checked===b.pass*a.checked && a.first===b.first;
            card(tie?'智能推荐 · 两组表现相同':'智能推荐 · 优先试试',...a.name.split('\n'),
                '可见段落达标 '+a.pass+'/'+a.checked+' · 首字中位 '+time(a.first)+'（'+a.firstN+' 次）',
                '另一组 · '+b.name.replace('\n',' · '),'达标 '+b.pass+'/'+b.checked+' · 首字中位 '+time(b.first)+'（'+b.firstN+' 次）',
                '优先比较达标率，再比较首字。未闭合和截断计为未达标。'+rule);
        }
    }
    const logs=channels(rows);
    card('接口兼容性记录',logs.length?'写入表示前端已设置档位。转发确认表示酒馆后端已发送该档位，上游是否采纳仍需看实际用量。':'等待新请求，旧记录不推断渠道。');
    for (const c of logs.sort((a,b)=>Number(b.key===profile?.channelId)-Number(a.key===profile?.channelId))) {
        const title=channelName(c)+' · '+c.key.slice(-5)+(profile?.channelId===c.key?' · 当前':'');
        card(title,'请求 '+c.count+' 次 · 完成 '+c.ok+' 次',
            ...[...c.routes].map(([route,g])=>(routes[route] || '未知')+(['standard','google','vertex','openrouter','openai'].includes(route)?' 写入 ':' ')+g.sent+' 次 · 完成 '+g.ok+' 次'+(g.forwarded?' · 转发确认 '+g.forwarded+' 次':'')),
            '已完成样本中，收到流式数据 '+c.stream+' 次，输出用量 '+c.usage+' 次，思考分项 '+c.thoughts+' 次。');
    }
}
