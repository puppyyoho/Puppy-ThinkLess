import { themes } from './album.js?v=2.8.0-beta.3';
import { dayKey, stats } from './journal.js?v=2.8.0-beta.3';

export function keepsake(box,person,p,rows,ctx,prefs,save,{el,button,duration}) {
    const totals = stats(rows,{days:['','9999-12-31']},p.id);
    const today = dayKey(new Date());
    const days = 1+Math.round((Date.parse(today)-Date.parse(p.first))/86400000);
    const canvas = el('canvas','jr-keepsake');
    canvas.width=900; canvas.height=1200;
    const c = canvas.getContext('2d');
    const controls = el('div','jr-options'), colors = el('div','jr-colors');
    const note = el('small','','图片包含角色名和头像，仅在本机生成。');
    let avatar, photo, selected = 0;
    function draw() {
        const [,ink,tint] = themes[selected];
        function rect(x,y,w,h,r,color) {
            c.beginPath(); c.roundRect(x,y,w,h,r); c.fillStyle=color; c.fill();
        }
        function text(value,y,size,weight=600,x=450,max=740,color=ink) {
            c.fillStyle=color;
            c.font=weight+' '+size+'px "Microsoft YaHei",sans-serif';
            c.textAlign='center';
            c.fillText(value,x,y,max);
        }
        function cover(img,x,y,w,h) {
            const scale = Math.max(w/img.width,h/img.height);
            c.drawImage(img,x+(w-img.width*scale)/2,y+(h-img.height*scale)/2,img.width*scale,img.height*scale);
        }
        const wash=c.createLinearGradient(0,0,780,1200);
        wash.addColorStop(0,tint); wash.addColorStop(.6,'#fff6e6'); wash.addColorStop(1,tint);
        rect(0,0,900,1200,0,wash);
        if (photo) cover(photo,0,0,900,1200);
        rect(48,48,804,1104,52,'#fffdf5df');
        text('P U P P Y   /   陪 伴 手 记',127,28);
        text('✦',285,52,400,188); text('✧',225,36,400,692);
        rect(316,163,268,268,134,tint);
        if (avatar) {
            c.save();c.beginPath();c.arc(450,297,123,0,Math.PI*2);c.clip();
            cover(avatar,327,174,246,246); c.restore();
        } else text([...person.name][0] || '♡',333,96);
        text(person.name,507,54);
        text('相遇的第 '+days+' 天',593,56,750);
        text('最早消息   '+p.first+'   ·   '+today,656,27,450);
        const fields = [['陪伴时长',duration(totals.ms)],['交换消息',p.messages.toLocaleString()+' 条'],
            ['收到文字',p.chars.toLocaleString()+' 字'],['最长连续',p.streak+' 天']];
        fields.forEach(([label,value],i)=>{
            const x=262+i%2*376,y=707+Math.floor(i/2)*162;
            rect(x-178,y,356,146,26,tint+'99');
            text(label,y+51,27,450,x); text(value,y+107,37,650,x,325);
        });
        const date=prefs.dates?.[p.id];
        const peak=totals.ms ? '最常相遇在 '+totals.hours.indexOf(Math.max(...totals.hours))+' 点' : '共 '+p.days+' 天有消息';
        text(date ? '纪念日 '+date+'   ·   '+peak : '♡   '+peak+'   ♡',1092,28);
        canvas.setAttribute('aria-label',person.name+' · 相遇第 '+days+' 天 · '+peak+' · '+fields.map(f=>f.join(' ')).join(' · '));
    }
    themes.forEach(([name,ink,tint],i)=>{
        const b=button('',()=>{selected=i; draw(); for(const child of colors.children) child.setAttribute('aria-pressed',String(child===b));});
        b.style.background=tint; b.style.color=ink; b.setAttribute('aria-label',name); b.setAttribute('aria-pressed',String(!i));
        colors.append(b);
    });
    const date=el('input'), label=el('label','line','纪念日');
    date.type='date'; date.value=prefs.dates?.[p.id] || '';
    date.onchange=()=>{ (prefs.dates ??= {})[p.id]=date.value; save(); draw(); };
    label.append(date);
    const file=el('input');
    file.type='file'; file.hidden=true; file.accept='image/png,image/jpeg,image/webp';
    const buttons=el('div','jr-tools');
    file.onchange=async()=>{
        const f=file.files[0]; file.value='';
        if (!f) return;
        if (f.size>8388608 || !/^image\/(png|jpeg|webp)$/.test(f.type)) { note.textContent='请选择 8 MB 以内的 PNG、JPG 或 WebP。';return; }
        const url=URL.createObjectURL(f);
        try {
            const img=new Image(); img.src=url; await img.decode(); photo=img; draw();
            note.textContent='自选背景仅用于本次制卡。';
        } catch { note.textContent='图片读取失败。'; }
        finally {URL.revokeObjectURL(url);}
    };
    buttons.append(button('自选背景',()=>file.click()),button('恢复背景',()=>{photo=null;draw();}));
    const download=button('保存纪念卡',()=>{
        const a=el('a');
        a.download='Puppy-'+today+'.png'; a.href=canvas.toDataURL(); a.click();
    },'jr-primary');
    controls.append(colors,label,file,buttons,download,note);
    box.append(canvas,controls);
    draw();
    if (person.avatar && ctx.getThumbnailUrl) {
        const img=new Image();
        const url=new URL(ctx.getThumbnailUrl('avatar',person.avatar),location.href);
        if (url.origin !== location.origin) return;
        img.crossOrigin='anonymous';
        img.src=url.href;
        img.decode().then(()=>{avatar=img;draw();}).catch(()=>{});
    }
}
