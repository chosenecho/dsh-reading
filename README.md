<p align="center"><img src="https://raw.githubusercontent.com/ChosenEcho/dsh-reading/main/icons/icon.png" width="112" height="112" alt="一起阅读 图标"></p>

<h1 align="center">一起阅读 · dsh-reading</h1>

<p align="center"><strong>让 AI 帮你定位内容，也让你随时回到原文。</strong><br>Together Reading</p>

<p align="center"><a href="https://github.com/ChosenEcho/dsh-plugin-index">一起试试 · Together With Me</a> · <a href="https://chosenecho.github.io/dsh-plugin-index/index.json">在 Harness 中发现全部插件</a></p>

---

## 插件简介

dsh-reading 是 Harness 的独立 PDF 阅读器。你可以打开工作区 PDF，按页阅读、搜索和加书签，也可以让 AI 根据页面内容进行讨论。

## 安装

在 DeepSeek Harness Web profile 中运行：

```sh
dsh plugin --profile web add github:ChosenEcho/dsh-reading
```

也可把仓库地址交给有本机 profile 访问权限的 AI 助手，要求先检查 Harness 与 Node.js 版本、确认 profile 路径、备份配置，再按官方流程安装，并在重启后确认插件加载。执行前查看计划修改的文件。升级前备份 profile。卸载运行 dsh plugin --profile web remove dsh-reading，不会删除工作区作品。

## 对话示例

- “打开 reading-demo.pdf。”
- “找出桥改变人们相遇方式的内容，翻到那里并翻译。”
- “给这一页加个书签，叫桥与相遇。”

## 主要能力

- 打开不超过 64 MiB 的 PDF，翻页并调整缩放。
- 搜索文字层内容并查看页面图像。无文字层页面可由视觉模型阅读。
- 书签保存在工作区并记录文档版本和页码。
- 阅读位置在当前浏览器和会话内恢复。

## 兼容性与限制

仅支持 PDF，不支持 EPUB、网页、密码 PDF 或跨设备位置同步。阅读器不对图片页执行 OCR。模型辅助阅读使用当前 Harness 会话。已在隔离 Web 环境测试渲染、翻页、书签和模型辅助阅读。

所有插件包声明 DeepSeek Harness >=0.3.0-rc.3 和 Node.js >=24。桌面端与所有 Harness 版本的兼容性不由此声明保证。

## 构建与测试

```sh
npm ci --ignore-scripts
npm run build
npm test
```

acceptance.md 中记录了详细交互和验收证据。PDF.js 与 worker 随包提供。

离线测试和构建用于检查工程行为，不能单独证明所有模型、宿主版本或设备上的表现。

## 一起试试插件矩阵

[查看系列索引与其他独立插件](https://github.com/ChosenEcho/dsh-plugin-index)。反馈问题时请附 Harness 与 Node.js 版本、复现步骤和脱敏日志。请勿上传私人文档、凭据或完整会话记录。

---

MIT License · 许可证文本见 [LICENSE](LICENSE)。第三方许可信息见仓库中的对应文件。

## 0.1.2

Fix Desktop HTTP requests after the Host validates the application origin and strips Origin and Sec-Fetch-Site. Preserve Host authentication, custom request headers, POST-only access and explicit origin checks. Added HTTP regression coverage. Offline tests passed. Full Desktop UI workflow remains unverified.

## 0.1.3

领取请求和回传结果时支持有限重试，避免重复执行操作。升级后请完整重启 Harness，以便前后端同时生效。持续断线仍可能超时。
