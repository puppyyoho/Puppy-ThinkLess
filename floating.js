import { mountSayings } from './sayings.js?v=2.2.0';

export const displayName = 'Puppy ThinkLess · 嘎嘎烧烤';

// Position and size are local to this browser.
export function mountFloating(host, root) {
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
    const key = 'puppyThinkLess.launcher.v1';
    const clamp = (n, min, max) => Math.max(min, Math.min(n, max));
    let prefs = {};
    try { prefs = JSON.parse(localStorage.getItem(key) ?? localStorage.getItem('puppyThinkLess.beta.launcher.v22') ?? localStorage.getItem('puppyThinkLess.beta.launcher.v21') ?? localStorage.getItem('puppyThinkLess.beta.launcher.v2')) || {}; } catch {}
    if (typeof prefs !== 'object' || Array.isArray(prefs)) prefs = {};
    const save = () => { try { localStorage.setItem(key, JSON.stringify(prefs)); } catch {} };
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
        const left = x + clamp(Number.isFinite(prefs.x) ? prefs.x : .985, 0, 1) * dx;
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
        if (!open && !find('[data-picker]').hidden) find('[data-return]').click();
        card.hidden = !open;
        ball.setAttribute('aria-expanded', String(open));
        ball.style.visibility = '';
        place();
        if (open) {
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
        if (suppress) save();
        drag = null;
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
    const details = find('details');
    details.addEventListener('toggle', () => {
        place();
        if (details.open) card.scrollTop = card.scrollHeight;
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
            stats = next;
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
                pill.classList.remove('open');
                delete host.dataset.live;
            }, 5000);
        },
        state(value) {
            if (host.dataset.state !== value) host.dataset.state = value;
        },
    };
}
