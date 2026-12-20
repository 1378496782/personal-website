# Personal Website — 拾光笔记

FreeZ 的个人网站「拾光笔记」：复盘、方案、分享。简介：把踩过的坑变成路标，把解决过的问题变成经验。基于 [Fuwari](https://github.com/saicaca/fuwari) 主题（Astro 5 + Svelte + Tailwind）。

## 常用命令

```bash
pnpm dev      # 开发服务器 http://localhost:4321
pnpm build    # 构建 + pagefind 索引，产物在 dist/
pnpm new-post # 新建文章脚手架
```

包管理器用 pnpm（preinstall 有 only-allow pnpm 限制）。

## 结构速览

- `src/config.ts` — 站点配置：标题/副标题/作者/社交链接/导航
- `src/content/posts/` — 博客文章（Markdown，frontmatter: title/published/description/tags/category/draft）
- `src/content/spec/about.md` — 关于页内容
- `src/assets/images/avatar.jpg` — 侧栏头像（星空柴犬吉祥物方图 1842×1842，主体居中，圆形裁切安全；中心裁切即可，无需垫边）
- `astro.config.mjs` — `site` 已配置为 https://xjtuzfw.top/

## 已知事项

- **构建 bug 修复**：`src/styles/markdown.css` 头部有一行 `@import './main.css';`，是修 Fuwari 上游 issue #528/#766 的间歇性构建失败（`link` class does not exist）。升级主题时注意保留。
- **封面对齐**：frontmatter 可选 `imagePosition`（CSS object-position，默认 `center`），同时作用于首页卡片（竖条，用水平值）和文章页横幅（扁条，用垂直值）。主体不在画面中央时用，例：`imagePosition: "75% 80%"`。
- 站名「拾光笔记」，作者署名 FreeZ。网站不放个人手机号等敏感信息（邮箱可以放）。

## 部署（已上线 2026-11-14）

- GitHub：https://github.com/1378496782/personal-website（Public，main 分支，push 即自动部署）
- Cloudflare **Workers** Git 集成（面板配置：build `pnpm run build`、deploy `npx wrangler deploy`，nodejs22+pnpm9 自动识别；仓库的 wrangler.jsonc 明确使用 dist/ 静态资源，避免部署时自动安装 Astro 服务端适配器）
- 线上地址：https://xjtuzfw.top 和 https://www.xjtuzfw.top（DNS 已迁 Cloudflare：macy/hugh.ns.cloudflare.com，自定义域 + SSL 由 CF 自动签发；workers.dev 默认域名国内被墙属正常，不影响自定义域访问）
- 发文流程：在 `src/content/posts/` 写 Markdown → git commit & push → 约 1~2 分钟自动上线

## 内容约定

- 栏目规划：复盘 / 方案 / 分享（category 字段）
- 内容比例约 7 成职业方向（Go 服务端、AI 工程化），3 成生活
- 更新节奏：每周一篇或每两周一篇，宁可慢不可断
