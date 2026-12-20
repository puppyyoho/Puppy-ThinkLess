import { album, collection, commemorations } from './album.js?v=2.8.0-beta.2';
import { keepsake } from './keepsake.js?v=2.8.0-beta.2';
import { identity, breakdown, period, stats, dayKey, validateBackup } from './journal.js?v=2.8.0-beta.2';

import { mountSync } from './auto-sync.js?v=2.8.0-beta.2';
import { sources, scanHistory, milestones } from './backfill.js?v=2.8.0-beta.2';

const num = n => n.toLocaleString('zh-CN');
const mmdd = day => Number(day.slice(5,7))+'月'+Number(day.slice(8))+'日';
const modes = {day:'日报',week:'周报',month:'月报',year:'年报'};
const weekdays = [...'一二三四五六日'];
function duration(ms) {
    const minutes = Math.floor(ms/60000);
    if (!minutes) return ms ? '不足 1 分钟' : '0 分钟';
    return (minutes >= 60 ? Math.floor(minutes/60)+' 小时 ' : '') + minutes%60+' 分钟';
}
function el(tag,cls,text) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (text != null) node.textContent = text;
    return node;
}
function button(label,fn,cls) {
    const b = el('button',cls,label);
    b.type = 'button';
    b.onclick = fn;
    return b;
}

function directory(ctx) {
    const people = new Map();
    for (const c of ctx.characters || []) {
        if (c?.avatar) people.set(identity(false,c.avatar),{name:c.name,avatar:c.avatar});
    }
    for (const g of ctx.groups || []) {
        if (g?.id != null) people.set(identity(true,g.id),{name:g.name,group:true});
    }
    return id => people.get(id) || {name:'未关联 · '+id.slice(-4),group:id.startsWith('g')};
}
function portrait(person,ctx) {
    const circle = el('span','jr-avatar',person.group ? '群' : [...(person.name || '?')][0]);
    if (person.avatar && ctx.getThumbnailUrl) {
        const img = el('img');
        img.alt = '';
        img.loading = 'lazy';
        img.onerror = () => img.remove();
        img.src = ctx.getThumbnailUrl('avatar',person.avatar);
        circle.append(img);
    }
    return circle;
}
function chart(mode,range,totals,go) {
    const box = el('div','jr-chart '+mode);
    const values = mode === 'day' ? totals.hours : range.days.map(d=>totals.byDay.get(d) || 0);
    const max = Math.max(1,...values);
    if (mode === 'month') {
        weekdays.forEach(label=>box.append(el('span','',label)));
        for (let n=0;n<(range.start.getDay()+6)%7;n++) box.append(el('span'));
    }
    values.forEach((ms,i)=>{
        if (mode === 'day') {
            const bar = el('i');
            bar.style.height = (ms ? 5+ms/max*95 : 3)+'%';
            bar.title = i+' 时 · '+duration(ms);
            box.append(bar);
            return;
        }
        const day = range.days[i];
        const label = mode === 'month' ? Number(day.slice(8)) : '周'+weekdays[i];
        const cell = button(label,()=>go(day));
        cell.disabled = day > dayKey(new Date());
        cell.title = mmdd(day)+' · '+duration(ms);
        cell.setAttribute('aria-label',cell.title);
        if (mode === 'month') {
            cell.dataset.intensity = Math.ceil(ms/max*4);
            if (day === dayKey(new Date())) cell.setAttribute('aria-current','date');
        } else {
            const bar = el('i');
            bar.style.height = (3+ms/max*46)+'px';
            cell.prepend(bar);
        }
        box.append(cell);
    });
    return box;
}

function backup(rows) {
    const file = new Blob([JSON.stringify({format:'puppy-journal-1',rows})],{type:'application/json'});
    const link = el('a');
    link.href = URL.createObjectURL(file);
    link.download = 'Puppy-'+dayKey(new Date())+'.json';
    link.click();
    setTimeout(()=>URL.revokeObjectURL(link.href),30000);
}

export function mountJournal(root,activity,context,namespace) {
    const find = s => root.querySelector(s);
    const page = find('[data-journal]');
    const card = find('#puppy-panel');
    const content = find('[data-journal-body]');
    const back = find('[data-journal-back]');
    const gear = find('[data-journal-gear]');
    let mode = 'day', date = new Date(), selected, manage = false, source, scroll, seq = 0;
    const ui = {el,button,duration};
    const clock = activity.clock;
    let view = '', role, prefs = {};
    const key = 'puppy.album.'+namespace;
    try { prefs = JSON.parse(localStorage.getItem(key)) || {}; } catch {}
    const save = ()=>{ try {localStorage.setItem(key,JSON.stringify(prefs));} catch { content.append(el('small','','本机存储空间不足，偏好未保存。')); } };
    const open = (page,id)=>{ view=page; role=id; render(); };
    function extras(rows,lookup,ctx) {
        const data = collection(rows);
        if (view==='album') return album(content,data,prefs,save,ui);
        const reminders = new Map();
        if (prefs.remind!==false) {
            const people = selected ? data.people.filter(p=>p.id===selected) : data.people;
            for (const [id,text] of commemorations(people,prefs)) {
                if (!reminders.has(id)) reminders.set(id,[]);
                reminders.get(id).push(text);
            }
        }
        if (view==='card' && data.people.some(p=>p.id===role)) {
            const notices = reminders.get(role);
            if (notices) content.append(el('div','jr-note','♡ '+notices.join(' · ')));
            keepsake(content,lookup(role),data.people.find(p=>p.id===role),rows,ctx,prefs,save,ui);
            if (notices?.includes('累计收到百万字')) {
                (prefs.million ??= {})[role]=true;
                save();
            }
        } else if (view) {
            if (!data.people.length) content.append(el('small','','收到或发送第一条消息后，就能制作纪念卡。'));
            const highlights = el('section','jr-highlights');
            if (reminders.size) {
                highlights.append(el('h4','','♡ 纪念提醒'));
                content.append(highlights);
            }
            const priority = p => {
                const notes = reminders.get(p.id);
                if (!notes) return 2;
                return notes.some(text=>text!=='累计收到百万字') ? 0 : 1;
            };
            for (const p of data.people.sort((a,b)=>priority(a)-priority(b) || b.days-a.days)) {
                const who = lookup(p.id);
                const notices = reminders.get(p.id);
                const row = button('',()=>open('card',p.id),'jr-role');
                const detail=el('div','jr-name',who.name);
                if (notices) detail.append(el('small','jr-occasion',notices.join(' · ')));
                detail.append(el('small','',p.days+' 天有消息 · '+num(p.chars)+' 字'));
                row.append(portrait(who,ctx),detail,el('span','','›'));
                (notices ? highlights : content).append(row);
            }
        } else {
            const tools = el('div','jr-tools jr-links');
            const earned = data.badges.filter(b=>b.earned);
            const pin = earned.find(b=>b.id===prefs.pin);
            const award = button('成就馆 · '+earned.length,()=>open('album'));
            if (pin) award.append(el('small','',pin.icon+' '+pin.name));
            const direct = selected && data.people.some(p=>p.id===selected);
            const book = button(direct?'制作纪念卡':'陪伴纪念册',()=>direct?open('card',selected):open('people'));
            if (reminders.size) {
                const count = el('span','jr-count',reminders.size);
                count.setAttribute('aria-hidden','true');
                book.setAttribute('aria-label',book.textContent+'，'+reminders.size+' 位伙伴有纪念提醒');
                book.append(count);
            }
            tools.append(award,book);
            content.append(tools);
        }
    }
    function timingSettings(box) {
        const options = el('details','jr-clock');
        const summary = el('summary');
        const temp = {...clock.value};
        const modes = {stay:'前台停留',active:'活跃计时'};
        const updateTitle = () => { summary.textContent = '陪伴计时 · '+modes[clock.value.mode]; };
        updateTitle();
        const choices = el('div','nums archive-tabs');
        choices.setAttribute('role','group');
        choices.setAttribute('aria-label','陪伴计时方式');
        const help = el('small');
        let idle;
        function select(mode) {
            temp.mode = mode;
            for (const btn of choices.children) btn.setAttribute('aria-pressed',String(btn.dataset.clockMode===mode));
            idle.hidden = mode==='stay';
            help.textContent = mode==='stay' ? '停在聊天页就计时，阅读长回复时不用滑动屏幕。'
                : '超过闲置上限后暂停，操作后继续。等待生成时也计时。';
        }
        for (const [key,title] of Object.entries(modes)) {
            const btn = button(title,()=>select(key));
            btn.dataset.clockMode = key;
            choices.append(btn);
        }
        options.append(summary,choices,help);
        for (const [k,name,lower,upper] of [['idle','前台闲置上限 · 分钟',1,60],['gap','历史消息间隔 · 分钟',1,60],['reading','历史阅读估算 · 字/分钟',0,3000]]) {
            const input = el('input'), label = el('label','line',name);
            if (k==='idle') idle = label;
            input.type='number'; input.min=lower; input.max=upper; input.value=temp[k];
            input.onchange=()=>{
                temp[k]=Math.max(lower,Math.min(upper,Math.round(input.valueAsNumber)||0));
                input.value=temp[k];
            };
            label.append(input); options.append(label);
        }
        select(temp.mode);
        const note = el('small','','仅补估启用计时前的时长。阅读速度填 0 关闭，满 500 字的回复最多估算 10 分钟。');
        note.setAttribute('role','status');
        options.append(note,button('保存计时设置',()=>{
            try {
                const resync = temp.gap!==clock.value.gap || temp.reading!==clock.value.reading;
                clock.save(temp);
                updateTitle();
                if (resync) sync.changed();
                note.textContent = '已保存，返回聊天后生效。'+(resync?'历史估算将在下次同步或导入时更新。':'');
            }
            catch {note.textContent='本机偏好保存失败。';}
        }));
        const reminder = el('label','switch','报告内纪念日提醒'), check = el('input');
        check.type='checkbox'; check.checked=prefs.remind!==false;
        check.onchange=()=>{prefs.remind=check.checked;save();};
        reminder.append(check); box.append(reminder,options);
    }
    let scanning = false;
    let scan, invite = false;
    const sync = mountSync(context,activity,namespace,(message,refresh)=>{
        const status = find('[data-sync-status]');
        if (status) status.textContent = message;
        if (refresh && !page.hidden && !manage && !view && !scanning) render();
    });
    function syncInfo() {
        const status = el('small','jr-sync-status',sync.status);
        status.dataset.syncStatus = '';
        status.setAttribute('role','status');
        return status;
    }
    function offer() {
        const box = el('div','jr-offer');
        box.append(el('b','','自动同步历史统计？'),
            el('small','','开启后，小狗会在空闲时读取所有角色和群聊的档案，包括今天。只在本机保存统计和同步索引，不保存聊天原文。'));
        const actions = el('div','jr-tools');
        for (const [name,value] of [['暂不开启',false],['开启同步',true]]) {
            actions.append(button(name,()=>{invite=false; sync.set(value); render();}));
        }
        box.append(actions);
        return box;
    }
    function stopScan() {
        scan?.abort();
        scan = null;
        sync.hold(false);
    }
    function showScan(ctx) {
        sync.hold(true);
        const entries = sources(ctx);
        const box = el('div','jr-options jr-scan');
        const subtitle = el('small','','消息补录到当前时间。只估算启用计时前的陪伴时长，重叠时段只计一次。');
        const target = el('div','jr-target');
        const search = el('input');
        search.type = 'search';
        search.placeholder = '搜索角色或群聊';
        search.setAttribute('aria-label',search.placeholder);
        const list = el('div','jr-sources');
        const all = button('全部角色与群聊',()=>choose(null));
        const launch = button('开始扫描',run,'jr-primary');
        const dismiss = button('返回设置',leave);
        const progress = el('div','jr-notice');
        progress.hidden = true;
        progress.setAttribute('role','status');
        const rule = el('small','','只统计当前保留的消息，跳过开场白和其他候选。相邻消息间隔超过 '+clock.value.gap+' 分钟不计陪伴时长。不会调用模型或保存聊天原文。');
        const controls = el('div','jr-tools');
        controls.append(launch,dismiss);
        let choice = entries.find(x=>x.id === selected);
        function choose(person) {
            choice = person;
            target.textContent = '范围 · '+(person ? person.name : '全部 '+entries.length+' 个角色与群聊');
            all.setAttribute('aria-pressed',String(!person));
            for (const b of list.children) b.setAttribute('aria-pressed',String(b.dataset.owner === person?.id));
        }
        function results() {
            list.replaceChildren();
            const filter = search.value.trim().toLowerCase();
            const matches = entries.filter(item=>item.name.toLowerCase().includes(filter));
            for (const item of matches) {
                const b = button('',()=>choose(item));
                b.dataset.owner = item.id;
                b.append(portrait(item,ctx),el('span','',(item.group?'群聊 · ':'')+item.name));
                list.append(b);
            }
            if (!matches.length) list.append(el('small','','没有匹配的角色或群聊。'));
            choose(choice);
        }
        search.oninput = results;
        results();
        launch.disabled = !entries.length;
        box.append(el('h4','','导入历史聊天统计'),subtitle,all,search,list,target,rule,progress,controls);
        content.append(box);
        async function run() {
            const turn = seq;
            const job = scan = new AbortController();
            const chosen = choice ? [choice] : entries;
            for (const n of [search,list,all,rule,launch]) n.hidden = true;
            progress.hidden = false;
            dismiss.textContent = '取消扫描';
            dismiss.onclick = () => job.abort();
            try {
                const {rows,info,saved} = await sync.exclusive(job.signal,async()=>{
                    const result = await scanHistory(ctx,chosen,job.signal,text=>progress.textContent=text,{...clock.value});
                    job.signal.throwIfAborted();
                    dismiss.disabled = true;
                    progress.textContent = '正在保存统计…';
                    await sync.invalidate(chosen);
                    job.signal.throwIfAborted();
                    const saved = result.rows.length ? await activity.backfill(result.rows,job.signal) : [];
                    return {...result,saved};
                });
                if (seq !== turn) return;
                const latest = saved.reduce((key,r)=>r.day>key ? r.day : key,'');
                const people = new Set(saved.map(r=>r.id)).size;
                const days = new Set(saved.map(r=>r.day)).size;
                const messages = saved.reduce((n,r)=>n+r.sent+r.replies,0);
                const lines = [saved.length ? '已更新 '+people+' 个角色或群聊 · '+days+' 天 · '+num(messages)+' 条消息' : '没有可补入的历史记录。'];
                if (latest) lines.push(saved.reduce((key,r)=>r.day<key ? r.day : key,latest)+' 至 '+latest);
                if (rows.length > saved.length) lines.push('跳过 '+(rows.length-saved.length)+' 条无需补录的日记录');
                if (info.duplicates) lines.push('已去重 '+num(info.duplicates)+' 条消息');
                if (info.invalid) lines.push('日期不明 '+info.invalid+' 条');
                if (info.empty) lines.push('未找到档案 '+info.empty+' 个');
                if (info.failed) lines.push('读取失败 '+info.failed+' 个角色或群聊，原统计已保留');
                progress.textContent = lines.join('\n');
                if (latest) {
                    launch.hidden = false;
                    launch.textContent = '查看月报';
                    launch.onclick = ()=>{
                        selected = choice?.id || null;
                        date = new Date(latest+'T12:00:00');
                        mode = 'month';
                        sync.hold(false);
                        scanning = manage = false;
                        render();
                    };
                }
            } catch {
                progress.textContent = job.signal.aborted ? '已取消，没有写入统计。' : '导入失败，原有统计已保留。';
            } finally {
                if (scan === job) scan = null;
                dismiss.disabled = false;
                dismiss.textContent = '返回设置';
                dismiss.onclick = leave;
            }
        }
    }

    function showOptions(lookup) {
        const box = el('div','jr-options');
        const label = el('label','switch','记录聊天统计');
        const toggle = el('input');
        toggle.type = 'checkbox';
        toggle.checked = activity.enabled;
        toggle.onchange = () => { activity.enable(toggle.checked); sync.changed(); render(); };
        label.append(toggle);
        box.append(label,el('small','','按本机日期统计。切换角色后分别计时，切到后台、锁屏或查看报告时暂停。'));
        box.append(el('small','','统计仅保存在本机。备份含角色标识、活跃时间段和统计数字，不含正文、头像和角色名。'));
        const auto = el('label','switch','自动同步历史统计');
        const autoToggle = el('input');
        autoToggle.type = 'checkbox';
        autoToggle.setAttribute('role','switch');
        autoToggle.checked = sync.enabled;
        autoToggle.onchange = ()=>{ invite=false; sync.set(autoToggle.checked); render(); };
        auto.append(autoToggle);
        box.append(auto,el('small','','启动时检查全部档案，切换聊天时优先同步当前角色。生成时暂停，关闭后清除本机同步索引，保留报告。'),syncInfo());
        timingSettings(box);
        box.append(button('导入历史聊天统计  ›',()=>{ scanning=true;render(); },'jr-import'));
        const note = el('small');
        note.setAttribute('role','status');
        const ask = (question,change) => {
            note.replaceChildren(question+(sync.enabled ? ' 将同时关闭自动同步，避免重新导入。' : ''));
            const confirm = button('确认',async()=>{
                confirm.disabled = true;
                try {
                    if (sync.enabled) sync.set(false);
                    await sync.exclusive(undefined,()=>activity.manage(change));
                    selected = null;
                    render();
                } catch { note.textContent = '未能保存更改，请检查浏览器存储。'; }
            });
            note.append(el('br'),confirm,button('取消',()=>note.replaceChildren()));
        };
        const file = el('input');
        file.hidden = true;
        file.type = 'file';
        file.accept = '.json,application/json';
        file.onchange = async()=>{
            const data = file.files?.[0];
            file.value = '';
            if (!data) return;
            try {
                if (data.size > 24*1024*1024) throw Error();
                const rows = validateBackup(JSON.parse(await data.text()));
                ask('用备份中的 '+num(rows.length)+' 条统计覆盖本机全部报告？',store=>store.replace(rows));
            } catch { note.textContent = '备份格式无效或文件过大。'; }
        };
        const tools = el('div','jr-tools');
        tools.append(button('导出备份',async()=>{
            try {
                const rows = await activity.read();
                if (rows.length) backup(rows);
                else note.textContent = '还没有可导出的统计。';
            } catch { note.textContent = '无法读取本地统计。'; }
        }),button('导入备份',()=>file.click()));
        if (selected) {
            const id = selected;
            tools.append(button('清除此角色',()=>ask('清除「'+lookup(id).name+'」所有日期的统计？',store=>store.change(id))));
        }
        tools.append(button('清空统计',()=>ask('清空所有日期和角色的统计？生成记录仍会保留。',store=>store.change())));
        box.append(file,tools,note);
        content.append(box);
    }

    async function render() {
        const turn = ++seq;
        card.scrollTop = 0;
        gear.hidden = scanning || !!view;
        page.querySelector('h3').textContent = view==='people' ? '陪伴纪念册' : view==='card' ? '陪伴纪念卡' : '统计报告';
        gear.textContent = manage ? '完成' : '设置';
        back.textContent = selected && !view && !manage ? '‹ 排行' : '‹ 返回';
        const ctx = context(), lookup = directory(ctx);
        content.replaceChildren();
        if (scanning) return showScan(ctx);
        if (manage) return showOptions(lookup);
        if (view) {
            try {
                const rows = await activity.read();
                if (turn===seq) extras(rows,lookup,ctx);
            } catch {content.append(el('small','','纪念册暂不可用。'));}
            return;
        }
        const tabs = el('div','nums archive-tabs');
        for (const [value,text] of Object.entries(modes)) {
            const btn = button(text,()=>{mode = value; render();});
            btn.setAttribute('aria-pressed',String(mode === value));
            tabs.append(btn);
        }
        const range = period(mode,date);
        const prior = period(mode,date,-1);
        const nav = el('div','jr-nav');
        const change = shift => {
            const next = period(mode,date,shift).start;
            date = dayKey(next) === dayKey(period(mode,new Date()).start) ? new Date() : next;
            render();
        };
        const next = button('›',()=>change(1));
        next.disabled = range.end > new Date();
        next.setAttribute('aria-label','下一期');
        const prev = button('‹',()=>change(-1));
        prev.setAttribute('aria-label','上一期');
        const caption = mode === 'year' ? '' : mode === 'week' ? mmdd(range.days[0])+' – '+mmdd(range.days.at(-1))
            : mode === 'month' ? date.getMonth()+1+'月' : mmdd(range.days[0]);
        const current = button(range.start.getFullYear()+'年 '+caption,()=>{date = new Date();render();});
        current.title = '回到本期';
        nav.append(prev,current,next);
        if (invite) content.append(offer());
        content.append(tabs,nav);
        if (sync.enabled) content.append(syncInfo());
        if (!activity.enabled) content.append(el('small','jr-notice','统计已暂停，可在右上角设置中开启。'));
        let rows;
        try { rows = await activity.read(); }
        catch { if (turn === seq) content.append(el('small','','本地数据库不可用，请检查浏览器存储权限。')); return; }
        if (turn !== seq) return;
        if (activity.failed) content.append(el('small','jr-notice','部分统计未能保存，请检查本地空间。'));
        const t = stats(rows,range,selected);
        const before = stats(rows,prior,selected);
        const hero = el('div','jr-hero');
        const person = selected && lookup(selected);
        if (person) hero.append(portrait(person,ctx),el('b','jr-name',person.name));
        else hero.append(el('span','','陪伴时长 · 约'));
        hero.append(el('strong','',duration(t.ms)));
        const delta = t.ms-before.ms;
        const compare = !before.ms ? '上期暂无时长' : !delta ? '与上期相同' : '比上期'+(delta>0?'多':'少')+duration(Math.abs(delta));
        hero.append(el('small','',(mode === 'day' ? '' : '活跃 '+t.byDay.size+' 天 · ')+compare));
        content.append(hero);
        if (t.historical) {
            const times = [0,0,0];
            for (const r of rows) if ((!selected || r.id===selected) && r.day>=range.days[0] && r.day<=range.days.at(-1))
                breakdown(r).forEach((n,i)=>times[i]+=n);
            hero.append(el('small','jr-history','实时 '+duration(times[0])+' · 历史补计 '+duration(times[1])+(times[2]?' · 旧版合计 '+duration(times[2]):'')));
        }
        extras(rows,lookup,ctx);
        const grid = el('div','daily-grid');
        const metrics = [['发送消息',num(t.sent)+' 条'],['收到回复',num(t.replies)+' 次'],['收到文字',num(t.chars)+' 字'],
            ['输出 tokens',t.measured ? num(t.tokens) : '—'],['累计等首字',t.samples ? (t.wait<60000 ? (t.wait/1000).toFixed(1)+' 秒' : duration(t.wait)) : '—'],
            ['平均首字',t.samples ? (t.wait/1000/t.samples).toFixed(1)+' 秒' : '—']];
        for (const [name,value] of metrics) {
            const item = el('div','',name);
            item.append(el('b','',value));
            grid.append(item);
        }
        content.append(grid);
        if (t.historical) {
            const gen = t.genCount ? (t.genMs < 60000 ? (t.genMs/1000).toFixed(1)+' 秒' : duration(t.genMs)) : '—';
            content.append(el('small','jr-past','历史生成耗时 '+gen+' · 思考 tokens '+(t.thoughtSamples ? num(t.thoughtTokens) : '—')));
        }
        if (!t.ranking.length) content.append(el('small','jr-notice','这段时间还没有记录，可在设置里导入历史聊天。'));
        const peak = t.hours.indexOf(Math.max(...t.hours));
        const figure = el('div','jr-figure');
        figure.append(el('h4','',mode === 'year' ? '年度足迹' : mode === 'month' ? '陪伴日历' : '活跃分布'));
        if (mode==='year') {
            const months = Array(12).fill(0);
            for (const [key,ms] of t.byDay) months[Number(key.slice(5,7))-1]+=ms;
            const cells=el('div','jr-chart month jr-year');
            months.forEach((ms,i)=>{
                const first=new Date(range.start.getFullYear(),i,1);
                const cell=button((i+1)+' 月',()=>{date=first;mode='month';render();});
                cell.title=duration(ms); cell.disabled=first>new Date();
                cell.dataset.intensity=Math.ceil(4*ms/Math.max(1,...months)); cells.append(cell);
            });
            figure.append(cells,el('small','','点月份查看月报 · 颜色越深，陪伴越久'));
            const best=[...t.byDay].sort((a,b)=>b[1]-a[1])[0];
            const fav=[['Neon',t.neon||0],['Carbon',t.carbon||0],['其他',t.other||0]].sort((a,b)=>b[1]-a[1])[0];
            const night=t.hours.slice(0,5).findLastIndex(Boolean);
            const lines=[];
            if (t.ms) lines.push('陪伴最久 · '+lookup(t.ranking[0].id).name,
                '最投入的一天 · '+mmdd(best[0])+' · '+duration(best[1]),'单日单角色最长连续 · '+duration(t.longest));
            if (night>=0) lines.push('凌晨最晚活跃 · '+night+' 点时段');
            if (t.chars) lines.push('收到约 '+(t.chars/100000).toFixed(2)+' 本小说的文字（每本 10 万字）');
            if (fav[1]) lines.push('最常用模型系列 · '+fav[0]+' · '+fav[1]+' 次实测');
            for (const line of lines) figure.append(el('small','jr-name',line));
        } else figure.append(chart(mode,range,t,key=>{mode='day';date=new Date(key+'T12:00:00');render();}));
        if (mode === 'day') {
            const axis = el('div','line');
            for (const x of ['0时','6时','12时','18时','24时']) axis.append(el('small','',x));
            figure.append(axis);
        } else if (mode!=='year') figure.append(el('small','','点日期看当天 · '+(mode==='month'?'颜色越鲜明':'柱子越高')+'，陪伴越久'));
        content.append(figure);
        if (selected) {
            const lifetime = milestones(rows,selected);
            if (lifetime) {
                const record = el('div','jr-note jr-milestone');
                const first = button('最早记录 · '+lifetime.first+'  ›',()=>{
                    date = new Date(lifetime.first+'T12:00:00'); mode='day'; render();
                });
                record.append(first,el('small','','共 '+num(lifetime.days)+' 天有消息 · 最长连续 '+num(lifetime.streak)+' 天'),
                    el('small','','累计 '+num(lifetime.messages)+' 条消息 · 收到 '+num(lifetime.chars)+' 字'));
                content.append(record);
            }
            content.append(el('small','jr-note','单日最长连续陪伴 '+duration(t.longest)+(t.ms ? ' · 最活跃 '+peak+' 时' : '')));
        } else if (t.ranking.length) {
            content.append(el('h4','','陪伴排行'));
            for (const entry of t.ranking) {
                const who = lookup(entry.id);
                const row = button('',()=>{selected = entry.id;render();},'jr-role');
                const detail = el('div');
                const line = el('div','line');
                line.append(el('b','',who.name),el('span','',duration(entry.ms)));
                const track = el('div','track');
                const bar = el('div');
                bar.style.width = (t.ms ? entry.ms/t.ms*100 : 0)+'%';
                track.append(bar);
                detail.append(line,track,el('small','',(who.group ? '群聊 · ' : '')+num(entry.replies)+' 次回复 · '+num(entry.chars)+' 字'));
                row.append(portrait(who,ctx),detail,el('span','','›'));
                content.append(row);
            }
        }
        if (t.ms) {
            const top = t.ranking[0];
            const name = lookup(top.id).name;
            const quote = selected ? (peak<5 ? '夜已经深啦，聊完记得早点睡呀。' : '汪！'+peak+' 点左右，你们最爱见面。')
                : t.ranking.length>1 ? '这段时间，有 '+Math.round(top.ms/t.ms*100)+'% 的陪伴留给了「'+name+'」。'
                : t.byDay.size>=3 ? '这段时间，你和「'+name+'」有 '+t.byDay.size+' 天见了面。' : '这段陪伴，小狗都替你记好啦。';
            content.append(el('div','jr-note','🐾 '+quote));
        }
        const note = t.historical ? '历史只计保留的消息，启用计时前的时长按消息间隔、生成时间和阅读设置估算。' : '陪伴时长按聊天页前台时间统计。回复含重生成和续写。';
        const tracked = t.requests ? '实时跟踪 '+t.requests+' 次，完成 '+t.complete+' 次，首字实测 '+t.samples+' 次。' : '';
        content.append(el('small','jr-foot',note+tracked+'有输出用量的记录共 '+t.measured+' 条。'));
    }
    function leave() {
        if (view) {open(view==='card' && !selected ? 'people' : '');return;}
        if (scanning) { stopScan(); scanning=false; render(); return; }
        if (manage) { manage=false; render(); return; }
        if (selected) { selected=null; render(); return; }
        close();
    }
    function close() {
        stopScan();
        scanning = false;
        seq++;
        page.hidden = true;
        activity.browsing(false);
        content.replaceChildren();
        if (source) source.hidden = false;
        card.scrollTop = scroll || 0;
    }
    gear.onclick = () => { invite=false; manage = !manage; render(); };
    back.onclick = leave;
    for (const opener of root.querySelectorAll('[data-journal-open]')) opener.onclick = () => {
        view = '';
        source = opener.closest('main,[data-archive]');
        scroll = card.scrollTop;
        source.hidden = true;
        activity.browsing(true);
        page.hidden = false;
        invite = sync.prompt();
        selected = null;
        manage = false;
        mode = 'day';
        date = new Date();
        render();
    };
    return {close,leave};
}
