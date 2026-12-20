// The shell command is static. Never interpolate page content, user input,
// browser URLs, or model output. Pin all three local modules before launch.
const digest = '27d36dc000378e8b0f29f5491461803e00884a91cd99389e04fd681f6a9e5d7a';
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
    const visible = value => {
        command.hidden = !value;
        show.textContent = value ? '收起命令' : '查看命令';
        show.setAttribute('aria-expanded',String(value));
    };
    command.value = termuxCommand();
    show.onclick = () => visible(command.hidden);
    box.querySelector('[data-termux-copy]').onclick = async () => {
        const text = termuxCommand();
        command.value = text;
        try {
            await navigator.clipboard.writeText(text);
        } catch {
            visible(true);
            command.focus();
            command.select();
            let copied = false;
            try { copied = document.execCommand('copy'); } catch { /* Manual selection remains available. */ }
            if (!copied) {
                status.textContent = '请长按上方命令，选择全选并复制。';
                return;
            }
        }
        status.textContent = '已复制。在 Termux 新会话中粘贴并回车，安装成功后重启酒馆。';
    };
}
