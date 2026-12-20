import { stats, dayKey } from './journal.js?v=2.8.0-beta.3';
import { milestones } from './backfill.js?v=2.8.0-beta.3';

const counts = [1,10,50,100,300,500,1000,3000,5000,10000];
const days = [1,3,7,14,30,60,100,180,365,730];
const series = [
    ['messages','往来信笺','✉','交换消息','条',counts,'初次见面 十封来信 午后邮局 百封情书 云端信箱 半篓星光 千言万语 纸短情长 信使归来 万卷长情'],
    ['sent','提笔时刻','✎','发出消息','条',counts,'轻叩门扉 递出纸条 灵感来敲门 百次呼唤 造梦学徒 笔下生花 灵感泉眼 执笔导演 故事编织者 万次开场'],
    ['replies','回声收藏','♡','收到回复','次',counts,'第一声汪 悄悄话 收到回音 百响风铃 满袋糖果 回声山谷 千次回应 远方来客 满天星语 万灯长明'],
    ['chars','长篇书架','✦','收到文字','字',[1000,5000,10000,50000,100000,300000,500000,1000000,5000000,10000000],'千字序曲 短篇收藏 万字小册 五万字手稿 第一部长篇 三部曲 半壁书架 百万字作家 私人图书馆 千万字宇宙'],
    ['days','相伴日历','☀','有消息的日期','天',days,'今日签到 三日之约 一周时光 双周漫游 满月小狗 两轮月亮 百日陪伴 半年四季 周年纪念 双年相伴'],
    ['streak','约定不散','∞','同一角色最长连续聊天','天',days,'约好明天 三日不散 七日如约 十四盏灯 月月相见 朝夕相伴 百日之约 长情守候 风雨无阻 朝朝暮暮'],
    ['hours','时光沙漏','◷','累计陪伴','小时',[1,3,6,12,24,50,100,300,500,1000],'一小时朋友 下午茶会 半日闲聊 十二时辰 满满一天 时光旅人 百时守护 一路同行 时光典藏 千时陪伴'],
    ['longest','沉浸剧场','♫','单日单角色连续陪伴','分钟',[5,10,20,30,45,60,90,120,180,240],'开场铃声 十分钟剧场 入戏渐深 半小时约会 沉浸时分 一幕长剧 电影时光 双幕连演 忘记时间 剧场常客'],
    ['night','月亮值班','☾','零至五点有陪伴的日期','天',days,'夜猫子 月下散步 一周星光 深夜电台 月球来信 繁星收藏 百夜微光 星河守望 月亮邻居 银河来客'],
    ['morning','早安小狗','☼','五至九点有陪伴的日期','天',days,'清晨问候 晨露三滴 晨光一周 向阳而生 早餐搭子 朝阳信使 百日晨光 半年花开 日出收藏家 晨曦守护者'],
    ['people','相遇图鉴','⚘','聊过的角色或群聊','个',[1,2,3,5,8,10,15,20,30,50],'缘起 两颗星星 三人茶会 五彩糖盒 八方来客 十扇小窗 故事街角 热闹小镇 星星剧团 平行宇宙'],
    ['best','灵感爆发','⚡','单日最多收到','字',[1000,3000,5000,10000,20000,30000,50000,80000,100000,200000],'灵感火花 小小烟火 故事升温 日更过万 双倍灵感 文思涌动 高产日记 烟花盛典 一日成书 史诗一日'],
];
export const themes = [
    ['莓果','#a33559','#f8ccd4'],['杏橙','#984017','#ffd9ad'],['抹茶','#446324','#dfedb3'],
    ['薄荷','#126661','#b5e7df'],['晴空','#21538e','#c1dffc'],['香芋','#684391','#dfcbff'],
];
const number = n=>n.toLocaleString('zh-CN',{maximumFractionDigits:1,roundingMode:'floor'});
export function collection(rows) {
    const sorted = new Map(), daily = new Map(), night = new Set(), morning = new Set();
    const totals = stats(rows,{days:['','9999-12-31']});
    for (const r of rows) {
        if (r.sent+r.replies) {
            if (!sorted.has(r.id)) sorted.set(r.id,[]);
            sorted.get(r.id).push(r);
        }
        daily.set(r.day,(daily.get(r.day)||0)+r.chars);
        if (r.hours.slice(0,5).some(Boolean)) night.add(r.day);
        if (r.hours.slice(5,9).some(Boolean)) morning.add(r.day);
    }
    const people = [...sorted].map(([id,items])=>({id,...milestones(items,id)}));
    const values = {...totals,people:people.length,days:new Set(rows.filter(r=>r.sent+r.replies).map(r=>r.day)).size,
        streak:Math.max(0,...people.map(p=>p.streak)),messages:totals.sent+totals.replies,
        night:night.size,morning:morning.size,hours:totals.ms/3600000,longest:totals.longest/60000,best:Math.max(0,...daily.values())};
    const badges = series.flatMap(([key,title,icon,rule,unit,levels,names],i)=>levels.map((goal,j)=>{
        const value = values[key];
        return {id:key+'-'+goal,icon,title,rule,unit,name:names.split(' ')[j],goal,value,earned:value>=goal,
            progress:Math.min(1,value/goal),tier:j+1,theme:themes[(i+j)%themes.length]};
    }));
    // These depend on calendar dates with real messages, not on foreground time.
    const dates = new Set(), months = new Set(), week = new Set(), seasons = new Set();
    const crowd = new Map(), yearDays = new Map();
    let pairs=0, winters=0, summer=0, leap=0, newYear=0, groups=0, weekends=0;
    for (const row of rows) {
        if (!row.sent && !row.replies) continue;
        if (row.sent && row.replies) pairs++;
        if (row.id.startsWith('g')) groups+=row.sent+row.replies;
        crowd.set(row.day,1+(crowd.get(row.day)||0));
        dates.add(row.day);
    }
    for (const key of dates) {
        const date = new Date(key+'T12:00:00'), m = date.getMonth(), d = date.getDay();
        week.add(d); months.add(m); seasons.add(Math.floor((m+1)%12/3));
        yearDays.set(key.slice(0,4),1+(yearDays.get(key.slice(0,4))||0));
        if (m===11 || m<2) winters++;
        if (m>=5 && m<8) summer++;
        if (key.endsWith('-02-29')) leap++;
        if (key.endsWith('-01-01') && dates.has((date.getFullYear()-1)+'-12-31')) newYear++;
        if (d===0 && dates.has(dayKey(new Date(date.getFullYear(),m,date.getDate()-1)))) weekends++;
    }
    const specials=[
        ['有来有往','同一天与同一位伙伴互发消息','♡',pairs,1,'次'],
        ['故事派对','单日聊过的角色或群聊','✿',Math.max(0,...crowd.values()),3,'个'],
        ['周末双拼','周六和紧接着的周日都有消息','☕',weekends,1,'次'],
        ['星期拼图','集齐周一至周日','♧',week.size,7,'种'],
        ['群星闪耀','群聊交换消息','☆',groups,100,'条'],
        ['夏日汽水','六月至八月有消息','☀',summer,7,'天'],
        ['围炉夜话','十二月至次年二月有消息','❄',winters,7,'天'],
        ['四季来信','春夏秋冬都有消息','✤',seasons.size,4,'季'],
        ['十二月历','集齐一月至十二月','☽',months.size,12,'个月'],
        ['跨年钟声','跨年的前后两天都有消息','♬',newYear,1,'次'],
        ['多一天的你','闰年二月二十九日有消息','✧',leap,1,'次'],
        ['岁岁相见','有消息的年份','∞',yearDays.size,3,'年'],
    ];
    specials.forEach(([name,rule,icon,value,goal,unit],i)=>badges.push({
        id:'calendar-'+i,title:'特别纪念',name,rule,icon,value,goal,unit,earned:value>=goal,
        progress:Math.min(1,value/goal),tier:'★',theme:themes[i%themes.length],
    }));
    return {badges,people,totals};
}

function medal(b) {
    const node = document.createElement('span');
    node.className = 'jr-medal';
    const [,ink,paper] = b.theme;
    node.style.setProperty('--seal',ink);
    node.style.setProperty('--satin',paper);
    node.innerHTML = `<svg viewBox="0 0 80 82" aria-hidden="true">
        <path d="M25 46 12 80l14-6 7 7 8-27 7 27 7-8 14 7-14-34" fill="var(--seal)"/>
        <path d="M23 66 30 50M57 66 50 50" stroke="var(--satin)" stroke-width="3"/>
        <circle cx="40" cy="35" r="32" fill="var(--satin)" stroke="var(--seal)" stroke-width="2"/>
        <circle cx="40" cy="35" r="27" fill="#fffaf0" stroke="var(--seal)" stroke-dasharray="2 3"/>
        <path d="m66 1 3 8 8 3-8 3-3 8-3-8-8-3 8-3ZM9 40l2 6 6 2-6 2-2 6-2-6-6-2 6-2Z" fill="#ffc954" stroke="#fff8e9"/>
        <text x="40" y="43" text-anchor="middle" fill="var(--seal)" font-size="29">${b.icon}</text>
        <text x="40" y="58" text-anchor="middle" fill="var(--seal)" font-size="10" font-weight="bold">${b.tier}</text></svg>`;
    return node;
}

export function album(box,data,prefs,save,ui) {
    const {el,button} = ui, {badges} = data;
    const unlocked = badges.filter(b=>b.earned);
    const near = badges.filter(b=>!b.earned).sort((a,b)=>b.progress-a.progress);
    const hero = el('div','jr-hero');
    const focus = el('div','jr-focus'), tabs = el('div','jr-tools jr-gallery'), grid = el('div','jr-shelf');
    hero.append(el('b','','小狗成就馆'),el('strong','',unlocked.length+' / '+badges.length),el('small','','按本机全部统计点亮 · 含历史估算'));
    box.append(hero,focus,tabs,grid);
    function inspect(b) {
        const text = el('div');
        text.append(el('b','',b.name+' · '+b.title),el('small','',b.rule+' '+number(b.goal)+' '+b.unit),
            el('small','',b.earned?'已点亮 · 累计 '+number(b.value)+' '+b.unit:'进度 · '+number(b.value)+' / '+number(b.goal)+' '+b.unit));
        if (b.earned) text.append(button(prefs.pin===b.id?'取消佩戴':'佩戴到报告',()=>{
            prefs.pin = prefs.pin===b.id ? null : b.id;
            save(); inspect(b);
        }));
        focus.replaceChildren(medal(b),text);
    }
    function show(list,tab) {
        for (const child of tabs.children) child.setAttribute('aria-pressed',String(child===tab));
        grid.replaceChildren();
        grid.scrollTop=0;
        if (!list.length) grid.append(el('small','','这里暂时没有徽章。'));
        if (list.length) inspect(list.find(b=>b.id===prefs.pin && b.earned) || list[0]);
        for (const b of list) {
            const item = button('',()=>{ inspect(b); focus.scrollIntoView({block:'center'}); });
            item.dataset.lit = b.earned;
            item.setAttribute('aria-label',b.name+' · '+b.rule+b.goal+b.unit);
            const bar = el('div','track'), fill = el('div');
            fill.style.width = b.progress*100+'%';
            bar.append(fill);
            item.append(medal(b),el('b','',b.name),bar);
            grid.append(item);
        }
    }
    for (const [name,list] of [['全部',badges],['已点亮',unlocked],['快达成',near],['特别款',badges.filter(b=>b.tier==='★')]]) {
        const tab = button(name,()=>show(list,tab));
        tabs.append(tab);
    }
    show(badges,tabs.firstChild);
}

export function commemorations(people,prefs,today=dayKey(new Date())) {
    const notes = [];
    for (const p of people) {
        const custom = prefs.dates?.[p.id];
        const age = 1+(Date.parse(today)-Date.parse(p.first))/86400000;
        if ([7,30,100,180,365,500,1000].includes(age)) notes.push([p.id,'相遇第 '+age+' 天']);
        if (custom && custom <= today && custom.slice(5)===today.slice(5)) notes.push([p.id,'今天是你们的纪念日']);
        if (p.chars>=1000000 && !prefs.million?.[p.id]) notes.push([p.id,'累计收到百万字']);
    }
    return notes;
}
