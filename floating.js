import { closet } from './closet.js?v=2.8.2';
import { mountSayings } from './sayings.js?v=2.8.2';

export const displayName = '嘎嘎烧烤 · Puppy ThinkLess';

const palettes = [
    ['berry', '莓果粉', 'M0 32Q20 15 44 30T100 23', 'M0 36Q14 26 40 37T100 32'],
    ['apricot', '杏子橙', 'M0 31L18 20L38 33L58 17L76 29L88 21L100 27', 'M0 41L27 28L48 40L80 27L100 34'],
    ['matcha', '抹茶绿', 'M0 26Q20 12 43 28T100 20', 'M0 30Q22 44 55 31T100 37'],
    ['mint', '薄荷青', 'M0 28Q10 23 20 28T40 28T60 28T80 28T100 28', 'M0 36Q10 31 20 36T40 36T60 36T80 36T100 36'],
    ['sky', '晴空蓝', 'M0 30Q8 16 22 24Q33 10 43 29Q53 21 67 31Q80 15 100 25', 'M0 42Q14 23 33 38Q49 28 57 39Q65 29 77 36Q85 28 100 32'],
    ['lilac', '香芋紫', 'M0 24L16 31L39 18L62 31L76 24L100 32', 'M0 40Q27 25 52 35T100 26'],
];

function mountAppearance(host, root, prefs, save) {
    const extras = closet(host,root,prefs,save);
    const grid = root.querySelector('.swatches');
    const modes = [...root.querySelectorAll('[data-mode]')];
    const system = window.matchMedia('(prefers-color-scheme: dark)');
    const swatches = palettes.map(([id, name, far, near]) => {
        const button = document.createElement('button');
        button.type = 'button';
        button.dataset.palette = id;
        button.innerHTML = `<svg aria-hidden="true" viewBox="0 0 100 50">
            <circle class="sun" cx="68" cy="15" r="8" fill="#fff6ce"/>
            <path class="moon" d="M70 6a9 9 0 1 0 7 13A10 10 0 0 1 70 6" fill="#fff1bf"/>
            <path d="m33 7 1.3 3.7L38 12l-3.7 1.3L33 17l-1.3-3.7L28 12l3.7-1.3Z M53 6l1 2 2 1-2 1-1 2-1-2-2-1 2-1Z" fill="#fff"/>
            <path d="${far} V50H0Z" class="far"/>
            <path d="${near} V50H0Z" class="near"/>
        </svg><span>${name}</span><i aria-hidden="true"></i>`;
        grid.append(button);
        return button;
    });
    function apply() {
        const selected = swatches.find(btn => btn.dataset.palette === prefs.palette) || swatches[0];
        const mode = modes.find(btn => btn.dataset.mode === prefs.scheme) || modes[0];
        host.dataset.palette = selected.dataset.palette;
        host.toggleAttribute('data-night', mode.dataset.mode === 'dark' || (mode.dataset.mode === 'auto' && system.matches));
        extras.apply();
        for (const btn of modes) btn.setAttribute('aria-pressed', String(btn === mode));
        for (const btn of swatches) btn.setAttribute('aria-pressed', String(btn === selected));
        root.querySelector('[data-look-label]').textContent = selected.textContent.trim() + ' · ' + mode.textContent.trim();
    }
    for (const btn of [...modes, ...swatches]) btn.onclick = () => {
        if (btn.dataset.mode) prefs.scheme = btn.dataset.mode;
        else prefs.palette = btn.dataset.palette;
        apply();
        save();
    };
    system.addEventListener('change', apply);
    apply();
    root.querySelector('[data-page=appearance]').addEventListener('click',extras.apply);
    return extras;
}

function mountPhoto(root) {
    const key = 'puppyThinkLess.beta.photo.v24';
    const find = selector => root.querySelector(selector);
    const images = root.querySelectorAll('.puppy-art img');
    const original = images[0].src;
    const file = find('[data-photo-file]');
    const select = find('[data-photo-pick]');
    const reset = find('[data-photo-reset]');
    const note = find('[data-photo-note]');
    function apply(data) {
        for (const image of images) {
            image.src = data || original;
            image.classList.toggle('custom', !!data);
        }
        reset.hidden = !data;
        note.textContent = data ? '仅保存在本机，点恢复可换回小狗。' : 'PNG、JPG、WebP · 居中裁剪，仅存本机。';
    }
    let saved;
    try { saved = localStorage.getItem(key); } catch {}
    apply(/^data:image\/(png|webp);base64,/.test(saved) ? saved : null);
    select.onclick = () => file.click();
    reset.onclick = () => {
        try { localStorage.removeItem(key); apply(null); }
        catch { note.textContent = '无法清除本地图片，请检查浏览器存储权限。'; }
    };
    file.onchange = async () => {
        const photo = file.files?.[0];
        file.value = '';
        if (!photo) return;
        if (!['image/png','image/jpeg','image/webp'].includes(photo.type) || photo.size > 8*1024*1024) {
            note.textContent = '请选 8 MB 以内的 PNG、JPG 或 WebP。';
            return;
        }
        const url = URL.createObjectURL(photo);
        select.disabled = reset.disabled = true;
        try {
            const img = new Image();
            img.src = url;
            await img.decode();
            const w = img.naturalWidth, h = img.naturalHeight;
            const side = Math.min(w,h);
            const canvas = document.createElement('canvas');
            canvas.width = canvas.height = 240;
            canvas.getContext('2d').drawImage(img,(w-side)/2,(h-side)/2,side,side,0,0,240,240);
            const data = canvas.toDataURL('image/webp',.9);
            try { localStorage.setItem(key,data); apply(data); }
            catch { note.textContent = '本地存储不足，图片未更换。'; }
        } catch { note.textContent = '图片读取失败，请换一张试试。'; }
        finally { URL.revokeObjectURL(url); select.disabled = reset.disabled = false; }
    };
}

// Position, size and appearance are local to this browser.
export function mountFloating(host, root, journal) {
    const find = selector => root.querySelector(selector);
    const ball = find('.ball');
    const card = find('#puppy-panel');
    const pin = find('[data-pin]');
    const size = find('#pt-size');
    const sizeLabel = find('output[for="pt-size"]');
    const pill = find('.live-pill');
    const liveToggle = find('[data-live-toggle]');
    const liveLabel = find('[data-live-label]');
    const liveTime = find('[data-live-time]');
    const liveKey = find('[data-live-key]');
    const liveDetail = find('[data-live-detail]');
    const key = 'puppyThinkLess.beta.launcher.v24';
    const clamp = (n, min, max) => Math.max(min, Math.min(n, max));
    let prefs = {};
    try { prefs = JSON.parse(localStorage.getItem(key) ?? localStorage.getItem('puppyThinkLess.launcher.v1') ?? localStorage.getItem('puppyThinkLess.beta.launcher.v22') ?? localStorage.getItem('puppyThinkLess.beta.launcher.v21') ?? localStorage.getItem('puppyThinkLess.beta.launcher.v2')) || {}; } catch {}
    if (typeof prefs !== 'object' || Array.isArray(prefs)) prefs = {};
    const save = () => { try { localStorage.setItem(key, JSON.stringify(prefs)); } catch {} };
    const extras = mountAppearance(host, root, prefs, save);
    mountPhoto(root);
    const dock = find('[data-dock]');
    dock.checked = prefs.dock === true;
    host.toggleAttribute('data-dock',dock.checked);
    dock.onchange = () => {
        prefs.dock = dock.checked;
        host.toggleAttribute('data-dock',dock.checked);
        place();
        save();
    };
    const menu = document.createElement('div');
    menu.className = 'inline-drawer';
    menu.innerHTML = `<div class="inline-drawer-toggle inline-drawer-header">
      <b><i class="fa-solid fa-paw"></i> ${displayName}</b>
      <div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div></div>
      <div class="inline-drawer-content">
       <label class="checkbox_label"><input type="checkbox">显示小狗悬浮球</label>
       <div class="flex-container"><button type="button" class="menu_button" style="width:auto">打开面板</button>
       <button type="button" class="menu_button" style="width:auto">重置位置</button></div>
      </div>`;
    const visible = menu.querySelector('input');
    const [launch, reset] = menu.querySelectorAll('button');
    visible.checked = !prefs.hidden;
    ball.hidden = !visible.checked;
    const container = document.querySelector('#extensions_settings2') || document.querySelector('#extensions_settings');
    container?.append(menu);
    const vv = window.visualViewport;
    liveToggle.checked = prefs.live !== false;
    const sayings = mountSayings(root, prefs, save);
    let stats = null;
    let hideTimer;
    liveToggle.onchange = () => {
        prefs.live = liveToggle.checked;
        sayings.sync();
        save();
        place();
    };
    let drag = null;
    if (Number.isFinite(prefs.size)) size.value = String(prefs.size);
    function applySize() {
        prefs.size = size.valueAsNumber;
        host.style.setProperty('--puppy-size', size.value + 'px');
        sizeLabel.value = size.value + ' px';
        size.setAttribute('aria-valuetext', size.value + ' 像素');
    }
    applySize();
    size.oninput = () => {
        applySize();
        // Keep the slider still under the pointer until release.
        placeBall();
        save();
    };
    size.onchange = () => place();
    find('[data-size-reset]').onclick = () => {
        size.value = size.defaultValue;
        applySize();
        place();
        save();
    };
    function bounds() {
        const x = (vv?.offsetLeft ?? 0) + 10;
        const y = (vv?.offsetTop ?? 0) + 10;
        const w = Math.max(1, (vv?.width ?? innerWidth) - 20);
        const h = Math.max(1, (vv?.height ?? innerHeight) - 20);
        return {x, y, w, h, dx: Math.max(1, w - prefs.size), dy: Math.max(1, h - prefs.size)};
    }
    function placeBall() {
        const {x,y,w,h,dx,dy} = bounds();
        const fraction = clamp(Number.isFinite(prefs.x) ? prefs.x : .985, 0, 1);
        const snap = dock.checked && !(drag && suppress);
        const left = x + (snap ? Math.round(fraction) : fraction) * dx;
        const top = y + clamp(Number.isFinite(prefs.y) ? prefs.y : .62, 0, 1) * dy;
        ball.style.left = Math.round(left) + 'px';
        ball.style.top = Math.round(top) + 'px';
        return {x,y,w,h,left,top};
    }
    function placePill({x,y,w,h,left,top}) {
        pill.hidden = !liveToggle.checked || ball.hidden || !card.hidden;
        const open = !!stats && !pill.hidden;
        pill.classList.toggle('open', open);
        if (!open) {
            sayings.reset();
            delete host.dataset.live;
            return;
        }
        host.dataset.live = stats.tone;
        const diameter = prefs.size;
        const span = 118;
        const overlap = Math.min(20, Math.round(diameter / 2));
        const right = x + w - left - diameter;
        const toLeft = left - x > right;
        const stacked = Math.max(left - x, right) < span;
        const center = top + diameter / 2;
        const px = stacked ? clamp(left + diameter / 2 - span / 2, x, x + w - span)
            : toLeft ? left - span : left + diameter - overlap;
        const py = stacked ? (center > y + h / 2 ? top - 46 : top + diameter + 6) : center - 20;
        pill.dataset.side = stacked ? 'stack' : toLeft ? 'left' : 'right';
        pill.style.setProperty('--overlap', overlap + 'px');
        pill.style.width = Math.min(w, span + (stacked ? 0 : overlap)) + 'px';
        pill.style.left = Math.round(px) + 'px';
        pill.style.top = Math.round(clamp(py, y, y + h - 40)) + 'px';
    }
    function place() {
        const position = placeBall();
        placePill(position);
        const {x,y,w,h,left,top} = position;
        if (card.hidden) return;
        const width = Math.min(w, 362);
        const right = left + ball.offsetWidth + 10;
        const roomRight = right + width <= x + w;
        const roomLeft = left - width - 10 >= x;
        const side = !ball.hidden && (roomLeft || roomRight);
        const cx = side ? (roomRight ? right : left - width - 10) : x + (w - width) / 2;
        card.style.width = width + 'px';
        card.style.maxHeight = h + 'px';
        const ch = card.offsetHeight;
        const cy = side ? clamp(top + prefs.size / 2 - ch * .55, y, y + h - ch) : y + (h - ch) / 2;
        card.style.left = Math.round(cx) + 'px';
        card.style.top = Math.round(cy) + 'px';
        ball.style.visibility = side ? '' : 'hidden';
    }
    const toggle = open => {
        if (!open && !find('[data-journal]').hidden) journal.close();
        if (!open && !find('[data-picker]').hidden) find('[data-return]').click();
        card.hidden = !open;
        ball.setAttribute('aria-expanded', String(open));
        ball.style.visibility = '';
        place();
        if (open) {
            host.dispatchEvent(new Event('puppy-open'));
            card.scrollTop = 0;
            find('[data-close]').focus({preventScroll:true});
        }
    };
    let suppress = false;
    ball.addEventListener('pointerdown', e => {
        if (!e.isPrimary || e.button !== 0) return;
        suppress = false;
        const rect = ball.getBoundingClientRect();
        drag = {id:e.pointerId, x:e.clientX, y:e.clientY, ox:e.clientX-rect.left, oy:e.clientY-rect.top};
        ball.setPointerCapture(e.pointerId);
    });
    ball.addEventListener('pointermove', e => {
        if (e.pointerId !== drag?.id) return;
        if (!suppress && Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
        if (!suppress && !card.hidden) toggle(false);
        suppress = true;
        const {x,y,dx,dy} = bounds();
        prefs.x = clamp((e.clientX - drag.ox - x) / dx, 0, 1);
        prefs.y = clamp((e.clientY - drag.oy - y) / dy, 0, 1);
        place();
    });
    function endDrag(e) {
        if (drag?.id !== e.pointerId) return;
        drag = null;
        if (suppress) {
            if (dock.checked) {
                prefs.x = Math.round(prefs.x);
                place();
            }
            save();
        }
    }
    for (const event of ['pointerup','pointercancel','lostpointercapture']) ball.addEventListener(event, endDrag);
    ball.addEventListener('click', e => {
        if (!suppress || e.detail === 0) toggle(card.hidden);
        suppress = false;
    });
    find('[data-close]').onclick = () => { toggle(false); ball.focus({preventScroll:true}); };
    pin.onclick = () => {
        const pinned = pin.getAttribute('aria-pressed') !== 'true';
        pin.setAttribute('aria-pressed', String(pinned));
        pin.title = pinned ? '取消固定' : '固定面板';
        pin.setAttribute('aria-label', pin.title);
    };
    document.addEventListener('pointerdown', e => {
        if (!card.hidden && pin.getAttribute('aria-pressed') !== 'true' && !e.composedPath().includes(host)) toggle(false);
    }, true);
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && !card.hidden) {
            e.stopPropagation();
            if (!find('[data-journal]').hidden) return journal.leave();
            if (!find('[data-picker]').hidden) {
                find('[data-return]').click();
                return;
            }
            toggle(false);
            ball.focus({preventScroll:true});
        }
    }, true);
    root.addEventListener('keydown', e => {
        e.stopPropagation();
        if (e.key === 'Enter' && e.target.tagName === 'INPUT') e.target.blur();
    });
    visible.onchange = () => {
        prefs.hidden = !visible.checked;
        ball.hidden = !!prefs.hidden;
        toggle(false);
        save();
    };
    launch.onclick = () => toggle(true);
    reset.onclick = () => {
        delete prefs.x;
        delete prefs.y;
        prefs.hidden = false;
        visible.checked = true;
        ball.hidden = false;
        toggle(false);
        save();
    };
    const details = find('[data-more-settings]');
    details.addEventListener('toggle', () => {
        place();
        if (details.open) {
            const top = card.getBoundingClientRect().top + parseFloat(getComputedStyle(card).scrollPaddingTop);
            card.scrollTop += details.getBoundingClientRect().top - top;
        }
    });
    new ResizeObserver(place).observe(card);
    window.addEventListener('resize', place);
    vv?.addEventListener('resize', place);
    vv?.addEventListener('scroll', place);
    // Keep unstyled elements out of the page until the shadow stylesheet loads.
    const css = find('link');
    if (!css.sheet) {
        host.hidden = true;
        css.addEventListener('load', () => { host.hidden = false; place(); }, {once:true});
        css.addEventListener('error', () => {
            host.hidden = true;
            menu.querySelector('label').textContent = `${displayName} 样式加载失败，请更新插件并刷新。`;
        }, {once:true});
    }
    document.body.append(host);
    place();
    return {
        live(next, done = false) {
            clearTimeout(hideTimer);
            const previous = stats;
            next = extras.format(next);
            stats = next;
            if (next) host.dataset.mood=next.tone;
            else delete host.dataset.mood;
            if (next) {
                if (previous?.label !== next.label) liveLabel.textContent = next.label;
                if (previous?.time !== next.time) liveTime.textContent = next.time;
                if (previous?.key !== next.key) liveKey.textContent = next.key;
                if (previous?.detail !== next.detail) liveDetail.textContent = next.detail;
            }
            if (previous?.tone !== next?.tone) placePill(placeBall());
            sayings.tick(next && !done && !pill.hidden && next.tone !== 'paused' && next.label !== '收尾中');
            if (done) hideTimer = setTimeout(() => {
                stats = null;
                delete host.dataset.mood;
                pill.classList.remove('open');
                delete host.dataset.live;
            }, 5000);
        },
        state(value) {
            if (host.dataset.state !== value) host.dataset.state = value;
        },
    };
}
