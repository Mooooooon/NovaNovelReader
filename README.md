# NovaNovelReader

终端中的交互式小说阅读器，当前预置爱丽丝书屋书源，支持模块化扩展、自定义书源配置与章节分页阅读。

## 环境准备

- Node.js 18 及以上（推荐使用 Node.js 20+）
- 可访问互联网以抓取在线书源内容

## 安装依赖

```bash
npm install
```

## 快速体验

```bash
npm run Nova
```

或直接执行可执行文件：

```bash
./bin/Nova.mjs
```

首次运行会从书源网站抓取分类、小说与章节信息，请耐心等待加载提示。

## 键位说明

- `空格` / `回车`：下一页
- `p` / `←` / `↑`：上一页
- `q` / `Esc`：退出阅读返回上一层
- 章节末尾会自动进入下一章，章节首页可以回到上一章

## 运行烟雾测试

```bash
npm run smoke
```

该测试会主动访问书源并验证分类、小说、章节与正文内容是否可正确解析。

## 书源配置

默认书源配置位于 `config/sources.json`，按照以下格式添加即可扩展更多书源：

```json
{
  "id": "alicesw",
  "name": "爱丽丝书屋",
  "module": "./sources/alicesw.js",
  "baseUrl": "https://www.alicesw.com/"
}
```

- `id`：书源唯一标识
- `name`：显示名称
- `module`：实现该书源的模块路径，支持自定义插件
- `baseUrl`：书源首页地址

新书源只需实现与现有 `sources/alicesw.js` 相同的接口方法，即可被 CLI 自动加载。
