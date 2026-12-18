<p align="center"><img src="https://raw.githubusercontent.com/ChosenEcho/read-together/main/icons/icon.png" width="112" height="112" alt="一起阅读 图标"></p>

<h1 align="center">一起阅读 · dsh-reading</h1>

<p align="center"><strong>让 AI 帮你定位内容，也让你随时回到原文。</strong><br>Read Together</p>

<p align="center"><a href="https://github.com/ChosenEcho/dsh-plugin-index">一起试试 · Try Together</a> · <a href="https://chosenecho.github.io/dsh-plugin-index/index.json">在 Harness 中发现全部插件</a></p>

---

## 插件简介

dsh-reading 是 Harness 的独立 PDF 阅读器。你可以打开工作区 PDF，按页阅读、搜索和加书签，也可以让 AI 根据页面内容进行讨论。

## 安装

在 DeepSeek Harness Web profile 中运行：

```sh
dsh plugin --profile web add github:ChosenEcho/read-together
```

也可把仓库地址交给有本机 profile 访问权限的 AI 助手，要求先检查 Harness 与 Node.js 版本、确认 profile 路径、备份配置，再按官方流程安装，并在重启后确认插件加载。执行前查看计划修改的文件。升级前备份 profile。卸载运行 dsh plugin --profile web remove dsh-reading，不会删除工作区作品。

## 对话示例

- “打开 reading-demo.pdf。”
- “找出桥改变人们相遇方式的内容，翻到那里并翻译。”
- “给这一页加个书签，叫桥与相遇。”

升级后请完整重启 Harness。通信中断时只做有限重试，持续断线仍可能超时。

## 主要能力

- 打开不超过 64 MiB 的 PDF，翻页并调整缩放。
- 搜索文字层内容并查看页面图像。无文字层页面可由视觉模型阅读。
- 书签保存在工作区并记录文档版本和页码。
- 阅读位置在当前浏览器和会话内恢复。

## 兼容性与限制

仅支持 PDF，不支持 EPUB、网页、密码 PDF 或跨设备位置同步。阅读器不对图片页执行 OCR。模型辅助阅读使用当前 Harness 会话。已在隔离 Web 环境测试渲染、翻页、书签和模型辅助阅读。

运行环境要求见 [package.json](package.json) 的 `engines`。桌面端兼容性需单独验证。

## 开发与复验

准备 Python 3，依次执行 `npm ci --ignore-scripts`、`npm run build` 和 `npm test`。提交更新后的 `bundle.js`、`pdf.worker.mjs` 和 `PDFJS-LICENSE`。复验文字页和扫描页时分别核对页码、书签、引用与原文。

按[统一测试约定](https://github.com/ChosenEcho/try-together/blob/main/docs/testing.md)准备环境后，在同级 `try-together` 仓库运行 `python -B testkit/tt.py test reading --level L2-L3`，复验[宿主场景](tests/scenarios/)。L3 使用剧本模型。

## 一起试试插件矩阵

[查看系列索引与其他独立插件](https://github.com/ChosenEcho/dsh-plugin-index)。反馈问题时请附 Harness 与 Node.js 版本、复现步骤和脱敏日志。请勿上传私人文档、凭据或完整会话记录。

---

MIT License · 许可证文本见 [LICENSE](LICENSE)。第三方许可信息见仓库中的对应文件。
