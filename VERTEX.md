# Vertex 与 OpenAI 转发补丁

面板可以一次安装 Vertex、OpenAI 和自定义中转的转发支持。安装可选，更新扩展本身不会修改酒馆服务端。OpenRouter 沿用自己的参数格式，无需此补丁。

## OpenAI 与自定义中转

- 酒馆选择「OpenAI」时，补丁会给小狗标记的聊天请求补上被酒馆过滤的档位。默认通用模式发送 `reasoning_effort`。选择谷歌模式需要联合补丁及支持 `extra_body.google.thinking_config` 的中转。
- 选择「自定义」时，原有附加请求体仍可独立工作。联合补丁在酒馆合并附加参数并应用排除规则后核对实际档位，不补回已排除的字段。两种模式每次只选一种，不会额外试发请求。
- 「独立配置记忆」按渠道、模型和预设保存选择。OpenAI 与自定义分别保存参数注入方式。

「后端已转发」表示酒馆发出的请求包含对应档位，并收到成功的 HTTP 响应。中转仍可能忽略或改写参数。「后端参数未匹配」表示发送前检测到字段不同、缺失或冲突。「转发未确认」表示未收到可核对的回执。实际思考用量以接口返回为准。

## Vertex

直连 Vertex 时，支持原生转发的酒馆会把 Helium 的 `min` 转为 `MINIMAL`，其余模型使用 `low`。原生转发通常没有小狗的确认头，「转发未确认」表示没有收到回执。可以在酒馆终端核对本次 Vertex 请求的 `generationConfig.thinkingConfig.thinkingLevel`。

只使用 Vertex 且后端已支持对应档位时无需安装。已安装旧版 Vertex 补丁的用户，可以直接从面板升级到联合补丁。旧版菜单兼容 β3 的 `minimal` 写法，联合补丁同时接受 `min` 和 `minimal`。

## 面板安装

适配官方 1.13.0 至 1.19.1 的聊天后端。1.13.0 仅支持 Express，服务账号 Full 从 1.13.1 开始。补丁只负责转发思考档位，不会添加模型菜单或更改登录方式。

### 安卓本机使用 Termux

更新插件并刷新酒馆，打开「更多设置 → 转发补丁 → 复制安装命令」。在运行酒馆的 Termux 中新建会话，粘贴命令并回车。看到安装成功后重启酒馆。请勿把命令粘贴到正在输出日志的酒馆进程中。浏览器无法使用剪贴板时，可点「查看命令」长按全选复制。

命令使用本机已安装的 Puppy-ThinkLess，不联网下载其他脚本。默认使用当前酒馆目录，或检查主目录下的 SillyTavern、sillytavern 和 SillyTavern-release。路径不同或有多份安装时，请先进入目标酒馆根目录。安装器核对文件并在原文件旁创建独立的 `.bak` 备份。重复运行安装命令不会卸载补丁。

需要卸载时，在同一酒馆目录将安装命令中的 `termux-install.mjs" install` 改为 `termux-install.mjs" remove` 再执行，确认恢复后重启。也可以通过「改用文件选择」卸载。

### 文件选择方式

在运行酒馆的设备上打开小狗面板，进入「更多设置 → 转发补丁 → 选择酒馆文件夹」，选中含有 `server.js` 和 `src` 的酒馆根目录。小狗只沿 `src/endpoints/backends/chat-completions.js` 查找文件，不扫描聊天、角色卡或密钥目录。

文件夹窗口可能不显示任何文件。已进入 `src`、`endpoints` 或 `backends` 时直接确认该文件夹也可以。若选中上一级目录，小狗会尝试其中名为 `SillyTavern` 的子文件夹。

浏览器不支持选择文件夹，或只想授权一个文件时，可以直接选择上述文件。安卓本机运行酒馆时，可在系统文件选择器侧栏找 Termux。用手机访问电脑上的酒馆时，请在那台电脑操作。

如果点选文件夹没有弹窗，先试「手动选文件」。若浏览器无法获取可写文件，可用「系统选文件 · 生成副本」选中 `chat-completions.js`。下载副本不会自动安装。若应用内浏览器无法选文件或下载，建议在同一设备的独立浏览器中打开原酒馆地址。

确认安装或升级并允许写入，看到校验通过后重启酒馆。重新选择已安装的文件可卸载并恢复酒馆原版。每次写入前会在此浏览器保留最近一次备份，清除站点数据会删除备份。只支持下载的浏览器需自行备份并替换文件。不同版本、其他修改过的文件或无法访问的目录，请勿强行覆盖。

## 仅安装 Vertex 的命令行方式

已从面板安装过的用户无需重复操作。手动安装时按当前酒馆的补丁情况选一个文件。只应用一次。

| 当前后端 | 补丁文件 |
| --- | --- |
| 未安装过小狗补丁 | `vertex-low.patch` |
| 旧版只支持 Neon | `vertex-carbon-upgrade.patch` |
| 已支持 Neon、Carbon | `vertex-h-upgrade.patch` |

在酒馆根目录执行。以下示例适用于已支持 Neon 和 Carbon 的默认用户，其他安装目录或补丁请替换路径。

```sh
git apply --check --ignore-space-change data/default-user/extensions/Puppy-ThinkLess/vertex-h-upgrade.patch
git apply --ignore-space-change data/default-user/extensions/Puppy-ThinkLess/vertex-h-upgrade.patch
```

第一条检查成功后才执行第二条。检查失败时先核对酒馆版本、安装路径及已有补丁。应用后重启酒馆。撤销时使用相同文件，先用 `git apply -R --check --ignore-space-change` 加文件路径检查，通过后去掉 `--check` 执行并重启。

补丁仅处理小狗标记的 Vertex 请求。原生模型 ID 为 `gemini-4-neon`、`gemini-4-carbon`、`gemini-4-hydrogen` 和 `gemini-helium`。仅 Helium 支持 MINIMAL，其余三种使用 LOW。

卸载联合补丁会恢复官方原版文件，同时移除两种渠道的补丁。如需恢复升级前的 Vertex 补丁，请在卸载前下载上次备份。
