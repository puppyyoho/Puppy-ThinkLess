import { routeSnapshot, routeSummary } from './model-route.js?v=2.9.0';

// A record already has a random ID. Reuse it to vary the copy without
// storing a second history, chat content, or a generated summary.
function choose(row, choices) {
    let seed = 0;
    for (const c of String(row.id ?? row.at ?? '')) seed = (Math.imul(seed, 31) + c.charCodeAt(0)) >>> 0;
    return choices[seed % choices.length];
}

const valid = n => Number.isFinite(n) && n >= 0;
const count = n => valid(n) && Number.isInteger(n);
const seconds = n => n < 0.01 ? '不到 0.01 秒' : Number(n.toFixed(2)) + ' 秒';
const puppies = Array.from({length:8}, (_,i) => new URL('./battle-dogs/dog-' + (i + 1) + '.webp?v=full', import.meta.url).href);

// Headers are only a timing clue. Never classify from total duration alone.
function timing(row) {
    const {headersAt:headers, first} = row;
    if (!row.stream || !valid(first)) {
        if (valid(row.localAt)) return {text:'酒馆大约等了 ' + seconds(row.localAt) + '才出字。'};
        if (!valid(row.duration)) return {text:''};
        const elapsed = seconds(row.duration);
        return {text:choose(row, [
            '这轮陪你等了 ' + elapsed + '。', '掐表一算，这轮用了 ' + elapsed + '。',
            '这一趟用了 ' + elapsed + '。', '这轮从头到尾用了 ' + elapsed + '。',
            '这一轮计时 ' + elapsed + '。',
        ])};
    }
    const delay = seconds(first);
    if (!valid(headers) || headers > first) return {text:'等了 ' + delay + '才收到正文。'};
    const gap = first - headers;
    if (headers >= 30 && headers >= first * 0.75) {
        const wait = seconds(headers);
        const start = choose(row, [
            '陪你守了 ' + wait + '，疑似碰上了 PVP',
            '这局疑似打了 ' + wait + ' PVP',
            '前面等了 ' + wait + '，像是在打 PVP',
            '掐表一算，这局疑似打了 ' + wait + ' PVP',
            '这轮疑似碰上 PVP，等了 ' + wait + '才有回应',
        ]);
        const after = gap < 0.01 ? '，正文紧跟着就来了！'
            : gap <= 2 ? '，随后只用 ' + seconds(gap) + '就出字啦！'
            : '，之后又等了 ' + seconds(gap) + '才出字。';
        return {longWait:true, text:start + after};
    }
    if (first <= 5) return {fast:true, text:choose(row, [
        '没看出明显的 PVP，' + delay + '就出字啦！',
        '这局不像是 PVP，才过 ' + delay + '正文就来了！',
        '只等了 ' + delay + '就出字了，没看出明显的 PVP。',
        '这次没怎么等，' + delay + '就出字了，看来没碰上 PVP！',
        '这轮不像是 PVP，正文跑得真快，' + delay + '就到了！',
    ])};
    return {text:choose(row, [
        '没看出明显的 PVP，等了 ' + delay + '才出字。',
        '这轮不像是 PVP，等了 ' + delay + '才收到正文。',
        '陪你等了 ' + delay + '才出字，没看出明显的 PVP。',
        '正文在第 ' + delay + '到了，这局不像是 PVP。',
        '这轮没明显的 PVP，' + delay + '后出字。',
    ])};
}

function preset(row) {
    if (!row.protect) return {};
    if (row.ambiguous || row.malformed) return {text:'预设标签有点乱，字数没法数准。'};
    if (!count(row.chars)) return {text:'这次没找到预设思维链的标签。'};
    if (!row.closed) return {text:'预设思维链少了结束标签。'};
    if (!row.chars) return {text:'预设思维链里一个字也没有。'};
    if (!count(row.words) || !row.words) return {text:'预设思维链写了 ' + row.chars + ' 字。'};
    if (row.chars < row.words) {
        const wrote = row.chars + ' 字';
        const short = (row.words - row.chars) + ' 字';
        return {short:true, text:choose(row, [
            '预设思维链只写了 ' + wrote + '，还差 ' + short + '。',
            '数了一遍，预设思维链写了 ' + wrote + '，还差 ' + short + '才达标。',
            '预设思维链写了 ' + wrote + '，再写 ' + short + '就够啦。',
            '预设思维链收笔早了点，写了 ' + wrote + '，还差 ' + short + '。',
            '预设思维链还差 ' + short + '，这回写了 ' + wrote + '。',
        ])};
    }
    return {met:true, text:'预设思维链写够啦！'};
}

function usage(row, met) {
    const {thoughts,target} = row;
    if (!count(thoughts)) return choose(row, [
        '接口没报思考用量，小狗看不出原生压住没。',
        '小狗没拿到思考用量，还不知道原生有没有压住。',
        '小狗没收到原生思考的用量，这局先不算输赢。',
        '原生想了多少，接口这次没告诉小狗。',
        '这次接口没给思考用量，小狗没法判断压制效果。',
    ]);
    if (thoughts === 0) return choose(row, [
        '小狗来报喜，原生思考是 0 tokens！', '原生思考为零，小狗摇尾巴啦！', '这局原生思考 0 tokens！',
        '小狗看过了，原生思考为零！', '原生思考为零，小狗今天状态不错！',
    ]);
    const used = thoughts + ' tokens';
    if (!count(target)) return '小狗记下了，原生思考用了 ' + used + '。';
    if (met) return choose(row, [
        '原生思考用了 ' + used + '，稳稳压住啦！',
        '原生用了 ' + used + '，没超出目标！',
        '小狗守住目标啦，原生思考用了 ' + used + '。',
        '原生思考 ' + used + '，这局达标啦！',
        '这次原生用了 ' + used + '，压在目标以内了！',
    ]);
    const over = (thoughts - target) + ' tokens';
    return choose(row, [
        '原生没压住，用了 ' + used + '，超出目标 ' + over + '。',
        '这局没压住，原生用了 ' + used + '，比目标多 ' + over + '。',
        '原生想了 ' + used + '，超出目标 ' + over + '。',
        '小狗没拦住，原生用了 ' + used + '，比目标多 ' + over + '。',
        '原生思考用了 ' + used + '，超出目标 ' + over + '。这次没守住。',
    ]);
}

function warning(row) {
    const {requested,first,change,last} = routeSnapshot(row.modelRoute);
    const label = change ? '接口回报的模型从 ' + first + ' 变成了 ' + change +
        (last !== change ? '，后来又变成了 ' + last : '')
        : '请求的是 ' + requested + '，接口回报的却是 ' + last;
    return choose(row, [
        '等等，小狗发现', '小狗核对了一下，', '小狗来报个情况，', '小狗看了一眼，', '这轮小狗发现',
    ]) + label + '。' + (row.status === '已完成' ? '' : '回复没正常结束，') + '这局先不评分。';
}

export function battleReport(row) {
    if (!row) return null;
    const when = timing(row);
    const route = routeSummary(row);
    if (route?.warning) return {title:route.title, text:warning(row) + when.text};
    if (row.status !== '已完成') {
        const why = row.status === '达到输出上限' ? '写到输出上限啦，正文可能还没写完。'
            : row.status === '已停止' ? '这轮提前停了。'
            : row.status === '内容被过滤' ? '这轮内容被过滤了。'
            : row.status?.startsWith?.('HTTP ') || row.status === '接口报错' ? '接口报错了。'
            : '这轮数据没收齐。';
        return {title:'暂不评分',text:why + when.text};
    }
    const {thoughts,target} = row;
    const known = count(thoughts);
    const met = known && count(target) && thoughts <= target;
    const story = preset(row);
    if (met && story.met) {
        const result = thoughts === 0 ? '原生思考卡掉了（0 tokens）' : '原生思考用了 ' + thoughts + ' tokens，没超出目标';
        return {title:'双重达标', text:when.text + result + choose(row, [
            '，预设思维链也写够了！小狗申请加鸡腿！',
            '，预设思维链也达标啦！这局值得摇尾巴。',
            '，预设思维链也写够啦！小狗来报喜了。',
            '，预设思维链也够字数。两项目标都拿下啦！',
            '，预设思维链也写足了。小狗这局能得两朵小红花吗？',
        ])};
    }
    const over = known && count(target) && !met;
    const title = !known ? '用量未知' : over ? '小狗尽力局'
        : story.short ? '预设发挥不足' : when.longWait ? 'PVP 幸存者' : when.fast ? '极速出字'
        : thoughts === 0 ? '原生零思考' : met ? '原生压制成功' : '本轮小结';
    const closing = over && !story.short ? '下局再战！' : '';
    const outcome = story.short && thoughts === 0 ? '原生思考为零。' : usage(row,met);
    return {title,text:when.text + outcome + (story.text || '') + closing};
}

export function renderBattle(box, row) {
    const report = battleReport(row);
    box.replaceChildren();
    box.hidden = !report;
    if (!report) return;
    const header = document.createElement('div');
    header.className = 'line';
    const title = document.createElement('b');
    title.textContent = '小狗战报';
    const badge = document.createElement('span');
    badge.textContent = report.title;
    const puppy = document.createElement('img');
    puppy.className = 'pt-battle-puppy';
    puppy.src = puppies[choose(row, puppies.map((_,i)=>i))];
    puppy.alt = '';
    puppy.setAttribute('aria-hidden','true');
    const text = document.createElement('p');
    text.textContent = report.text;
    header.append(title,badge,puppy);
    box.append(header,text);
}
