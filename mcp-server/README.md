# MyWeb Blog MCP (`myweb_blog_mcp`)

本地 stdio MCP 服务，供 Antigravity / Claude Code / Codex 直接对 `www.lzqqq.org` 博客进行文章、分类、标签与图片的全量增删改查。

## 工具列表

| 工具 | 作用 |
|---|---|
| `blog_list_posts` | 列出文章（支持草稿/已发布/分类/标签/关键词/分页，不含大段正文） |
| `blog_get_post` | 按 `post_id` 或 `slug` 读取文章完整 Markdown 内容（不增加公开阅读量） |
| `blog_create_post` | 新建文章（默认存草稿；支持按 `category_name` / `tag_names` 自动创建分类与标签，并支持上传封面图） |
| `blog_update_post` | 按 `post_id` 局部更新标题、正文、摘要、分类、标签、发布/精选状态与封面图 |
| `blog_delete_post` | 按 `post_id` 删除文章 |
| `blog_upload_image` | 上传本地图片（≤5MB）并返回托管 URL 与 Markdown 引用 |
| `blog_list_categories` / `blog_manage_category` | 查询、创建、更新、删除分类 |
| `blog_list_tags` / `blog_manage_tag` | 查询、创建、更新、删除标签 |

## 凭据配置

默认读取 `~/.config/myweb-blog-mcp/env`（权限 `chmod 600`，不进仓库），也可通过环境变量覆盖：

```bash
MYWEB_BLOG_URL=https://www.lzqqq.org
MYWEB_CHEF_USERNAME=...
MYWEB_CHEF_PASSWORD=...
```

自检配置：

```bash
python3 /Users/linzhiqin/Codespace/MyProject/MyWeb/mcp-server/blog_mcp.py --check
```
