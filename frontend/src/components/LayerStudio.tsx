'use client';

import { useState, useCallback } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Loader2, Layers, Sparkles, Download, Eye, EyeOff, RefreshCw, ImagePlus, X, FolderDown } from 'lucide-react';
import { useWorkflowStore } from '@/store/workflowStore';
import { generateSchema, renderImage } from '@/lib/api';
import { toast } from 'sonner';
import JSZip from 'jszip';

interface Layer {
    id: string;
    name: string;
    description: string;
    imageUrl: string | null;
    status: 'idle' | 'refining' | 'generating' | 'reviewing' | 'done' | 'error';
    visible: boolean;
    reviewFeedback?: string;
    reviewPassed?: boolean;
}

// Fixed 4-layer structure — roles are always the same, only content varies per figure
const FIXED_LAYERS = [
    {
        id: '1',
        name: 'Text Layer',
        role: 'ALL text in the figure: every title, subtitle, section label, axis label, annotation, number, legend text, caption, and any other written content. Nothing else.',
        excludes: 'all boxes, shapes, arrows, charts, images, backgrounds, icons, lines — anything that is not pure text',
    },
    {
        id: '2',
        name: 'Structure Layer',
        role: 'ALL flowchart boxes, panel borders, container rectangles, section dividers, dashed outlines, rounded rectangles, group boundaries, and structural shapes. No text, no charts, no arrows between boxes.',
        excludes: 'all text, all data visualizations (charts/heatmaps/graphs), all arrows/connectors, backgrounds',
    },
    {
        id: '3',
        name: 'Data & Charts Layer',
        role: 'ALL data visualizations: heatmaps, bar charts, scatter plots, box plots, violin plots, line graphs, MRI/brain images, color scale bars, statistical figures, and any image/photo content inside panels.',
        excludes: 'all text, all structural boxes/borders, all arrows, backgrounds',
    },
    {
        id: '4',
        name: 'Base Layer',
        role: 'Everything not covered by the other layers: arrows, connectors, flow indicators, icons, small symbols, color-coded badges, background fills for panels, and any remaining visual elements.',
        excludes: 'all text, all structural boxes, all charts/heatmaps/data figures',
    },
];

const LAYER_PLANNER_PROMPT = `You are analyzing an academic figure to produce precise image-generation prompts for a fixed 4-layer compositing system.

COMPOSITING: All 4 layers are stacked with multiply blend mode on a white canvas. Pure white (#FFFFFF) = transparent when composited. Each visual element must appear in EXACTLY ONE layer.

The 4 layers and their strict responsibilities are:
1. TEXT LAYER — owns: every single piece of text in the figure (titles, labels, numbers, legends, captions). Excludes: everything non-text.
2. STRUCTURE LAYER — owns: all boxes, panel borders, rectangles, dashed outlines, structural shapes. Excludes: text, charts, arrows, backgrounds.
3. DATA & CHARTS LAYER — owns: all data visualizations (heatmaps, graphs, MRI images, plots, color bars). Excludes: text, boxes, arrows.
4. BASE LAYER — owns: arrows, connectors, icons, symbols, background fills, panel colors, and anything not owned by layers 1-3.

For each layer, analyze the figure and list every specific element it must draw.{SCHEMA_CONTEXT}

Respond ONLY with a valid JSON array of exactly 4 objects:
[
  {
    "id": 1,
    "name": "Text Layer",
    "owns": ["every specific text item found in the figure, e.g. 'title: Study design', 'label: n=106', 'axis label: ICV (L)'"],
    "excludes": ["boxes", "charts", "arrows", "backgrounds", "images"],
    "description": "Draw ONLY text on pure white canvas. Include: [exhaustive list of every text item]. Pure white #FFFFFF everywhere else. No boxes, no shapes, no lines."
  },
  ...4 objects total
]`;

const LAYER_REVIEW_PROMPT = `You are a strict quality-control reviewer for composite academic figure generation. You will receive images in this order:
1. The ORIGINAL reference figure (target to reconstruct)
2. The COMPOSITE image after stacking all layers up to and including layer {LAYER_NUM} (what it looks like NOW)

Layer just added: "{LAYER_NAME}" (layer {LAYER_NUM} of {TOTAL})
Description of this layer: {DESCRIPTION}

Your job is to compare the COMPOSITE (image 2) against the ORIGINAL (image 1) and evaluate:
1. DUPLICATION: Are any elements darker/more saturated than in the original? This indicates this layer re-drew something already in the composite. This is the most critical failure.
2. FIDELITY: Does the composite faithfully match the original so far in terms of positions, colors, and content?
3. ARTIFACTS: Any ghosting, extra overlays, or unintended dark regions?
4. PROGRESS: Is the composite on track to fully reconstruct the original?

If there are duplication issues, the improved prompt MUST start with an explicit "DO NOT DRAW:" list covering all elements already visible in the previous composite.

Respond ONLY with valid JSON (no markdown):
{"passed": boolean, "feedback": "specific 1-2 sentence critique of the composite vs original", "improvedDescription": "complete rewritten layer prompt if failed, null if passed"}`;

export function LayerStudio() {
    const { logicConfig, visionConfig, generatedImage, generatedSchema } = useWorkflowStore();

    const [layers, setLayers] = useState<Layer[]>([]);
    const [phase, setPhase] = useState<'input' | 'planning' | 'edit' | 'generating' | 'done'>('input');
    const [activePreview, setActivePreview] = useState<string | null>(null);
    // Extra images the user manually uploads in addition to the workflow image
    const [extraImages, setExtraImages] = useState<string[]>([]);

    const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
        const files = Array.from(e.target.files || []);
        files.forEach(file => {
            const reader = new FileReader();
            reader.onload = (ev) => {
                const b64 = ev.target?.result as string;
                if (b64) setExtraImages(prev => [...prev, b64]);
            };
            reader.readAsDataURL(file);
        });
        e.target.value = '';
    };

    const handleDrop = (e: React.DragEvent) => {
        e.preventDefault();
        const files = Array.from(e.dataTransfer.files).filter(f => f.type.startsWith('image/'));
        files.forEach(file => {
            const reader = new FileReader();
            reader.onload = (ev) => {
                const b64 = ev.target?.result as string;
                if (b64) setExtraImages(prev => [...prev, b64]);
            };
            reader.readAsDataURL(file);
        });
    };

    const [currentLayerIndex, setCurrentLayerIndex] = useState<number>(-1);

    const updateLayer = useCallback((id: string, patch: Partial<Layer>) => {
        setLayers(prev => prev.map(l => l.id === id ? { ...l, ...patch } : l));
    }, []);

    // Phase 1: GPT-5.5 analyzes the generated figure and plans layers
    const handlePlanLayers = async () => {
        if (!generatedImage && extraImages.length === 0) { toast.error('没有可用的流程图，请先在 Step 3 生成图像'); return; }
        if (!logicConfig.apiKey) { toast.error('请先配置 Logic 模型 API Key'); return; }

        const allImages: string[] = [];
        if (generatedImage) allImages.push(generatedImage);
        allImages.push(...extraImages);

        setPhase('planning');
        try {
            const schemaContext = generatedSchema
                ? `\n\nThe figure was generated from this schema:\n${generatedSchema.slice(0, 600)}`
                : '';
            const prompt = LAYER_PLANNER_PROMPT
                .replace('{SCHEMA_CONTEXT}', schemaContext);

            const { schema } = await generateSchema(prompt, logicConfig, allImages);

            const jsonMatch = schema.match(/\[[\s\S]*\]/);
            if (!jsonMatch) throw new Error('模型未返回有效的 JSON');

            const parsed: Array<{ id: number; name: string; owns?: string[]; excludes?: string[]; description: string }> = JSON.parse(jsonMatch[0]);

            setLayers(parsed.map(l => ({
                id: String(l.id),
                name: l.name,
                // Embed owns/excludes into description for use during generation
                description: l.owns && l.excludes
                    ? `${l.description}\n\nOWNS (draw these and ONLY these): ${l.owns.join(', ')}\nEXCLUDES (NEVER draw): ${l.excludes.join(', ')}`
                    : l.description,
                imageUrl: null,
                status: 'idle',
                visible: true,
            })));
            setPhase('edit');
        } catch (e: any) {
            toast.error(`规划失败: ${e.message}`);
            setPhase('input');
        }
    };

    // GPT-5.5 dynamically refines the description for layer N based on original + composite so far
    const refineLayerDescription = async (
        layer: Layer,
        sourceImage: string | null,
        compositeImages: string[],
        completedLayerNames: string[], // names of already-completed layers
        layerNum: number,
        total: number,
    ): Promise<string> => {
        try {
            const images = [...(sourceImage ? [sourceImage] : []), ...compositeImages];
            if (images.length === 0) return layer.description;

            const hasComposite = compositeImages.length > 0;
            const alreadyDone = completedLayerNames.map((n, i) => `Layer ${i + 1} (${n})`).join(', ');

            const prompt = `You are writing an image-generation prompt for layer ${layerNum}/${total}: "${layer.name}".

Images provided:
- Image 1: ORIGINAL figure (target)
${hasComposite ? `- Image 2: CURRENT COMPOSITE — the result of stacking ${alreadyDone} so far` : ''}

Planned role: ${layer.description}

${hasComposite ? `
⚠️ ALREADY DRAWN (in the composite): Analyze Image 2 carefully. List every visual element visible in it.
These MUST NOT appear in this layer's output — they are already covered.
${completedLayerNames.includes('Text Layer') ? '⚠️ ESPECIALLY: ALL TEXT has already been drawn in Layer 1. This layer must contain ZERO text characters, letters, numbers, or symbols of any kind.' : ''}
${completedLayerNames.includes('Structure Layer') ? '⚠️ ESPECIALLY: ALL BOXES AND BORDERS have already been drawn. This layer must contain ZERO boxes, rectangles, or outlines.' : ''}
` : ''}

Write the generation prompt. It MUST follow this exact format:
"DO NOT DRAW (already completed in previous layers): [exhaustive list — be specific about text, boxes, charts, etc. already visible in composite]

DRAW ONLY (what is missing): [specific elements for this layer, with colors in hex, positions, sizes]

Technical: pure white #FFFFFF for all empty areas. No shadows. No semi-transparent pixels."

Return ONLY this prompt text. No preamble.`;

            const { schema } = await generateSchema(prompt, logicConfig, images);
            return schema.trim() || layer.description;
        } catch {
            return layer.description;
        }
    };

    // GPT-5.5 review: sends [original, ...prevLayers, newLayer] + criteria
    const reviewLayerWithGPT = async (
        layer: Layer,
        imageUrl: string,
        sourceImage: string | null,
        prevImageUrls: string[],
        layerNum: number,
        total: number,
    ): Promise<{ passed: boolean; feedback: string; improvedDescription: string | null }> => {
        try {
            const reviewImages = [
                ...(sourceImage ? [sourceImage] : []),
                ...prevImageUrls,
                imageUrl,
            ];
            const prompt = LAYER_REVIEW_PROMPT
                .replace('{LAYER_NAME}', layer.name)
                .replace('{LAYER_NUM}', String(layerNum))
                .replace('{TOTAL}', String(total))
                .replace('{DESCRIPTION}', layer.description);

            const { schema } = await generateSchema(prompt, logicConfig, reviewImages);
            const jsonMatch = schema.match(/\{[\s\S]*\}/);
            if (jsonMatch) return JSON.parse(jsonMatch[0]);
        } catch {}
        return { passed: true, feedback: '', improvedDescription: null };
    };

    // Phase 2: Sequential generation — each layer uses original + individual prev layers + composite
    const handleGenerateLayers = async () => {
        if (!visionConfig.apiKey) { toast.error('请先配置 Vision 模型 API Key'); return; }

        const sourceImage = extraImages.length > 0 ? extraImages[0] : generatedImage;
        // Store individual layer images AND their names for explicit reference
        const completedLayers: Array<{ name: string; url: string }> = [];

        setPhase('generating');
        setCurrentLayerIndex(0);
        setLayers(prev => prev.map(l => ({ ...l, status: 'idle', imageUrl: null, reviewFeedback: undefined })));

        const currentLayers = [...layers]; // snapshot

        for (let i = 0; i < currentLayers.length; i++) {
            const layer = currentLayers[i];
            setCurrentLayerIndex(i);

            const composite = completedLayers.length > 0
                ? await compositeLayersToImage(completedLayers.map(l => l.url))
                : null;

            // refs for image generation: [original, each individual prev layer image]
            // Passing individual layers (not just composite) lets the model see exactly what each layer drew
            const genRefs: string[] = [
                ...(sourceImage ? [sourceImage] : []),
                ...completedLayers.map(l => l.url),
            ];

            // refs for refine/review: [original, composite]
            const reviewRefs: string[] = [
                ...(sourceImage ? [sourceImage] : []),
                ...(composite ? [composite] : []),
            ];

            // ── Refine description: GPT-5.5 sees original + composite, writes exclusion-first prompt ──
            updateLayer(layer.id, { status: 'refining' });
            const refinedDesc = await refineLayerDescription(
                layer, sourceImage, composite ? [composite] : [],
                completedLayers.map(l => l.name), i + 1, currentLayers.length
            );
            if (refinedDesc !== layer.description) {
                updateLayer(layer.id, { description: refinedDesc });
                currentLayers[i] = { ...layer, description: refinedDesc };
            }

            // ── Generate: image model sees original + each individual prev layer ──
            updateLayer(layer.id, { status: 'generating', imageUrl: null });
            let imageUrl: string;
            try {
                const result = await renderImage(currentLayers[i].description, visionConfig, genRefs.length > 0 ? genRefs : undefined);
                imageUrl = result.imageUrl!;
            } catch (e: any) {
                updateLayer(layer.id, { status: 'error' });
                toast.error(`图层 ${layer.name} 生成失败，跳过`);
                continue;
            }

            // ── Review: GPT-5.5 compares new composite vs original ──
            updateLayer(layer.id, { status: 'reviewing', imageUrl });
            const newComposite = await compositeLayersToImage([...completedLayers.map(l => l.url), imageUrl]);
            const review = await reviewLayerWithGPT(layer, newComposite, sourceImage, composite ? [composite] : [], i + 1, currentLayers.length);

            if (!review.passed && review.improvedDescription) {
                toast.info(`图层 ${layer.name} 审查未通过，正在优化重新生成…`);
                updateLayer(layer.id, { description: review.improvedDescription });
                try {
                    const retry = await renderImage(review.improvedDescription, visionConfig, genRefs.length > 0 ? genRefs : undefined);
                    if (retry.imageUrl) imageUrl = retry.imageUrl;
                } catch {}
            }

            updateLayer(layer.id, {
                status: 'done',
                imageUrl,
                reviewFeedback: review.feedback || undefined,
                reviewPassed: review.passed,
            });

            completedLayers.push({ name: layer.name, url: imageUrl });
        }

        setCurrentLayerIndex(-1);
        setPhase('done');
        toast.success('所有图层生成完成！');
    };

    const handleRegenerateLayer = async (layerId: string) => {
        const layer = layers.find(l => l.id === layerId);
        if (!layer) return;

        const sourceImage = extraImages.length > 0 ? extraImages[0] : generatedImage;
        // Use all other completed layers as refs
        const prevUrls = layers
            .filter(l => l.id !== layerId && l.status === 'done' && l.imageUrl)
            .map(l => l.imageUrl!);
        const refs: string[] = [...(sourceImage ? [sourceImage] : []), ...prevUrls];

        updateLayer(layerId, { status: 'generating', imageUrl: null });
        try {
            const result = await renderImage(layer.description, visionConfig, refs.length > 0 ? refs : undefined);
            updateLayer(layerId, { status: 'reviewing', imageUrl: result.imageUrl });

            const review = await reviewLayerWithGPT(layer, result.imageUrl!, sourceImage, prevUrls, 1, 1);
            let finalUrl = result.imageUrl!;
            if (!review.passed && review.improvedDescription) {
                updateLayer(layerId, { description: review.improvedDescription });
                const retry = await renderImage(review.improvedDescription, visionConfig, refs.length > 0 ? refs : undefined);
                if (retry.imageUrl) finalUrl = retry.imageUrl;
            }
            updateLayer(layerId, { status: 'done', imageUrl: finalUrl, reviewFeedback: review.feedback || undefined, reviewPassed: review.passed });
        } catch (e: any) {
            updateLayer(layerId, { status: 'error' });
            toast.error(`图层 ${layer.name} 生成失败`);
        }
    };

    // Composite accumulated layer images into one using multiply blend mode on white canvas
    const compositeLayersToImage = (imageUrls: string[]): Promise<string> =>
        new Promise((resolve) => {
            if (imageUrls.length === 0) { resolve(''); return; }
            const img0 = new Image();
            img0.crossOrigin = 'anonymous';
            img0.onload = () => {
                const canvas = document.createElement('canvas');
                canvas.width = img0.width;
                canvas.height = img0.height;
                const ctx = canvas.getContext('2d')!;
                // White base
                ctx.fillStyle = '#FFFFFF';
                ctx.fillRect(0, 0, canvas.width, canvas.height);
                const drawNext = (index: number) => {
                    if (index >= imageUrls.length) {
                        resolve(canvas.toDataURL('image/jpeg', 0.92));
                        return;
                    }
                    const img = new Image();
                    img.crossOrigin = 'anonymous';
                    img.onload = () => {
                        ctx.globalCompositeOperation = index === 0 ? 'source-over' : 'multiply';
                        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                        drawNext(index + 1);
                    };
                    img.onerror = () => drawNext(index + 1);
                    img.src = imageUrls[index];
                };
                drawNext(0);
            };
            img0.onerror = () => resolve('');
            img0.src = imageUrls[0];
        });

    // Remove near-white pixels → transparent PNG via canvas
    const removeWhiteBg = (imageUrl: string, threshold = 230): Promise<string> =>
        new Promise((resolve) => {
            const img = new Image();
            img.crossOrigin = 'anonymous';
            img.onload = () => {
                const canvas = document.createElement('canvas');
                canvas.width = img.width;
                canvas.height = img.height;
                const ctx = canvas.getContext('2d')!;
                ctx.drawImage(img, 0, 0);
                const d = ctx.getImageData(0, 0, canvas.width, canvas.height);
                for (let i = 0; i < d.data.length; i += 4) {
                    const r = d.data[i], g = d.data[i + 1], b = d.data[i + 2];
                    if (r >= threshold && g >= threshold && b >= threshold) {
                        d.data[i + 3] = 0;
                    }
                }
                ctx.putImageData(d, 0, 0);
                resolve(canvas.toDataURL('image/png'));
            };
            img.src = imageUrl;
        });

    const downloadLayer = async (layer: Layer) => {
        if (!layer.imageUrl) return;
        const transparent = await removeWhiteBg(layer.imageUrl);
        const a = document.createElement('a');
        a.href = transparent;
        a.download = `${String(layer.id).padStart(2, '0')}_${layer.name}.png`;
        a.click();
    };

    const downloadAllLayers = async () => {
        const doneLayers = layers.filter(l => l.status === 'done' && l.imageUrl);
        if (doneLayers.length === 0) { toast.error('没有可下载的图层'); return; }
        toast.info('正在打包图层…');
        const zip = new JSZip();
        await Promise.all(doneLayers.map(async (layer, i) => {
            const transparent = await removeWhiteBg(layer.imageUrl!);
            const base64 = transparent.split(',')[1];
            zip.file(`${String(i + 1).padStart(2, '0')}_${layer.name}.png`, base64, { base64: true });
        }));
        const blob = await zip.generateAsync({ type: 'blob' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = 'layers.zip';
        a.click();
        URL.revokeObjectURL(a.href);
        toast.success('打包完成！');
    };

    const visibleLayers = layers.filter(l => l.visible && l.imageUrl);

    return (
        <div className="text-slate-200">
            <div className="max-w-7xl mx-auto px-0 py-0">
                <AnimatePresence mode="wait">

                    {/* ── Phase: Input ── */}
                    {phase === 'input' && (
                        <motion.div key="input" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}
                            className="max-w-2xl mx-auto space-y-6">
                            <div className="text-center mb-8">
                                <h1 className="text-4xl text-white mb-2" style={{ fontFamily: "'Instrument Serif', serif" }}>
                                    Layer <em>Studio</em>
                                </h1>
                                <p className="text-white/40 text-sm">GPT-5.5 分析流程图 → 拆解为独立图层 → 并行生成</p>
                            </div>

                            {/* Source image — shows workflow generated image or upload */}
                            <div className="space-y-2">
                                <label className="text-sm text-white/60">
                                    源图像
                                    {generatedImage && <span className="text-white/30 ml-2">（来自 Step 3）</span>}
                                </label>
                                {generatedImage ? (
                                    <div className="relative rounded-xl overflow-hidden border border-white/10 group">
                                        <img src={generatedImage} alt="Generated figure" className="w-full object-contain max-h-72" />
                                        <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                                            <label className="cursor-pointer flex items-center gap-2 bg-white/10 backdrop-blur-sm rounded-lg px-4 py-2 text-sm text-white border border-white/20 hover:bg-white/20 transition-colors">
                                                <ImagePlus className="w-4 h-4" />
                                                换一张图
                                                <input type="file" accept="image/*" className="hidden" onChange={(e) => {
                                                    const file = e.target.files?.[0];
                                                    if (!file) return;
                                                    const reader = new FileReader();
                                                    reader.onload = ev => {
                                                        const b64 = ev.target?.result as string;
                                                        if (b64) setExtraImages([b64]);
                                                    };
                                                    reader.readAsDataURL(file);
                                                    e.target.value = '';
                                                }} />
                                            </label>
                                        </div>
                                    </div>
                                ) : (
                                    <div
                                        onDragOver={e => e.preventDefault()}
                                        onDrop={handleDrop}
                                        className="border border-dashed border-white/15 rounded-xl hover:border-white/30 transition-colors"
                                    >
                                        {extraImages.length === 0 ? (
                                            <label className="flex flex-col items-center justify-center gap-2 cursor-pointer py-10">
                                                <ImagePlus className="w-8 h-8 text-white/30" />
                                                <span className="text-sm text-white/40">上传流程图 / 架构图</span>
                                                <span className="text-xs text-white/20">或先在 Step 3 生成图像</span>
                                                <input type="file" accept="image/*" className="hidden" onChange={handleImageUpload} />
                                            </label>
                                        ) : (
                                            <div className="relative rounded-xl overflow-hidden group">
                                                <img src={extraImages[0]} alt="Uploaded figure" className="w-full object-contain max-h-72" />
                                                <button
                                                    onClick={() => setExtraImages([])}
                                                    className="absolute top-2 right-2 w-7 h-7 bg-black/70 border border-white/20 rounded-full flex items-center justify-center hover:bg-black transition-colors"
                                                >
                                                    <X className="w-3.5 h-3.5 text-white/70" />
                                                </button>
                                            </div>
                                        )}
                                    </div>
                                )}
                            </div>

                            {/* Fixed 4-layer info */}
                            <div className="space-y-2">
                                <label className="text-sm text-white/60">固定 4 层结构</label>
                                <div className="grid grid-cols-2 gap-2">
                                    {[
                                        { n: 1, label: '文字层', desc: '所有文字、标题、标注' },
                                        { n: 2, label: '结构层', desc: '流程图框、边框、形状' },
                                        { n: 3, label: '数据层', desc: '热力图、图表、图像' },
                                        { n: 4, label: '托底层', desc: '箭头、图标、背景填充' },
                                    ].map(l => (
                                        <div key={l.n} className="flex items-center gap-3 bg-white/5 rounded-xl px-4 py-3 border border-white/10">
                                            <span className="w-7 h-7 rounded-full bg-indigo-600/40 text-indigo-300 text-xs flex items-center justify-center font-bold shrink-0">{l.n}</span>
                                            <div>
                                                <p className="text-sm text-white font-medium">{l.label}</p>
                                                <p className="text-xs text-white/40">{l.desc}</p>
                                            </div>
                                        </div>
                                    ))}
                                </div>
                            </div>

                            <button
                                onClick={handlePlanLayers}
                                className="w-full bg-indigo-600 hover:bg-indigo-700 text-white rounded-xl py-4 font-medium flex items-center justify-center gap-2 transition-colors"
                            >
                                <Sparkles className="w-4 h-4" />
                                分析图像，规划 4 个图层内容
                            </button>
                        </motion.div>
                    )}

                    {/* ── Phase: Planning ── */}
                    {phase === 'planning' && (
                        <motion.div key="planning" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
                            className="flex flex-col items-center justify-center min-h-[60vh] gap-4">
                            <Loader2 className="w-8 h-8 animate-spin text-indigo-400" />
                            <p className="text-white/60">GPT-5.5 正在分析图像，规划 4 层内容…</p>
                        </motion.div>
                    )}

                    {/* ── Phase: Edit + Generate ── */}
                    {(phase === 'edit' || phase === 'generating' || phase === 'done') && (
                        <motion.div key="edit" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }}>
                            <div className="flex items-center justify-between mb-6">
                                <div>
                                    <h2 className="text-xl font-semibold text-white">4 层结构</h2>
                                    {phase === 'generating' && currentLayerIndex >= 0 ? (
                                        <p className="text-sm text-amber-400/70 mt-0.5">
                                            顺序生成中：第 {currentLayerIndex + 1} / {layers.length} 层
                                            &nbsp;·&nbsp;优化提示词 → 生成 → GPT-5.5 审查
                                        </p>
                                    ) : (
                                        <p className="text-sm text-white/40 mt-0.5">每层顺序生成，GPT-5.5 动态优化提示词并审查</p>
                                    )}
                                </div>
                                <div className="flex gap-3">
                                    <button
                                        onClick={() => { setPhase('input'); setLayers([]); }}
                                        className="px-4 py-2 text-sm text-white/50 hover:text-white border border-white/10 hover:border-white/30 rounded-lg transition-all"
                                    >
                                        重新规划
                                    </button>
                                    <button
                                        onClick={handleGenerateLayers}
                                        disabled={phase === 'generating'}
                                        className="px-5 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white rounded-lg text-sm font-medium flex items-center gap-2 transition-colors"
                                    >
                                        {phase === 'generating' ? (
                                            <><Loader2 className="w-4 h-4 animate-spin" /> 生成中…</>
                                        ) : (
                                            <><Sparkles className="w-4 h-4" /> 并行生成所有图层</>
                                        )}
                                    </button>
                                    {phase === 'done' && (
                                        <button
                                            onClick={downloadAllLayers}
                                            className="px-5 py-2 bg-white/10 hover:bg-white/20 text-white rounded-lg text-sm font-medium flex items-center gap-2 transition-colors border border-white/20"
                                        >
                                            <FolderDown className="w-4 h-4" />
                                            下载全部图层 (.zip)
                                        </button>
                                    )}
                                </div>
                            </div>

                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-8">
                                {layers.map((layer, i) => (
                                    <motion.div
                                        key={layer.id}
                                        initial={{ opacity: 0, y: 10 }}
                                        animate={{ opacity: 1, y: 0 }}
                                        transition={{ delay: i * 0.05 }}
                                        className="bg-white/5 border border-white/10 rounded-xl overflow-hidden"
                                    >
                                        {/* Layer header */}
                                        <div className="flex items-center justify-between px-4 py-3 border-b border-white/10">
                                            <div className="flex items-center gap-2">
                                                <span className="w-6 h-6 rounded-full bg-indigo-600/30 text-indigo-400 text-xs flex items-center justify-center font-bold">
                                                    {i + 1}
                                                </span>
                                                <input
                                                    value={layer.name}
                                                    onChange={e => updateLayer(layer.id, { name: e.target.value })}
                                                    className="bg-transparent text-sm font-medium text-white focus:outline-none"
                                                />
                                            </div>
                                            <div className="flex items-center gap-1">
                                                <button onClick={() => updateLayer(layer.id, { visible: !layer.visible })}
                                                    className="p-1.5 text-white/40 hover:text-white rounded-lg hover:bg-white/10">
                                                    {layer.visible ? <Eye className="w-3.5 h-3.5" /> : <EyeOff className="w-3.5 h-3.5" />}
                                                </button>
                                                {layer.status === 'done' && (
                                                    <>
                                                        <button onClick={() => handleRegenerateLayer(layer.id)}
                                                            className="p-1.5 text-white/40 hover:text-white rounded-lg hover:bg-white/10">
                                                            <RefreshCw className="w-3.5 h-3.5" />
                                                        </button>
                                                        <button onClick={() => downloadLayer(layer)}
                                                            className="p-1.5 text-white/40 hover:text-white rounded-lg hover:bg-white/10">
                                                            <Download className="w-3.5 h-3.5" />
                                                        </button>
                                                    </>
                                                )}
                                            </div>
                                        </div>

                                        {/* Description editor */}
                                        <div className="px-4 py-3">
                                            <textarea
                                                value={layer.description}
                                                onChange={e => updateLayer(layer.id, { description: e.target.value })}
                                                rows={3}
                                                disabled={phase === 'generating'}
                                                className="w-full bg-transparent text-xs text-white/60 focus:outline-none resize-none leading-relaxed"
                                            />
                                        </div>

                                        {/* Image preview */}
                                        <div className="relative aspect-video bg-black/40">
                                            {layer.status === 'refining' && (
                                                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2">
                                                    <Loader2 className="w-6 h-6 animate-spin text-amber-400" />
                                                    <span className="text-xs text-amber-400/70">GPT-5.5 优化提示词…</span>
                                                </div>
                                            )}
                                            {layer.status === 'generating' && (
                                                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2">
                                                    <Loader2 className="w-6 h-6 animate-spin text-indigo-400" />
                                                    <span className="text-xs text-indigo-400/70">生成中…</span>
                                                </div>
                                            )}
                                            {layer.status === 'reviewing' && layer.imageUrl && (
                                                <>
                                                    <img src={layer.imageUrl} alt={layer.name} className="w-full h-full object-cover opacity-60" />
                                                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-black/40">
                                                        <Loader2 className="w-6 h-6 animate-spin text-green-400" />
                                                        <span className="text-xs text-green-400/70">GPT-5.5 审查中…</span>
                                                    </div>
                                                </>
                                            )}
                                            {layer.status === 'error' && (
                                                <div className="absolute inset-0 flex flex-col items-center justify-center gap-2">
                                                    <span className="text-red-400 text-sm">生成失败</span>
                                                    <button onClick={() => handleRegenerateLayer(layer.id)}
                                                        className="text-xs text-white/40 hover:text-white underline">重试</button>
                                                </div>
                                            )}
                                            {layer.imageUrl && (
                                                <img
                                                    src={layer.imageUrl}
                                                    alt={layer.name}
                                                    className="w-full h-full object-cover cursor-pointer"
                                                    onClick={() => setActivePreview(layer.imageUrl)}
                                                />
                                            )}
                                            {layer.status === 'idle' && !layer.imageUrl && (
                                                <div className="absolute inset-0 flex items-center justify-center">
                                                    <span className="text-white/20 text-sm">待生成</span>
                                                </div>
                                            )}
                                        </div>
                                        {/* Review feedback */}
                                        {layer.reviewFeedback && (
                                            <div className={`px-4 py-2 text-xs border-t ${layer.reviewPassed ? 'border-green-500/20 text-green-400/60' : 'border-amber-500/20 text-amber-400/70'}`}>
                                                {layer.reviewPassed ? '✓' : '↻'} {layer.reviewFeedback}
                                            </div>
                                        )}
                                    </motion.div>
                                ))}
                            </div>

                            {/* Composite preview */}
                            {visibleLayers.length > 0 && (
                                <div className="mt-4">
                                    <h3 className="text-sm text-white/50 mb-3 flex items-center gap-2">
                                        <Layers className="w-4 h-4" />
                                        叠加预览（{visibleLayers.length} 层可见）
                                    </h3>
                                    <div className="relative aspect-video w-full max-w-3xl mx-auto rounded-xl overflow-hidden bg-white border border-white/10">
                                        {visibleLayers.map((layer, i) => (
                                            <img
                                                key={layer.id}
                                                src={layer.imageUrl!}
                                                alt={layer.name}
                                                className="absolute inset-0 w-full h-full object-cover"
                                                style={{ mixBlendMode: 'multiply' }}
                                            />
                                        ))}
                                    </div>
                                </div>
                            )}
                        </motion.div>
                    )}
                </AnimatePresence>
            </div>

            {/* Lightbox */}
            <AnimatePresence>
                {activePreview && (
                    <motion.div
                        initial={{ opacity: 0 }}
                        animate={{ opacity: 1 }}
                        exit={{ opacity: 0 }}
                        className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
                        onClick={() => setActivePreview(null)}
                    >
                        <img src={activePreview} alt="preview" className="max-w-full max-h-full rounded-lg object-contain" />
                    </motion.div>
                )}
            </AnimatePresence>
        </div>
    );
}
