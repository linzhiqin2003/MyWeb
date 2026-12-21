#!/usr/bin/env python3
"""Unit and mocked-transport integration tests for myweb_blog_mcp."""

from __future__ import annotations

import asyncio
import json
import tempfile
import unittest
from pathlib import Path
from typing import Any, Dict, List

import httpx

import blog_mcp


class FakeBlogBackend:
    """In-memory mock of MyWeb's /api/chef/login/ and /api/blog/* endpoints."""

    def __init__(self) -> None:
        self.valid_token = "tok-initial"
        self.login_calls = 0
        self.posts: Dict[int, Dict[str, Any]] = {}
        self.categories: Dict[int, Dict[str, Any]] = {}
        self.tags: Dict[int, Dict[str, Any]] = {}
        self.next_post_id = 1
        self.next_cat_id = 1
        self.next_tag_id = 1
        self.expire_first_authed_call = False

    def handler(self, request: httpx.Request) -> httpx.Response:
        path = request.url.path
        method = request.method
        token = request.headers.get("X-Chef-Token", "")

        if path == "/api/chef/login/" and method == "POST":
            body = json.loads(request.content.decode())
            if body.get("username") == "chef" and body.get("password") == "secret":
                self.login_calls += 1
                self.valid_token = f"tok-{self.login_calls}"
                return httpx.Response(200, json={"success": True, "token": self.valid_token})
            return httpx.Response(401, json={"success": False, "message": "bad creds"})

        needs_auth = method != "GET" or request.url.params.get("mode") == "chef"
        if needs_auth:
            if self.expire_first_authed_call:
                self.expire_first_authed_call = False
                return httpx.Response(403, json={"detail": "token expired"})
            if token != self.valid_token:
                return httpx.Response(403, json={"detail": "forbidden"})

        if path == "/api/blog/categories/":
            if method == "GET":
                return httpx.Response(200, json=list(self.categories.values()))
            if method == "POST":
                body = json.loads(request.content.decode())
                cid = self.next_cat_id
                self.next_cat_id += 1
                cat = {
                    "id": cid,
                    "name": body["name"],
                    "slug": body["name"].lower().replace(" ", "-"),
                    "description": body.get("description", ""),
                    "order": body.get("order", 0),
                    "post_count": 0,
                }
                self.categories[cid] = cat
                return httpx.Response(201, json=cat)

        if path.startswith("/api/blog/categories/"):
            cid = int(path.rstrip("/").split("/")[-1])
            if cid not in self.categories:
                return httpx.Response(404, json={"detail": "Not found"})
            if method == "PATCH":
                body = json.loads(request.content.decode())
                self.categories[cid].update(body)
                return httpx.Response(200, json=self.categories[cid])
            if method == "DELETE":
                del self.categories[cid]
                return httpx.Response(204)

        if path == "/api/blog/tags/":
            if method == "GET":
                return httpx.Response(200, json=list(self.tags.values()))
            if method == "POST":
                body = json.loads(request.content.decode())
                tid = self.next_tag_id
                self.next_tag_id += 1
                tag = {"id": tid, "name": body["name"], "color": body.get("color", "#111111"), "post_count": 0}
                self.tags[tid] = tag
                return httpx.Response(201, json=tag)

        if path == "/api/blog/posts/upload-image/" and method == "POST":
            return httpx.Response(
                200,
                json={
                    "success": True,
                    "url": "https://www.lzqqq.org/media/blog_content/abc.png",
                    "markdown": "![image](https://www.lzqqq.org/media/blog_content/abc.png)",
                },
            )

        if path == "/api/blog/posts/":
            if method == "GET":
                return httpx.Response(200, json=list(self.posts.values()))
            if method == "POST":
                body = json.loads(request.content.decode())
                pid = self.next_post_id
                self.next_post_id += 1
                cat = self.categories.get(body.get("category_id"))
                tags = [self.tags[tid] for tid in body.get("tag_ids", []) if tid in self.tags]
                post = {
                    "id": pid,
                    "title": body["title"],
                    "slug": f"post-{pid}",
                    "summary": body.get("summary", ""),
                    "content": body["content"],
                    "cover_image": None,
                    "category": cat,
                    "tags": tags,
                    "is_published": bool(body.get("is_published", False)),
                    "is_featured": bool(body.get("is_featured", False)),
                    "reading_time": 2,
                    "view_count": 0,
                    "published_at": "2026-12-21T09:00:00Z" if body.get("is_published") else None,
                    "created_at": "2026-12-21T09:00:00Z",
                    "updated_at": "2026-12-21T09:00:00Z",
                }
                self.posts[pid] = post
                return httpx.Response(201, json=post)

        if path.startswith("/api/blog/posts/by-slug/"):
            slug = path.rstrip("/").split("/")[-1]
            for post in self.posts.values():
                if post["slug"] == slug:
                    return httpx.Response(200, json=post)
            return httpx.Response(404, json={"error": "文章不存在"})

        if path.startswith("/api/blog/posts/"):
            pid = int(path.rstrip("/").split("/")[-1])
            if pid not in self.posts:
                return httpx.Response(404, json={"detail": "Not found"})
            if method == "GET":
                return httpx.Response(200, json=self.posts[pid])
            if method == "PATCH":
                if request.headers.get("content-type", "").startswith("multipart/form-data"):
                    self.posts[pid]["cover_image"] = "https://www.lzqqq.org/media/blog/cover.png"
                else:
                    body = json.loads(request.content.decode())
                    if "category_id" in body:
                        self.posts[pid]["category"] = self.categories.get(body.pop("category_id"))
                    if "tag_ids" in body:
                        self.posts[pid]["tags"] = [
                            self.tags[tid] for tid in body.pop("tag_ids") if tid in self.tags
                        ]
                    self.posts[pid].update(body)
                return httpx.Response(200, json=self.posts[pid])
            if method == "DELETE":
                del self.posts[pid]
                return httpx.Response(204)

        return httpx.Response(404, json={"detail": f"Unhandled {method} {path}"})


class BlogMcpTests(unittest.IsolatedAsyncioTestCase):
    def setUp(self) -> None:
        self.backend = FakeBlogBackend()
        self.client = blog_mcp.BlogApiClient(
            config={
                "base_url": "https://www.lzqqq.org",
                "username": "chef",
                "password": "secret",
                "token": "",
                "env_file": "/nonexistent",
            },
            transport=httpx.MockTransport(self.backend.handler),
        )
        blog_mcp._shared_client = self.client

    async def test_full_crud_with_auto_taxonomy_and_token_retry(self) -> None:
        # Create draft post with new category_name and tag_names
        res_create = json.loads(
            await blog_mcp.blog_create_post(
                title="关于慢思考的笔记",
                content="慢下来才能看清本质。",
                category_name="随笔",
                tag_names=["哲思", "笔记"],
                is_published=False,
            )
        )
        self.assertTrue(res_create["created"])
        post_id = res_create["post"]["id"]
        self.assertEqual(res_create["post"]["category"]["name"], "随笔")
        self.assertEqual([t["name"] for t in res_create["post"]["tags"]], ["哲思", "笔记"])
        self.assertFalse(res_create["post"]["is_published"])

        # Simulate expired token on next call -> auto re-login retry
        self.backend.expire_first_authed_call = True
        res_list = json.loads(await blog_mcp.blog_list_posts(status="draft"))
        self.assertEqual(res_list["total"], 1)
        self.assertEqual(self.backend.login_calls, 2)

        # Publish and update content
        res_upd = json.loads(
            await blog_mcp.blog_update_post(post_id=post_id, is_published=True, summary="一点反思")
        )
        self.assertTrue(res_upd["updated"])
        self.assertTrue(res_upd["post"]["is_published"])
        self.assertEqual(res_upd["post"]["summary"], "一点反思")

        # Read by slug
        res_get = json.loads(await blog_mcp.blog_get_post(slug=f"post-{post_id}"))
        self.assertEqual(res_get["content"], "慢下来才能看清本质。")

        # Delete
        res_del = json.loads(await blog_mcp.blog_delete_post(post_id=post_id))
        self.assertTrue(res_del["deleted"])
        self.assertEqual(res_del["title"], "关于慢思考的笔记")

        res_after = json.loads(await blog_mcp.blog_list_posts())
        self.assertEqual(res_after["total"], 0)

    async def test_image_upload_and_cover_image(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            img = Path(td) / "sample.png"
            img.write_bytes(b"\x89PNG\r\n\x1a\n" + b"0" * 64)

            up = json.loads(await blog_mcp.blog_upload_image(file_path=str(img), alt_text="封面示意图"))
            self.assertTrue(up["uploaded"])
            self.assertIn("![封面示意图](https://www.lzqqq.org/media/blog_content/abc.png)", up["markdown"])

            created = json.loads(
                await blog_mcp.blog_create_post(
                    title="带封面的随笔",
                    content="正文内容",
                    cover_image_path=str(img),
                )
            )
            self.assertTrue(created["created"])
            self.assertTrue(created["post"]["cover_image"].endswith("cover.png"))

    async def test_env_file_parsing(self) -> None:
        with tempfile.TemporaryDirectory() as td:
            ef = Path(td) / "env"
            ef.write_text('# comment\nMYWEB_BLOG_URL="https://example.org"\nMYWEB_CHEF_USERNAME=lzq\n', encoding="utf-8")
            parsed = blog_mcp._load_env_file(ef)
            self.assertEqual(parsed["MYWEB_BLOG_URL"], "https://example.org")
            self.assertEqual(parsed["MYWEB_CHEF_USERNAME"], "lzq")


if __name__ == "__main__":
    unittest.main()
