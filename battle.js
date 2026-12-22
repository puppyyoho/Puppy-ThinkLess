import { routeSummary } from './model-route.js?v=2.9.0-beta.3';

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
const puppies = Array.from({length:8}, (_,i) => new URL('./battle-dogs/dog-' + (i + 1) + '.webp', import.meta.url).href);

function timing(row) {
    const { headersAt: headers, first, displayAt: display } = row;
    if (!row.stream || !valid(first)) {
        if (valid(row.localAt)) return '酒馆约在第 ' + Number(row.localAt.toFixed(2)) + ' 秒出字。';
        return valid(row.duration) ? '这轮共用时 ' + seconds(row.duration) + '。' : '';
    }
    let line = '等了 ' + seconds(first) + ' 看到正文首字。';
    if (valid(headers) && first >= headers) {
        const gap = first - headers;
        line = '等了 ' + seconds(headers) + ' 收到响应头，' +
            (gap < 0.01 ? '几乎同时收到正文首字。' : '再过 ' + seconds(gap) + ' 就收到正文首字。');
        if (headers >= 30 && headers >= first * 0.75) {
            line = choose(row, ['疑似碰上 PVP！', '这局有点像 PVP。', '小狗怀疑遇上了 PVP。']) + line;
        }
    }
    if (valid(display) && display - first >= 1) line += '酒馆又过了约 ' + seconds(display - first) + ' 才显示。';
    return line;
}

function preset(row) {
    if (!row.protect) return '';
    if (row.ambiguous || row.malformed) return '预设标签有歧义，暂不判断字数。';
    if (!count(row.chars)) return '没认出预设标签，字数暂时未知。';
    if (!row.closed) return '预设标签还没闭合。';
    if (!row.chars) return '预设段落是空的。';
    const goal = count(row.words) && row.words > 0;
    if (goal && row.chars < row.words) return '预设已闭合，离目标还差 ' + (row.words - row.chars) + ' 字。';
    return '预设 ' + row.chars + ' 字，' + (goal ? '字数达标，' : '') + '标签已闭合。';
}

export function battleReport(row) {
    if (!row) return null;
    const when = timing(row);
    const route = routeSummary(row);
    if (route?.warning) {
        const status = row.status === '已完成' ? '' : '本轮未正常完成。';
        const usage = count(row.thoughts) ? '接口回报原生思考 ' + row.thoughts + ' tokens。' : '';
        return { title:route.title, text:route.detail + '。' + status + '仅凭回报无法确认换模，本轮暂不评分。' + when + usage + preset(row) };
    }
    if (row.status !== '已完成') {
        const why = row.status === '达到输出上限' ? '碰到输出上限啦，回复可能被截断了。'
            : row.status === '已停止' ? '这轮提前停下了。'
            : row.status === '内容被过滤' ? '这轮内容被过滤了。'
            : row.status?.startsWith?.('HTTP ') || row.status === '接口报错' ? '接口返回了错误。'
            : '这轮的完整数据没收齐。';
        return { title:'暂不评分', text:why + '小狗先记下耗时。' + when };
    }
    const {thoughts, target} = row;
    const known = count(thoughts);
    const goal = count(target);
    const met = known && goal && thoughts <= target;
    const both = met && row.protect && row.closed && !row.ambiguous && !row.malformed &&
        count(row.chars) && count(row.words) && row.words > 0 && row.chars >= row.words;
    const longWait = row.stream && valid(row.first) && valid(row.headersAt) &&
        row.headersAt >= 30 && row.headersAt <= row.first && row.headersAt >= row.first * 0.75;
    const fast = row.stream && valid(row.first) && row.first <= 5;
    const title = both ? '双重达标' : thoughts === 0 ? '零思考回报' : met ? '目标达成'
        : known && goal ? '小狗尽力局' : longWait ? 'PVP 幸存者' : fast ? '极速出字'
        : !known ? '用量未知' : '本轮小结';
    let usage;
    if (!known) {
        usage = valid(row.fragmentEstimate) ? '只收到了推理片段，原生用量还不能确定。'
            : choose(row, ['接口没单报原生用量，小狗不猜啦。','这轮没拿到原生思考用量。','原生用了多少？接口这次没说。']);
    } else {
        const intro = both ? choose(row,['双喜临门！','小狗来报喜啦！','两项目标都拿下啦！'])
            : met ? choose(row,['漂亮！','这局达标啦！','小狗摇尾巴啦！']) : '';
        const result = !goal ? '。' : met ? (both ? '。' : '，达成软目标。')
            : '，比软目标多了 ' + (thoughts - target) + '。';
        usage = intro + '接口回报原生思考 ' + thoughts + ' tokens' + result;
    }
    return { title, text:when + usage + preset(row) };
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
