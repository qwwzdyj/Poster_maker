<div align="center">

# Poster Maker

**AI 驱动的学术海报 & 流程图生成工具**

[![Next.js](https://img.shields.io/badge/Next.js-16-black?logo=next.js)](https://nextjs.org/)
[![TypeScript](https://img.shields.io/badge/TypeScript-5-blue?logo=typescript)](https://typescriptlang.org/)
[![License](https://img.shields.io/badge/License-MIT-green)](./LICENSE)

[English](#english) | 简体中文

</div>

---

## ✨ 功能特点

- 📄 **Step 1 · 架构师** — 输入论文摘要或上传 PDF，GPT-5.5 自动生成结构化视觉蓝图（Visual Schema）
- 🔍 **Step 2 · 审阅** — 编辑优化 Schema，支持上传参考图片指导生成风格
- 🖼️ **Step 3 · 渲染器** — Gemini 3.1 Flash Image Preview 生成 4K 学术图表，直接从浏览器调用，无超时限制
- 🎨 **Step 4 · Layer Studio** — 将生成的流程图拆解为 4 个独立图层，顺序生成 + GPT-5.5 实时审查，导出透明 PNG / ZIP

## 🎨 Layer Studio 分层逻辑

| 层 | 名称 | 内容 |
|:---:|---|---|
| 1 | 文字层 | 所有文字、标题、标注、数字、图例文字 |
| 2 | 结构层 | 流程图框、面板边框、矩形、虚线轮廓 |
| 3 | 数据层 | 热力图、图表、散点图、MRI 图像、色标 |
| 4 | 托底层 | 箭头、连接线、图标、背景填充、其余内容 |

每层生成时：
1. GPT-5.5 分析叠合图，写 `DO NOT DRAW / DRAW ONLY` 格式的精准提示词
2. Gemini 以 [原图 + 前序各层] 为垫图生成本层
3. GPT-5.5 审查新叠合图 vs 原图，不合格自动重生成
4. 生成完成后一键下载全部图层（透明 PNG · ZIP）

## 🤖 模型配置

| 模型类型 | 用途 | 默认配置 |
|---|---|---|
| **逻辑模型** | Schema 生成 / 图层规划 / 审查 | `gpt-5.5` via `yunwu.ai` |
| **视觉模型** | 4K 图像生成 | `gemini-3.1-flash-image-preview` via `yunwu.ai` |

> 支持任意 OpenAI 兼容接口，BYOK 模式，API Key 仅存于本地浏览器。

## 🚀 本地开发

```bash
git clone https://github.com/qwwzdyj/Poster_maker.git
cd Poster_maker/frontend
npm install
npm run dev
```

访问 http://localhost:3000

## 🌐 部署

> 部署时 Root Directory 设为 `frontend`

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/qwwzdyj/Poster_maker)

## 🛠️ 技术栈

![Next.js](https://img.shields.io/badge/Next.js-black?style=flat-square&logo=next.js)
![React](https://img.shields.io/badge/React-61DAFB?style=flat-square&logo=react&logoColor=black)
![TypeScript](https://img.shields.io/badge/TypeScript-3178C6?style=flat-square&logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind-06B6D4?style=flat-square&logo=tailwindcss&logoColor=white)
![Zustand](https://img.shields.io/badge/Zustand-brown?style=flat-square)
![Framer Motion](https://img.shields.io/badge/Framer_Motion-black?style=flat-square&logo=framer)

## 📄 License

[MIT](./LICENSE)

---

<a name="english"></a>

<div align="center">

# Poster Maker

**AI-powered academic poster & diagram generation tool**

[简体中文](#) | English

</div>

---

## ✨ Features

- 📄 **Step 1 · Architect** — Paste paper abstract or upload PDF; GPT-5.5 generates a structured Visual Schema
- 🔍 **Step 2 · Review** — Edit and refine the schema; upload reference images for style guidance
- 🖼️ **Step 3 · Renderer** — Gemini 3.1 Flash Image Preview generates 4K academic figures, called directly from the browser (no timeout)
- 🎨 **Step 4 · Layer Studio** — Decompose the figure into 4 compositable layers with sequential generation, GPT-5.5 QA review, and transparent PNG export

## 🎨 Layer Studio — Fixed 4-Layer Structure

| # | Name | Owns |
|:---:|---|---|
| 1 | Text Layer | Every piece of text: titles, labels, numbers, legends |
| 2 | Structure Layer | All boxes, panel borders, dashed outlines, containers |
| 3 | Data & Charts Layer | Heatmaps, graphs, scatter plots, MRI images, color bars |
| 4 | Base Layer | Arrows, connectors, icons, backgrounds, everything else |

Per-layer generation pipeline:
1. GPT-5.5 analyzes the current composite → writes a `DO NOT DRAW / DRAW ONLY` prompt
2. Gemini generates the layer using [original + individual previous layers] as references
3. GPT-5.5 reviews the new composite against the original; auto-regenerates on failure
4. Download all layers as transparent PNGs bundled in a ZIP

## 🤖 Model Configuration

| Type | Purpose | Default |
|---|---|---|
| **Logic Model** | Schema generation, layer planning, QA review | `gpt-5.5` via `yunwu.ai` |
| **Vision Model** | 4K image generation | `gemini-3.1-flash-image-preview` via `yunwu.ai` |

> Any OpenAI-compatible endpoint works. BYOK — keys stored locally in the browser only.

## 🚀 Local Development

```bash
git clone https://github.com/qwwzdyj/Poster_maker.git
cd Poster_maker/frontend
npm install
npm run dev
```

Open http://localhost:3000

## 🌐 Deploy

> Set Root Directory to `frontend` on Vercel

[![Deploy with Vercel](https://vercel.com/button)](https://vercel.com/new/clone?repository-url=https://github.com/qwwzdyj/Poster_maker)

## 📄 License

[MIT](./LICENSE)
