# 测试

本仓库遵循 [Try Together 测试约定](https://github.com/ChosenEcho/try-together/blob/main/docs/testing.md)，包括分层、放行门槛、报告格式和测试规则。

## 本地

将 [try-together](https://github.com/ChosenEcho/try-together) 与本仓库并排检出。

~~~powershell
npm test                                          # L1 单元测试，唯一入口
node ../try-together/testkit/check_plugin.mjs .   # L0 静态检查
~~~

修改 `client.js` 或升级 `pdfjs-dist` 后，运行 `npm ci` 和 `npm run build`，一并提交 `bundle.js`、`pdf.worker.mjs` 和 `PDFJS-LICENSE`。CI 会重新构建并比对。

## 实际宿主和真实模型

L2 至 L4 由 try-together 的 testkit 运行。根目录现有的 `live-*.py`、`ui-*-test.py`、截图和结果 JSON 是迁移前的一次性记录，将改写为场景文件。新增测试不再沿用这种写法。
