# Vertex 后端补丁

适用于酒馆直连 Vertex 的请求。使用自定义、OpenAI 或 OpenRouter 来源时无需安装。更新扩展不会改动酒馆服务端。

按当前酒馆的补丁情况选一个文件。只应用一次。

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
