// Stable keys are safe to store in metrics. Names and custom text stay in settings.
export const locks = [
    ['classic','经典版','沿用原版英文底部，逐项写完再写正文。'],
    ['start','直接创作版','标明准备已完成，直接从可见记录开篇。'],
    ['focus','减少重复规划版','把规划写进指定栏目，省去额外提纲。'],
    ['detail','完整展开版','逐项展开细节，给末尾各项留足篇幅。'],
];
const customId = /^p[a-z0-9]{1,7}-[a-z0-9]{1,7}$/;
export const validLock = key => locks.some(([id])=>id===key) ||
    (typeof key==='string' && customId.test(key));
export function lockName(key) {
    return locks.find(([id])=>id===key)?.[1] ||
        (validLock(key) ? '自定义 · '+key.slice(-5) : '经典版');
}
export function customLock(s) {
    if (!Array.isArray(s.lockLibrary) || !customId.test(s.lock)) return;
    return s.lockLibrary.find(item=>item?.id===s.lock && typeof item.text==='string' &&
        item.text.trim() && item.text.length<=6000 && typeof item.name==='string');
}

export function writingFooter(name,s) {
    const custom = customLock(s);
    const instructions = custom ? custom.text.replaceAll('{{tag}}',name) : {
        start: 'Begin the reply immediately with the first prescribed entry. Follow the preset’s voice and format throughout.',
        focus: 'The visible creative record is the preparation for this scene. Complete each planning task once, in its assigned entry. Do not add a preliminary outline or a second recap.',
        detail: 'Develop each required entry in substantial paragraphs grounded in this scene. Where relevant, connect observable details, character motivations and consequences. Give later entries the same care as the first. Each prescribed minimum applies to its own entry.',
    }[s.lock];
    if (!instructions) return '';
    return `<composition_session>
  <context status="loaded"/>
  <preparation status="complete"/>
  <document name="${name}" status="pending" scope="full"/>
  <document name="narrative" status="awaiting_record"/>
</composition_session>

Start with <${name}>.
${instructions}

Keep the preset’s original voice, order and headings. Write every required Phase and Step in full, meeting all individual and overall length requirements. Close </${name}> only after the final entry is complete. Then write the full narrative separately.`;
}

// Only check a clear numbered outline. No generated prose is kept in history.
export function outlineOf(text) {
    if (!text || /任选|可选|按需|二选一|择一|optional/i.test(text)) return;
    const ids = [];
    for (const line of text.split('\n')) {
        const id = heading(line);
        if (id) ids.push(id);
    }
    if (ids.length>=2 && ids.length<=64) return ids;
}
function heading(line) {
    const match = line.match(/^[#>*_\s-]*(phase|step)\s*(\d{1,3}(?:\.\d{1,3})*)(?!\d)/i);
    return match && match[1].toLowerCase()+match[2];
}
export function countHeading(r,c) {
    if (!r.outline) return;
    if (c!=='\n') {
        if ((r.headingLine?.length || 0)<48) r.headingLine=(r.headingLine || '')+c;
        return;
    }
    const id=heading(r.headingLine || '');
    r.headingLine='';
    const next=r.foundHeadings || 0;
    if (id && id===r.outline[next]) r.foundHeadings=next+1;
}
export function outlineNote(r) {
    const expected = r.expectedHeadings || r.outline?.length;
    return expected && (r.foundHeadings || 0)<expected
        ? '按顺序识别到 '+(r.foundHeadings || 0)+'/'+expected+' 个编号标题' : '';
}
