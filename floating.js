// Position is per browser. Chat settings and mobile/desktop layouts stay independent.
export function mountFloating(host, root) {
    const find = selector => root.querySelector(selector);
    const ball = find('.ball');
    const card = find('#puppy-panel');
    const pin = find('[data-pin]');
    const key = 'puppyThinkLess.launcher.v1';
    const clamp = (n, min, max) => Math.max(min, Math.min(n, max));
    let prefs = {};
    try { prefs = JSON.parse(localStorage.getItem(key)) || {}; } catch {}
    const save = () => { try { localStorage.setItem(key, JSON.stringify(prefs)); } catch {} };
    const menu = document.createElement('div');
    menu.className = 'inline-drawer';
    menu.innerHTML = `<div class="inline-drawer-toggle inline-drawer-header">
      <b><i class="fa-solid fa-paw"></i> Puppy ThinkLess</b>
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
    let drag = null;
    function bounds() {
        const x = (vv?.offsetLeft ?? 0) + 10;
        const y = (vv?.offsetTop ?? 0) + 10;
        const w = Math.max(1, (vv?.width ?? innerWidth) - 20);
        const h = Math.max(1, (vv?.height ?? innerHeight) - 20);
        return {x, y, w, h, dx: Math.max(1, w - (ball.offsetWidth || 58)), dy: Math.max(1, h - (ball.offsetHeight || 58))};
    }
    function place() {
        const {x,y,w,h,dx,dy} = bounds();
        const left = x + clamp(Number.isFinite(prefs.x) ? prefs.x : .985, 0, 1) * dx;
        const top = y + clamp(Number.isFinite(prefs.y) ? prefs.y : .62, 0, 1) * dy;
        ball.style.left = Math.round(left) + 'px';
        ball.style.top = Math.round(top) + 'px';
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
        const cy = side ? clamp(top + 28 - ch * .55, y, y + h - ch) : y + (h - ch) / 2;
        card.style.left = Math.round(cx) + 'px';
        card.style.top = Math.round(cy) + 'px';
        ball.style.visibility = side ? '' : 'hidden';
    }
    const toggle = open => {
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
        prefs = {};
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
            menu.querySelector('label').textContent = 'Puppy ThinkLess 样式加载失败，请更新插件并刷新。';
        }, {once:true});
    }
    document.body.append(host);
    place();
    return {
        state(value) {
            if (host.dataset.state !== value) host.dataset.state = value;
        },
    };
}
