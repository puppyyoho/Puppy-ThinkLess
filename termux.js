// The shell command is static. Never interpolate page content, user input,
// browser URLs, or model output. Pin all three local modules before launch.
const digest = '976938c69fcbe87959fe8a284bf8ee07995dda3cb165f422803358e4ee498ab4';
export function termuxCommand(remove = false) {
    return [
        '(set -e;',
        'if [ ! -f src/endpoints/backends/chat-completions.js ]; then',
        'set --; for r in "$HOME/SillyTavern" "$HOME/sillytavern" "$HOME/SillyTavern-release"; do',
        'if [ -f "$r/src/endpoints/backends/chat-completions.js" ] && ! [ "$r" -ef "$1" ]; then set -- "$@" "$r"; fi; done;',
        'if [ "$#" -ne 1 ]; then echo "请进入要操作的酒馆根目录，再粘贴此命令"; exit 1; fi; cd "$1"; fi;',
        'for p in data/*/extensions/Puppy-ThinkLess public/scripts/extensions/third-party/Puppy-ThinkLess; do',
        'if [ -f "$p/termux-install.mjs" ]; then',
        'sum=$(cat "$p/termux-install.mjs" "$p/vertex-installer.js" "$p/openai-patch.js" | sha256sum);',
        'if [ "${sum%% *}" = "' + digest + '" ]; then',
        'node "$p/termux-install.mjs" ' + (remove ? 'remove' : 'install') + '; exit; fi; fi; done;',
        'echo "未找到匹配的小狗安装器，请先更新插件并刷新酒馆"; exit 1)',
    ].join(' ');
}

export function mountTermux(box) {
    if (!/Android/i.test(navigator.userAgent) && navigator.userAgentData?.platform !== 'Android'
        && !(/Linux/i.test(navigator.platform) && navigator.maxTouchPoints > 0)) return;
    box.hidden = false;
    const files = box.parentElement.querySelector('[data-file-install]');
    const other = box.querySelector('[data-termux-other]');
    files.hidden = true;
    other.onclick = () => {
        files.hidden = !files.hidden;
        other.textContent = files.hidden ? '改用文件选择' : '收起文件选择';
        other.setAttribute('aria-expanded',String(!files.hidden));
    };
    const command = box.querySelector('textarea');
    const status = box.querySelector('[data-termux-status]');
    const show = box.querySelector('[data-termux-show]');
    const install = box.querySelector('[data-termux-copy]');
    const remove = box.querySelector('[data-termux-remove]');
    let action = '安装';
    const visible = value => {
        command.hidden = !value;
        show.textContent = (value ? '收起' : '查看') + action + '命令';
        show.setAttribute('aria-expanded',String(value));
    };
    command.value = termuxCommand();
    show.onclick = () => visible(command.hidden);
    install.onclick = () => copy(false);
    remove.onclick = () => copy(true);
    async function copy(uninstall) {
        install.disabled = remove.disabled = true;
        action = uninstall ? '卸载' : '安装';
        const text = termuxCommand(uninstall);
        command.setAttribute('aria-label', 'Termux ' + action + '命令');
        command.value = text;
        visible(!command.hidden);
        status.textContent = '';
        try {
            await navigator.clipboard.writeText(text);
        } catch {
            visible(true);
            command.focus();
            command.select();
            let copied = false;
            try { copied = document.execCommand('copy'); } catch { /* Manual selection remains available. */ }
            if (!copied) {
                status.textContent = '请长按上方' + action + '命令，选择全选并复制。';
                return;
            }
        } finally {
            install.disabled = remove.disabled = false;
        }
        status.textContent = '已复制' + action + '命令。在 Termux 新会话中粘贴并回车，' +
            (uninstall ? '确认恢复原版后重启酒馆。' : '安装成功后重启酒馆。');
    }
}
