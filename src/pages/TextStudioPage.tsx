import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowLeft,
  CheckCircle2,
  Copy,
  Download,
  Image as ImageIcon,
  Plus,
  Save,
  Trash2,
  Upload,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { PhotoItem, TextLayer, TextStylePreset } from "../types/studio";
import { FONT_OPTIONS, renderTextStudioComposite } from "../utils/imageEditor";
import { readFileAsDataUrl, triggerDownload } from "../utils/storage";

interface TextStudioPageProps {
  photos: PhotoItem[];
  initialPhoto: PhotoItem | null;
  onSaveToPhotoHall: (photo: PhotoItem) => Promise<void>;
  onBackHome: () => void;
}

const STYLE_PRESETS: { id: TextStylePreset; label: string }[] = [
  { id: "clean", label: "Clean" },
  { id: "shadow", label: "Drop Shadow" },
  { id: "neon", label: "Neon Glow" },
  { id: "outline", label: "Outline" },
  { id: "pill-box", label: "Caption Box" },
  { id: "block-3d", label: "3D Block" },
  { id: "gradient", label: "Gradient" },
  { id: "quote-bar", label: "Quote Bar" },
];

const COLOR_SWATCHES = [
  "#FFFFFF",
  "#111113",
  "#FBBF24",
  "#F97316",
  "#EF4444",
  "#EC4899",
  "#3B82F6",
  "#10B981",
  "#E7E5E4",
];

const STUDIO_BACKDROPS: { id: string; label: string; colors: [string, string] }[] = [
  { id: "obsidian", label: "Obsidian Dark", colors: ["#09090B", "#27272A"] },
  { id: "travertine", label: "Warm Paper", colors: ["#F5F5F0", "#E7E5E4"] },
  { id: "sunset", label: "Sunset Amber", colors: ["#7C2D12", "#F59E0B"] },
  { id: "cobalt", label: "Deep Cobalt", colors: ["#0F172A", "#2563EB"] },
];

function createDefaultLayer(index = 1): TextLayer {
  return {
    id: `layer-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    text: index === 1 ? "မင်္ဂလာပါ · Lumina" : "New Caption",
    x: 50,
    y: index === 1 ? 50 : 72,
    fontSize: 64,
    fontFamily: FONT_OPTIONS[0].family,
    fontWeight: "700",
    color: "#FFFFFF",
    accentColor: "#F59E0B",
    bgColor: "#111113",
    stylePreset: "shadow",
    align: "center",
    rotation: 0,
    letterSpacing: 0,
    opacity: 1,
  };
}

export function TextStudioPage({
  photos,
  initialPhoto,
  onSaveToPhotoHall,
  onBackHome,
}: TextStudioPageProps) {
  const [bgMode, setBgMode] = useState<"image" | "gradient">("image");
  const [selectedSrc, setSelectedSrc] = useState<string>(
    initialPhoto?.dataUrl || photos[0]?.dataUrl || ""
  );
  const [selectedTitle, setSelectedTitle] = useState<string>(
    initialPhoto?.title || photos[0]?.title || "Text Artwork"
  );
  const [selectedBackdrop, setSelectedBackdrop] = useState(STUDIO_BACKDROPS[0]);

  const [layers, setLayers] = useState<TextLayer[]>(() => [createDefaultLayer(1)]);
  const [activeLayerId, setActiveLayerId] = useState<string>(() => "");
  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState(false);

  const stageRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const draggingRef = useRef<{
    layerId: string;
    startClientX: number;
    startClientY: number;
    startX: number;
    startY: number;
  } | null>(null);

  useEffect(() => {
    if (!activeLayerId && layers.length > 0) {
      setActiveLayerId(layers[0].id);
    }
  }, [layers, activeLayerId]);

  useEffect(() => {
    if (initialPhoto) {
      setBgMode("image");
      setSelectedSrc(initialPhoto.dataUrl);
      setSelectedTitle(initialPhoto.title);
    }
  }, [initialPhoto]);

  useEffect(() => {
    if (!selectedSrc && photos[0]) {
      setSelectedSrc(photos[0].dataUrl);
      setSelectedTitle(photos[0].title);
    }
  }, [photos, selectedSrc]);

  const activeLayer = layers.find((l) => l.id === activeLayerId) || layers[0] || null;

  const updateActiveLayer = (patch: Partial<TextLayer>) => {
    if (!activeLayer) return;
    setSavedNotice(false);
    setLayers((prev) =>
      prev.map((l) => (l.id === activeLayer.id ? { ...l, ...patch } : l))
    );
  };

  const handleAddLayer = () => {
    const next = createDefaultLayer(layers.length + 1);
    setLayers((prev) => [...prev, next]);
    setActiveLayerId(next.id);
    setSavedNotice(false);
  };

  const handleDuplicateLayer = () => {
    if (!activeLayer) return;
    const copy: TextLayer = {
      ...activeLayer,
      id: `layer-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      x: Math.min(90, activeLayer.x + 4),
      y: Math.min(90, activeLayer.y + 6),
    };
    setLayers((prev) => [...prev, copy]);
    setActiveLayerId(copy.id);
    setSavedNotice(false);
  };

  const handleDeleteLayer = (id: string) => {
    setLayers((prev) => {
      const next = prev.filter((l) => l.id !== id);
      if (activeLayerId === id) {
        setActiveLayerId(next[0]?.id || "");
      }
      return next;
    });
    setSavedNotice(false);
  };

  const handleUploadBg = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const { dataUrl } = await readFileAsDataUrl(file);
    setBgMode("image");
    setSelectedSrc(dataUrl);
    setSelectedTitle(file.name.replace(/\.[^.]+$/, "") || "Text Design");
    setSavedNotice(false);
    e.target.value = "";
  };

  const handlePointerDown = (
    e: React.PointerEvent<HTMLDivElement>,
    layer: TextLayer
  ) => {
    e.stopPropagation();
    e.currentTarget.setPointerCapture(e.pointerId);
    setActiveLayerId(layer.id);
    draggingRef.current = {
      layerId: layer.id,
      startClientX: e.clientX,
      startClientY: e.clientY,
      startX: layer.x,
      startY: layer.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = draggingRef.current;
    const stage = stageRef.current;
    if (!drag || !stage) return;

    const rect = stage.getBoundingClientRect();
    const dxPct = ((e.clientX - drag.startClientX) / Math.max(1, rect.width)) * 100;
    const dyPct = ((e.clientY - drag.startClientY) / Math.max(1, rect.height)) * 100;

    let nx = Math.max(5, Math.min(95, drag.startX + dxPct));
    let ny = Math.max(5, Math.min(95, drag.startY + dyPct));

    // Gentle snap to center
    if (Math.abs(nx - 50) < 2) nx = 50;
    if (Math.abs(ny - 50) < 2) ny = 50;

    setLayers((prev) =>
      prev.map((l) => (l.id === drag.layerId ? { ...l, x: nx, y: ny } : l))
    );
  };

  const handlePointerUp = () => {
    draggingRef.current = null;
  };

  const exportComposite = async (saveToHall: boolean) => {
    setSaving(true);
    try {
      const bgSource =
        bgMode === "image" && selectedSrc
          ? ({ type: "image", src: selectedSrc } as const)
          : ({
              type: "gradient",
              css: "",
              colors: selectedBackdrop.colors,
            } as const);

      const rendered = await renderTextStudioComposite(bgSource, layers);

      if (saveToHall) {
        const now = Date.now();
        await onSaveToPhotoHall({
          id: `photo-${now}-${Math.random().toString(36).slice(2, 6)}`,
          title: `${selectedTitle} · Text`,
          prompt: layers.map((l) => l.text).join(" / ").slice(0, 120),
          dataUrl: rendered.dataUrl,
          width: rendered.width,
          height: rendered.height,
          aspectRatio: `${rendered.width}:${rendered.height}`,
          kind: "text-art",
          createdAt: now,
          updatedAt: now,
        });
        setSavedNotice(true);
      } else {
        triggerDownload(rendered.dataUrl, `${selectedTitle || "lumina-text"}.png`);
      }
    } finally {
      setSaving(false);
    }
  };

  const getLayerPreviewStyle = (layer: TextLayer): React.CSSProperties => {
    const base: React.CSSProperties = {
      fontFamily: layer.fontFamily,
      fontWeight: layer.fontWeight,
      fontSize: `${Math.max(12, layer.fontSize * 0.42)}px`,
      textAlign: layer.align,
      letterSpacing: `${layer.letterSpacing * 0.42}px`,
      opacity: layer.opacity,
      color: layer.color,
      whiteSpace: "pre-wrap",
      lineHeight: 1.25,
    };

    if (layer.stylePreset === "shadow") {
      base.textShadow = "0 4px 12px rgba(0,0,0,0.68)";
    } else if (layer.stylePreset === "neon") {
      base.textShadow = `0 0 10px ${layer.accentColor}, 0 0 24px ${layer.accentColor}`;
    } else if (layer.stylePreset === "outline") {
      base.WebkitTextStroke = `2px ${layer.accentColor}`;
      base.paintOrder = "stroke fill";
    } else if (layer.stylePreset === "pill-box") {
      base.backgroundColor = layer.bgColor;
      base.padding = "6px 14px";
      base.borderRadius = "10px";
    } else if (layer.stylePreset === "block-3d") {
      base.textShadow = `3px 3px 0px ${layer.accentColor}`;
    } else if (layer.stylePreset === "gradient") {
      base.backgroundImage = `linear-gradient(135deg, ${layer.color}, ${layer.accentColor})`;
      base.WebkitBackgroundClip = "text";
      base.WebkitTextFillColor = "transparent";
      base.filter = "drop-shadow(0 2px 6px rgba(0,0,0,0.35))";
    } else if (layer.stylePreset === "quote-bar") {
      base.borderLeft = layer.align !== "right" ? `4px solid ${layer.accentColor}` : undefined;
      base.borderRight = layer.align === "right" ? `4px solid ${layer.accentColor}` : undefined;
      base.paddingLeft = layer.align !== "right" ? "10px" : undefined;
      base.paddingRight = layer.align === "right" ? "10px" : undefined;
    }

    return base;
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-8 pt-6 pb-24 md:pb-16 space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1">
          <button
            type="button"
            onClick={onBackHome}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-500 hover:text-zinc-950 cursor-pointer mb-1"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Main Grid</span>
          </button>
          <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-zinc-950">
            03. Text Studio
          </h1>
          <p className="text-sm text-zinc-600">
            Text Style အမျိုးမျိုး၊ Color နှင့် Font အမျိုးမျိုးကို စိတ်ကြိုက်ရွေးချယ်၍ ပုံပေါ်တွင် Drag ဆွဲထည့်သွင်းပါ။
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            onChange={handleUploadBg}
            className="hidden"
          />
          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="min-h-[42px] inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-zinc-900 bg-white border border-zinc-200 rounded-lg hover:border-zinc-400 cursor-pointer whitespace-nowrap"
          >
            <Upload className="w-4 h-4" />
            <span>Upload Photo</span>
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => exportComposite(true)}
            className="min-h-[42px] inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold text-zinc-900 bg-white border border-zinc-200 rounded-lg hover:border-zinc-400 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            {savedNotice ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span>Saved in Hall</span>
              </>
            ) : (
              <>
                <Save className="w-4 h-4" />
                <span>Save to Photo Hall</span>
              </>
            )}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => exportComposite(false)}
            className="min-h-[42px] inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-zinc-950 rounded-lg hover:bg-zinc-800 disabled:opacity-50 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-4 h-4" />
            <span>Download PNG</span>
          </button>
        </div>
      </div>

      {/* Main Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left: Interactive Drag Canvas + Photo Picker */}
        <div className="lg:col-span-7 space-y-4">
          <div className="bg-white border border-zinc-200 rounded-2xl p-4 sm:p-5 space-y-3">
            <div className="flex items-center justify-between text-xs text-zinc-500">
              <span>Drag any text layer on the canvas to position</span>
              <span className="tabular-nums">{layers.length} layer(s)</span>
            </div>

            <div className="bg-[#141416] rounded-xl p-3 sm:p-4 flex items-center justify-center">
              <div
                ref={stageRef}
                className="relative overflow-hidden rounded-lg select-none touch-none max-w-full"
                style={{
                  width: bgMode === "gradient" ? "100%" : undefined,
                  aspectRatio: bgMode === "gradient" ? "4 / 3" : undefined,
                  background:
                    bgMode === "gradient"
                      ? `linear-gradient(135deg, ${selectedBackdrop.colors[0]}, ${selectedBackdrop.colors[1]})`
                      : undefined,
                }}
              >
                {bgMode === "image" && selectedSrc ? (
                  <img
                    src={selectedSrc}
                    alt={selectedTitle}
                    referrerPolicy="no-referrer"
                    draggable={false}
                    className="max-h-[460px] w-auto max-w-full block object-contain pointer-events-none"
                  />
                ) : bgMode === "image" ? (
                  <div className="w-full h-72 flex flex-col items-center justify-center text-zinc-400 gap-2 px-10">
                    <ImageIcon className="w-8 h-8 opacity-60" />
                    <span className="text-xs">Choose a photo or backdrop below</span>
                  </div>
                ) : null}

                {/* Center Snap Guides when active layer is centered */}
                {activeLayer && Math.abs(activeLayer.x - 50) < 0.5 && (
                  <div className="pointer-events-none absolute top-0 bottom-0 left-1/2 w-px bg-blue-400/70" />
                )}
                {activeLayer && Math.abs(activeLayer.y - 50) < 0.5 && (
                  <div className="pointer-events-none absolute left-0 right-0 top-1/2 h-px bg-blue-400/70" />
                )}

                {/* Draggable Text Layers */}
                {layers.map((layer) => {
                  const isActive = activeLayer?.id === layer.id;
                  return (
                    <div
                      key={layer.id}
                      onPointerDown={(e) => handlePointerDown(e, layer)}
                      onPointerMove={handlePointerMove}
                      onPointerUp={handlePointerUp}
                      onPointerCancel={handlePointerUp}
                      style={{
                        left: `${layer.x}%`,
                        top: `${layer.y}%`,
                        transform: `translate(-50%, -50%) rotate(${layer.rotation}deg)`,
                      }}
                      className={`absolute cursor-move px-2 py-1 rounded transition-shadow ${
                        isActive ? "ring-2 ring-blue-500 ring-offset-2 ring-offset-transparent" : ""
                      }`}
                    >
                      <div style={getLayerPreviewStyle(layer)}>
                        {layer.text || "Type text..."}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Background Selector */}
          <div className="bg-white border border-zinc-200 rounded-2xl p-4 space-y-3">
            <span className="text-xs font-semibold text-zinc-700 block">
              Background Photo or Backdrop
            </span>
            <div className="flex items-center gap-2 overflow-x-auto pb-1">
              {photos.map((photo) => {
                const isSelected = bgMode === "image" && selectedSrc === photo.dataUrl;
                return (
                  <button
                    key={photo.id}
                    type="button"
                    onClick={() => {
                      setBgMode("image");
                      setSelectedSrc(photo.dataUrl);
                      setSelectedTitle(photo.title);
                      setSavedNotice(false);
                    }}
                    className={`w-16 h-16 shrink-0 rounded-lg overflow-hidden border-2 cursor-pointer ${
                      isSelected ? "border-blue-600" : "border-zinc-200"
                    }`}
                  >
                    <img
                      src={photo.dataUrl}
                      alt={photo.title}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </button>
                );
              })}
              {STUDIO_BACKDROPS.map((bd) => {
                const isSelected = bgMode === "gradient" && selectedBackdrop.id === bd.id;
                return (
                  <button
                    key={bd.id}
                    type="button"
                    onClick={() => {
                      setBgMode("gradient");
                      setSelectedBackdrop(bd);
                      setSelectedTitle(bd.label);
                      setSavedNotice(false);
                    }}
                    title={bd.label}
                    className={`w-16 h-16 shrink-0 rounded-lg border-2 cursor-pointer ${
                      isSelected ? "border-blue-600" : "border-zinc-200"
                    }`}
                    style={{
                      background: `linear-gradient(135deg, ${bd.colors[0]}, ${bd.colors[1]})`,
                    }}
                  />
                );
              })}
            </div>
          </div>
        </div>

        {/* Right: Text Layers, Styles, Colors & Fonts */}
        <div className="lg:col-span-5 bg-white border border-zinc-200 rounded-2xl p-5 space-y-5">
          {/* Layer Tabs */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 overflow-x-auto">
              {layers.map((l, idx) => (
                <button
                  key={l.id}
                  type="button"
                  onClick={() => setActiveLayerId(l.id)}
                  className={`min-h-[36px] px-3 py-1.5 text-xs font-medium rounded-lg border cursor-pointer whitespace-nowrap ${
                    activeLayer?.id === l.id
                      ? "bg-zinc-950 text-white border-zinc-950"
                      : "bg-zinc-50 text-zinc-700 border-zinc-200 hover:border-zinc-400"
                  }`}
                >
                  Text {idx + 1}
                </button>
              ))}
            </div>
            <button
              type="button"
              onClick={handleAddLayer}
              className="min-h-[36px] inline-flex items-center gap-1 px-3 py-1.5 text-xs font-semibold text-blue-600 bg-blue-50 hover:bg-blue-100 rounded-lg cursor-pointer whitespace-nowrap shrink-0"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Text</span>
            </button>
          </div>

          {activeLayer ? (
            <div className="space-y-5">
              {/* Text Content Input */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="layer-text-input" className="text-xs font-semibold text-zinc-700">
                    Text Content (မြန်မာ / English)
                  </label>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={handleDuplicateLayer}
                      title="Duplicate layer"
                      className="min-h-[32px] min-w-[32px] flex items-center justify-center text-zinc-500 hover:text-zinc-950 hover:bg-zinc-100 rounded cursor-pointer"
                    >
                      <Copy className="w-3.5 h-3.5" />
                    </button>
                    {layers.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleDeleteLayer(activeLayer.id)}
                        title="Delete layer"
                        className="min-h-[32px] min-w-[32px] flex items-center justify-center text-zinc-500 hover:text-red-600 hover:bg-red-50 rounded cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
                <textarea
                  id="layer-text-input"
                  rows={2}
                  value={activeLayer.text}
                  onChange={(e) => updateActiveLayer({ text: e.target.value })}
                  placeholder="စာသားရိုက်ထည့်ပါ..."
                  className="w-full p-3 text-sm rounded-xl border border-zinc-200 bg-zinc-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 resize-none"
                />
              </div>

              {/* Text Styles */}
              <div className="space-y-2">
                <span className="text-xs font-semibold text-zinc-700 block">Text Style</span>
                <div className="grid grid-cols-4 gap-1.5">
                  {STYLE_PRESETS.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => updateActiveLayer({ stylePreset: st.id })}
                      className={`min-h-[38px] px-2 py-1.5 text-xs font-medium rounded-lg border cursor-pointer truncate ${
                        activeLayer.stylePreset === st.id
                          ? "bg-zinc-950 text-white border-zinc-950"
                          : "bg-white text-zinc-700 border-zinc-200 hover:border-zinc-400"
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Text Fonts */}
              <div className="space-y-2">
                <span className="text-xs font-semibold text-zinc-700 block">
                  Font Family (Myanmar & English)
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 max-h-40 overflow-y-auto pr-1">
                  {FONT_OPTIONS.map((font) => (
                    <button
                      key={font.id}
                      type="button"
                      onClick={() => updateActiveLayer({ fontFamily: font.family })}
                      className={`p-2 text-left rounded-lg border cursor-pointer ${
                        activeLayer.fontFamily === font.family
                          ? "bg-blue-50 border-blue-600 text-zinc-950"
                          : "bg-white border-zinc-200 text-zinc-700 hover:border-zinc-400"
                      }`}
                    >
                      <div className="text-[11px] font-medium text-zinc-500">{font.tag}</div>
                      <div
                        className="text-xs font-semibold truncate mt-0.5"
                        style={{ fontFamily: font.family }}
                      >
                        {font.label}
                      </div>
                    </button>
                  ))}
                </div>
              </div>

              {/* Colors */}
              <div className="space-y-2.5">
                <span className="text-xs font-semibold text-zinc-700 block">Text Color</span>
                <div className="flex flex-wrap items-center gap-2">
                  {COLOR_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      aria-label={`Select color ${hex}`}
                      onClick={() => updateActiveLayer({ color: hex })}
                      className={`w-7 h-7 rounded-full border cursor-pointer transition-transform ${
                        activeLayer.color.toUpperCase() === hex
                          ? "ring-2 ring-blue-600 ring-offset-2 scale-110"
                          : "border-zinc-300"
                      }`}
                      style={{ backgroundColor: hex }}
                    />
                  ))}
                  <label className="inline-flex items-center gap-1.5 text-xs text-zinc-600 ml-1 cursor-pointer">
                    <input
                      type="color"
                      value={activeLayer.color}
                      onChange={(e) => updateActiveLayer({ color: e.target.value })}
                      className="w-7 h-7 rounded cursor-pointer border-0 p-0 bg-transparent"
                    />
                    <span>Custom</span>
                  </label>
                </div>

                {/* Secondary / Accent / Box Color */}
                <div className="grid grid-cols-2 gap-3 pt-1">
                  <label className="flex items-center justify-between px-3 py-2 rounded-lg border border-zinc-200 text-xs cursor-pointer">
                    <span className="text-zinc-700 font-medium">Glow / Outline</span>
                    <input
                      type="color"
                      value={activeLayer.accentColor}
                      onChange={(e) => updateActiveLayer({ accentColor: e.target.value })}
                      className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent"
                    />
                  </label>
                  <label className="flex items-center justify-between px-3 py-2 rounded-lg border border-zinc-200 text-xs cursor-pointer">
                    <span className="text-zinc-700 font-medium">Box Fill</span>
                    <input
                      type="color"
                      value={activeLayer.bgColor}
                      onChange={(e) => updateActiveLayer({ bgColor: e.target.value })}
                      className="w-6 h-6 rounded cursor-pointer border-0 bg-transparent"
                    />
                  </label>
                </div>
              </div>

              {/* Alignment & Weight */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1 p-1 bg-zinc-100 rounded-lg">
                  {(
                    [
                      { id: "left", icon: AlignLeft },
                      { id: "center", icon: AlignCenter },
                      { id: "right", icon: AlignRight },
                    ] as const
                  ).map((al) => {
                    const Icon = al.icon;
                    return (
                      <button
                        key={al.id}
                        type="button"
                        onClick={() => updateActiveLayer({ align: al.id })}
                        aria-label={`Align ${al.id}`}
                        className={`min-w-[36px] min-h-[34px] flex items-center justify-center rounded-md cursor-pointer ${
                          activeLayer.align === al.id
                            ? "bg-white text-zinc-950 shadow-sm"
                            : "text-zinc-500"
                        }`}
                      >
                        <Icon className="w-4 h-4" />
                      </button>
                    );
                  })}
                </div>

                <div className="flex items-center gap-1 p-1 bg-zinc-100 rounded-lg">
                  {(
                    [
                      { id: "400", label: "Regular" },
                      { id: "600", label: "Medium" },
                      { id: "700", label: "Bold" },
                    ] as const
                  ).map((w) => (
                    <button
                      key={w.id}
                      type="button"
                      onClick={() => updateActiveLayer({ fontWeight: w.id })}
                      className={`px-2.5 py-1.5 text-xs font-medium rounded-md cursor-pointer ${
                        activeLayer.fontWeight === w.id
                          ? "bg-white text-zinc-950 shadow-sm"
                          : "text-zinc-500"
                      }`}
                    >
                      {w.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Sliders */}
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-zinc-700 font-medium">Size</span>
                    <span className="text-zinc-500 tabular-nums">{activeLayer.fontSize}px</span>
                  </div>
                  <input
                    type="range"
                    min={18}
                    max={140}
                    value={activeLayer.fontSize}
                    onChange={(e) => updateActiveLayer({ fontSize: Number(e.target.value) })}
                    className="w-full accent-zinc-950 cursor-pointer"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-zinc-700 font-medium">Rotate</span>
                    <span className="text-zinc-500 tabular-nums">{activeLayer.rotation}°</span>
                  </div>
                  <input
                    type="range"
                    min={-45}
                    max={45}
                    value={activeLayer.rotation}
                    onChange={(e) => updateActiveLayer({ rotation: Number(e.target.value) })}
                    className="w-full accent-zinc-950 cursor-pointer"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-zinc-700 font-medium">Spacing</span>
                    <span className="text-zinc-500 tabular-nums">{activeLayer.letterSpacing}</span>
                  </div>
                  <input
                    type="range"
                    min={-2}
                    max={20}
                    value={activeLayer.letterSpacing}
                    onChange={(e) =>
                      updateActiveLayer({ letterSpacing: Number(e.target.value) })
                    }
                    className="w-full accent-zinc-950 cursor-pointer"
                  />
                </div>

                <div className="space-y-1">
                  <div className="flex justify-between text-xs">
                    <span className="text-zinc-700 font-medium">Opacity</span>
                    <span className="text-zinc-500 tabular-nums">
                      {Math.round(activeLayer.opacity * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={15}
                    max={100}
                    value={Math.round(activeLayer.opacity * 100)}
                    onChange={(e) =>
                      updateActiveLayer({ opacity: Number(e.target.value) / 100 })
                    }
                    className="w-full accent-zinc-950 cursor-pointer"
                  />
                </div>
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
