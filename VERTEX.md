# Vertex 原生支持与可选补丁

酒馆后端已支持所选模型思考档位时，更新插件并重启酒馆即可。自定义、OpenAI 和 OpenRouter 来源也无需安装此补丁。

直连 Vertex 时，支持原生转发的酒馆会把 Helium 的 `min` 转为 `MINIMAL`，其余模型使用 `low`。原生转发通常没有小狗的确认头，「转发未确认」表示没有收到回执。可以在酒馆终端核对本次 Vertex 请求的 `generationConfig.thinkingConfig.thinkingLevel`。

## 旧版酒馆

只有旧后端缺少所需档位时才考虑以下补丁。更新扩展不会改动酒馆服务端。已安装 β3 四模型补丁的旧版无需重复安装。插件根据旧版内置 Vertex 菜单兼容 β3 的 `minimal` 写法。自定义菜单可能影响判断，本版补丁兼容两种写法。

### 面板安装

适配官方 1.13.0 至 1.19.1 的聊天后端。1.13.0 仅支持 Express，服务账号 Full 从 1.13.1 开始。补丁只负责转发思考档位，不会添加模型菜单或更改登录方式。

在运行酒馆的设备上打开小狗面板，进入「Vertex 补丁 → 选择酒馆文件夹」，选中含有 `server.js` 和 `src` 的酒馆根目录。小狗只沿 `src/endpoints/backends/chat-completions.js` 查找文件，不扫描聊天、角色卡或密钥目录。

浏览器不支持选择文件夹，或只想授权一个文件时，可以直接选择上述文件。安卓本机运行酒馆时，可在系统文件选择器侧栏找 Termux。用手机访问电脑上的酒馆时，请在那台电脑操作。

确认安装或升级并允许写入，看到校验通过后重启酒馆。重新选择已安装的文件可卸载并恢复酒馆原版。每次写入前会在此浏览器保留最近一次备份，清除站点数据会删除备份。只支持下载的浏览器需自行备份并替换文件。不同版本、其他修改过的文件或无法访问的目录，请勿强行覆盖。

### 命令行安装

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

「后端已转发」表示酒馆向 Vertex 发出了对应档位的请求，并收到了成功的 HTTP 响应。它不能证明实际思考用量。旧补丁或代理移除确认头时，面板显示「转发未确认」。
