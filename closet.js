const outfits = [
    ['原装',''],
    ['蝴蝶结','<path fill="#fb86a3" d="M22 14Q-2-6 4 25Q7 31 22 18Q42 33 41 22Q47-6 22 14Z"/><circle cx="22" cy="16" r="6" fill="#ffdf99"/>'],
    ['圣诞帽','<path fill="#eb5757" d="M6 24Q22-14 45 13Q30 8 35 25Z"/><rect x="2" y="21" width="37" height="9" rx="5" fill="white"/><circle cx="45" cy="13" r="5" fill="white"/>'],
    ['星星睡帽','<path fill="#a894fa" d="M6 24Q15-12 44 16Q31 10 34 25Z"/><path fill="#fff3ac" d="m18 9 3 5 5 1-4 3 1 5-5-3-5 3 2-5-4-3 5-1Z"/><circle cx="43" cy="16" r="5" fill="#fff3ac"/>'],
    ['小王冠','<path fill="#ffd968" d="M7 25 3 5l12 10 7-13 8 13L42 5l-5 20Z"/><circle cx="22" cy="17" r="4" fill="#f69298"/>'],
    ['小花','<path fill="#fff8ed" d="M22 8C5-3 4 12 12 15 0 27 16 30 20 23 28 36 39 25 31 19 48 13 34 2 28 9 29-2 18-1 22 8Z"/><circle cx="22" cy="16" r="6" fill="#ffb72e"/>'],
];
export function closet(host,root,prefs,save) {
    const mascot=root.querySelector('.mascot'), bubble=root.querySelector('.pt-pat');
    const pats=['汪！今天也见到你啦','耳朵借你捏一下','尾巴摇成小风扇啦','好舒服，再摸一下嘛','藏了一颗星星给你','今天也给你留了位置','我在这儿，慢慢写','盖个小爪印，啪嗒！','小狗充电完成！','今天的故事，我也想听'];
    let pat=Math.floor(Math.random()*pats.length), timer;
    mascot.onclick=()=>{
        bubble.textContent=pats[pat++%pats.length];
        bubble.hidden=false;
        clearTimeout(timer);
        timer=setTimeout(()=>bubble.hidden=true,2000);
    };
    const panel=root.querySelector('[data-appearance]');
    const colors=document.createElement('div');
    colors.className='pt-colors';
    const fields=[['main','强调色'],['paper','背景色'],['ink','文字色']];
    const controls=[];
    const theme=()=>host.dataset.palette+(host.hasAttribute('data-night')?'-dark':'-light');
    function apply() {
        for (const key of ['main','accent','paper','ink','on-main','surface','field','muted','secondary','head','end','button','raised']) host.style.removeProperty('--'+key);
        const custom=prefs.colors?.[theme()] || {};
        for (const [name] of fields) if (/^#[0-9a-f]{6}$/i.test(custom[name])) host.style.setProperty('--'+name,custom[name]);
        if (/^#[0-9a-f]{6}$/i.test(custom.main)) {
            host.style.setProperty('--accent','var(--main)');
            const rgb=custom.main.match(/[0-9a-f]{2}/gi)?.map(s=>parseInt(s,16)) || [];
            host.style.setProperty('--on-main',rgb[0]*.299+rgb[1]*.587+rgb[2]*.114>145?'#191921':'#fff');
        }
        if (custom.paper) for (const [key,pct] of Object.entries({surface:6,field:10,muted:75,secondary:85,head:16,end:4,button:15,raised:2})) {
            host.style.setProperty('--'+key,'color-mix(in srgb,var(--'+(pct>50?'ink':'main')+') '+pct+'%,var(--paper))');
        }
        if (!host.isConnected) return;
        const c=document.createElement('canvas').getContext('2d');
        for (const [i,[name]] of fields.entries()) {
            const sample=document.createElement('span');
            sample.style.color='var(--'+name+')'; panel.append(sample);
            c.fillStyle=getComputedStyle(sample).color;
            c.fillRect(0,0,1,1);
            controls[i].value='#'+Array.from(c.getImageData(0,0,1,1).data.slice(0,3),v=>v.toString(16).padStart(2,'0')).join('');
            sample.remove();
        }
    }
    for (const [key,title] of fields) {
        const input=document.createElement('input'), label=document.createElement('label');
        input.type='color'; controls.push(input);
        input.onchange=()=>{
            prefs.colors ??= {};
            (prefs.colors[theme()] ??= {})[key]=input.value;
            save();apply();
        };
        label.append(input,title); colors.append(label);
    }
    const reset=document.createElement('button');
    reset.textContent='还原';
    reset.onclick=()=>{if (prefs.colors) delete prefs.colors[theme()];save();apply();};
    colors.append(reset);
    panel.querySelector('.swatches').after(colors);
    const area=document.createElement('div');
    area.innerHTML='<h3>小狗衣橱</h3><div class="pt-wardrobe"></div><label class="switch">小狗动态表情<input type="checkbox"></label><h3>实时胶囊 · 显示内容</h3><div class="pt-meters"></div><small>状态始终显示，其他位置可选三项。速度按已输出的字数估算。</small>';
    panel.append(area);
    const wardrobe=area.querySelector('.pt-wardrobe');
    const toggle=area.querySelector('input');
    toggle.checked=prefs.motion!==false;
    toggle.onchange=()=>{prefs.motion=toggle.checked;host.toggleAttribute('data-motion',toggle.checked);save();};
    host.toggleAttribute('data-motion',toggle.checked);
    function change(i) {
        for (const [j,b] of [...wardrobe.children].entries()) b.setAttribute('aria-pressed',String(i===j));
        for (const art of root.querySelectorAll('.puppy-art')) {
            art.querySelector('.pt-hat')?.remove();
            if (i) art.insertAdjacentHTML('beforeend','<svg class="pt-hat" viewBox="0 -4 52 41" stroke="#592e3a" stroke-width="2.4" stroke-linejoin="round" aria-hidden="true">'+outfits[i][1]+'</svg>');
        }
    }
    outfits.forEach(([title],i)=>{
        const btn=document.createElement('button'); btn.textContent=title;
        btn.onclick=()=>{prefs.outfit=i; change(i);save();};
        wardrobe.append(btn);
    });
    change(Number.isInteger(prefs.outfit) && outfits[prefs.outfit]?prefs.outfit:0);
    const choices=area.querySelector('.pt-meters');
    const names={elapsed:'耗时',first:'首字',chars:'字数',tokens:'Token',speed:'字速'};
    const selected=()=>Array.isArray(prefs.meters) ? prefs.meters.filter(k=>Object.hasOwn(names,k)) : [];
    const pick=()=>{
        const items=selected();
        for (const btn of choices.children) btn.setAttribute('aria-pressed',String(items.length?items.includes(btn.value):!btn.value));
    };
    for (const [key,name] of Object.entries({'':'默认',...names})) {
        const btn=document.createElement('button');
        btn.textContent=name; btn.value=key;
        btn.onclick=()=>{
            const items=selected();
            prefs.meters=!key?[]:items.includes(key)?items.filter(k=>k!==key):[...items,key].slice(-3);
            save(); pick();
        };
        choices.append(btn);
    }
    pick();
    return {apply,format(next){
        const items=selected();
        if (!items.length || !next?.metrics) return next;
        const [a,b,d]=items.map(k=>next.metrics[k]);
        return {...next,time:a,key:b||'',detail:d||''};
    }};
}
