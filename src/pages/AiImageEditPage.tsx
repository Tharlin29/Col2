import {
  ArrowLeft,
  Check,
  Download,
  Eye,
  FileText,
  Layers,
  Loader2,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Upload,
  Wand2,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  AiEditColoringConfig,
  AiEditPlan,
  BookPageSize,
  ColoringColorMode,
  PhotoItem,
  PrintDpi,
} from "../types/studio";
import { exportSinglePhotoAsPdf } from "../utils/exportTools";
import {
  prepareImageForAiAnalysis,
  renderAiEditedPhoto,
  renderOriginalOnColoringPage,
} from "../utils/imageEditor";
import { getColoringDimensions } from "../utils/proceduralArt";
import { readFileAsDataUrl, triggerBlobDownload, triggerDownload } from "../utils/storage";

interface AiImageEditPageProps {
  photos: PhotoItem[];
  initialPhoto: PhotoItem | null;
  onSaveNewPhoto: (photo: PhotoItem) => Promise<void>;
  onBackHome: () => void;
}

const COLORING_EDIT_PRESETS = [
  "Change the shirt to Noah's traditional old Israel robe, tunic, and waist sash in clean coloring book line art",
  "Noah အတွက် အင်္ကျီကို ရှေးခေတ် Israel ဝတ်ရုံ (Old Israel dress & sash) ဖြင့် ပြောင်းလဲပေးပါ",
  "ယုန်တကောင်ထည့်မယ်",
  "baby elephant တကောင်ထည့်မယ်",
  "နောက်ခံရှုခင်းအပင်များထည့်မယ်",
  "လိပ်ပြာတကောင်ထည့်မယ်",
  "တိမ်တွေထည့်မယ်",
  "နေမင်း ထည့်မယ်",
  "ခရုတကောင်ထည့်မယ်",
  "အိမ်တစ်လုံးထည့်မယ်",
  "Change modern clothes into an ancient biblical shepherd tunic and draped mantle",
  "Add a small olive branch in the hand in crisp black ink line art",
  "Add a subtle rainbow arch and dove in the top sky area (line art only)",
  "Add a thin decorative border frame around the coloring page",
];

export function AiImageEditPage({
  photos,
  initialPhoto,
  onSaveNewPhoto,
  onBackHome,
}: AiImageEditPageProps) {
  const [sourcePhoto, setSourcePhoto] = useState<{
    id?: string;
    title: string;
    dataUrl: string;
    width: number;
    height: number;
    aspectRatio: string;
  } | null>(null);

  const [coloringEnabled, setColoringEnabled] = useState(true);
  const [pageSize, setPageSize] = useState<BookPageSize>("us-letter");
  const [dpi, setDpi] = useState<PrintDpi>(300);
  const [colorMode, setColorMode] = useState<ColoringColorMode>("bw");

  const [instruction, setInstruction] = useState("");
  const [processing, setProcessing] = useState(false);
  const [intensity, setIntensity] = useState(100);
  const [editPlan, setEditPlan] = useState<AiEditPlan | null>(null);
  const [editedResult, setEditedResult] = useState<{
    dataUrl: string;
    width: number;
    height: number;
  } | null>(null);
  const [alignedBeforeUrl, setAlignedBeforeUrl] = useState<string | null>(null);

  const [compareSplit, setCompareSplit] = useState(50);
  const [showOriginalOnly, setShowOriginalOnly] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [noticeMsg, setNoticeMsg] = useState<string | null>(null);
  const [savedToast, setSavedToast] = useState<string | null>(null);
  const [exportingPdf, setExportingPdf] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);

  const coloringDims = getColoringDimensions(pageSize, dpi);
  const coloringConfig: AiEditColoringConfig = {
    enabled: coloringEnabled,
    pageSize,
    dpi,
    colorMode,
  };

  useEffect(() => {
    if (initialPhoto) {
      setSourcePhoto({
        id: initialPhoto.id,
        title: initialPhoto.title,
        dataUrl: initialPhoto.dataUrl,
        width: initialPhoto.width,
        height: initialPhoto.height,
        aspectRatio: initialPhoto.aspectRatio,
      });
      if (initialPhoto.pageSize) setPageSize(initialPhoto.pageSize);
      if (initialPhoto.dpi === 300 || initialPhoto.dpi === 350) setDpi(initialPhoto.dpi);
      if (initialPhoto.colorMode) setColorMode(initialPhoto.colorMode);
      setEditPlan(null);
      setEditedResult(null);
      setAlignedBeforeUrl(null);
      setErrorMsg(null);
      setNoticeMsg(null);
    }
  }, [initialPhoto]);

  // Re-render output whenever intensity or Coloring Book print settings change
  useEffect(() => {
    if (!sourcePhoto || !editPlan) return;
    let active = true;
    const cfg: AiEditColoringConfig = {
      enabled: coloringEnabled,
      pageSize,
      dpi,
      colorMode,
    };
    Promise.all([
      renderAiEditedPhoto(sourcePhoto.dataUrl, editPlan, intensity / 100, cfg),
      coloringEnabled
        ? renderOriginalOnColoringPage(sourcePhoto.dataUrl, cfg)
        : Promise.resolve(sourcePhoto.dataUrl),
    ])
      .then(([rendered, beforeUrl]) => {
        if (active) {
          setEditedResult(rendered);
          setAlignedBeforeUrl(beforeUrl);
        }
      })
      .catch(() => {
        // Keep last rendered frame if transient error
      });
    return () => {
      active = false;
    };
  }, [sourcePhoto, editPlan, intensity, coloringEnabled, pageSize, dpi, colorMode]);

  const handleUploadFile = async (file: File) => {
    setErrorMsg(null);
    setNoticeMsg(null);
    try {
      const { dataUrl, width, height } = await readFileAsDataUrl(file);
      setSourcePhoto({
        title: file.name.replace(/\.[^.]+$/, "") || "Uploaded Photo",
        dataUrl,
        width,
        height,
        aspectRatio: `${width}:${height}`,
      });
      setEditPlan(null);
      setEditedResult(null);
      setAlignedBeforeUrl(null);
      setInstruction("");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Unable to load selected image.");
    }
  };

  const handleSelectFromHall = (photo: PhotoItem) => {
    setSourcePhoto({
      id: photo.id,
      title: photo.title,
      dataUrl: photo.dataUrl,
      width: photo.width,
      height: photo.height,
      aspectRatio: photo.aspectRatio,
    });
    setEditPlan(null);
    setEditedResult(null);
    setAlignedBeforeUrl(null);
    setErrorMsg(null);
    setNoticeMsg(null);
  };

  const handleApplyAiEdit = async () => {
    if (!sourcePhoto) {
      setErrorMsg("Please upload an original image or pick one from Photo Hall first.");
      return;
    }
    if (!instruction.trim()) {
      setErrorMsg("Please enter a specific modification instruction.");
      return;
    }

    setProcessing(true);
    setErrorMsg(null);
    setNoticeMsg(null);
    setSavedToast(null);

    try {
      const analysisImageUrl = await prepareImageForAiAnalysis(sourcePhoto.dataUrl, 1280);
      const res = await fetch("/api/photo/ai-edit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          imageDataUrl: analysisImageUrl,
          instruction: instruction.trim(),
          coloringConfig,
        }),
      });

      const data = (await res.json()) as {
        plan?: AiEditPlan;
        notice?: string;
        error?: string;
      };

      if (!res.ok || !data.plan) {
        throw new Error(data.error || "Unable to generate precision edit plan.");
      }

      if (data.notice) {
        setNoticeMsg(data.notice);
      }

      setIntensity(100);
      setEditPlan(data.plan);
      const [rendered, beforeUrl] = await Promise.all([
        renderAiEditedPhoto(sourcePhoto.dataUrl, data.plan, 1, coloringConfig),
        coloringEnabled
          ? renderOriginalOnColoringPage(sourcePhoto.dataUrl, coloringConfig)
          : Promise.resolve(sourcePhoto.dataUrl),
      ]);
      setEditedResult(rendered);
      setAlignedBeforeUrl(beforeUrl);
      setCompareSplit(50);
      setShowOriginalOnly(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "AI image edit failed.");
    } finally {
      setProcessing(false);
    }
  };

  const handleChainEdit = () => {
    if (!sourcePhoto || !editedResult) return;
    setSourcePhoto({
      ...sourcePhoto,
      title: `${sourcePhoto.title} · Step`,
      dataUrl: editedResult.dataUrl,
      width: editedResult.width,
      height: editedResult.height,
      aspectRatio: coloringEnabled ? (pageSize === "a4" ? "A4" : "US Letter") : sourcePhoto.aspectRatio,
    });
    setEditPlan(null);
    setEditedResult(null);
    setAlignedBeforeUrl(null);
    setInstruction("");
    setSavedToast("Committed edit as new base image — enter your next modification.");
    setTimeout(() => setSavedToast(null), 3000);
  };

  const handleSaveToPhotoHall = async () => {
    if (!sourcePhoto || !editedResult) return;
    const now = Date.now();
    const item: PhotoItem = {
      id: `photo-${now}-${Math.random().toString(36).slice(2, 7)}`,
      title: `${sourcePhoto.title} (AI Edit)`,
      prompt: instruction.trim() || editPlan?.editSummary || "Precision AI Edit",
      dataUrl: editedResult.dataUrl,
      width: editedResult.width,
      height: editedResult.height,
      aspectRatio: coloringEnabled
        ? pageSize === "a4"
          ? "A4"
          : "US Letter"
        : sourcePhoto.aspectRatio,
      mood: coloringEnabled
        ? colorMode === "bw"
          ? "B&W Line Art"
          : "Grayscale Line Art"
        : "AI Precision Edit",
      dpi: coloringEnabled ? dpi : undefined,
      pageSize: coloringEnabled ? pageSize : undefined,
      colorMode: coloringEnabled ? colorMode : undefined,
      isColoringPage: coloringEnabled,
      kind: coloringEnabled ? "coloring" : "edited",
      createdAt: now,
      updatedAt: now,
    };
    await onSaveNewPhoto(item);
    setSavedToast("Saved Coloring Book edited page to Photo Hall.");
    setTimeout(() => setSavedToast(null), 3000);
  };

  const handleDownloadPdf = async () => {
    if (!sourcePhoto || !editedResult) return;
    setExportingPdf(true);
    try {
      const now = Date.now();
      const tempItem: PhotoItem = {
        id: `temp-${now}`,
        title: `${sourcePhoto.title} (AI Edit)`,
        prompt: instruction.trim(),
        dataUrl: editedResult.dataUrl,
        width: editedResult.width,
        height: editedResult.height,
        aspectRatio: coloringEnabled
          ? pageSize === "a4"
            ? "A4"
            : "US Letter"
          : sourcePhoto.aspectRatio,
        dpi: coloringEnabled ? dpi : undefined,
        pageSize: coloringEnabled ? pageSize : undefined,
        colorMode: coloringEnabled ? colorMode : undefined,
        isColoringPage: coloringEnabled,
        kind: coloringEnabled ? "coloring" : "edited",
        createdAt: now,
        updatedAt: now,
      };
      const blob = await exportSinglePhotoAsPdf(tempItem, pageSize);
      triggerBlobDownload(blob, `${sourcePhoto.title || "ai-coloring-edit"}.pdf`);
    } finally {
      setExportingPdf(false);
    }
  };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-8 pt-6 pb-24 md:pb-16 space-y-10">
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
            04. AI Coloring Book Editor (300+ DPI)
          </h1>
          <p className="text-sm text-zinc-600 max-w-2xl">
            Coloring Book (US Letter / A4 · 300+ DPI · Black & White / Grayscale) အဖြစ် မူရင်းမျက်နှာနှင့် နောက်ခံမပျက်ဘဲ ပုံနှင့်လိုက်ဖက်သော အဝတ်အစား (ဥပမာ Noah အတွက် Old Israel Dress) နှင့် အသေးစိတ်ပြင်ဆင်မှုများ ပြုလုပ်နိုင်ပါသည်။
          </p>
        </div>

        <input
          ref={fileInputRef}
          type="file"
          accept="image/*"
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) handleUploadFile(file);
            e.target.value = "";
          }}
          className="hidden"
        />
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-zinc-950 rounded-lg hover:bg-zinc-800 cursor-pointer whitespace-nowrap"
        >
          <Upload className="w-4 h-4" />
          <span>Upload Original Image</span>
        </button>
      </div>

      {/* Main Workspace */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        {/* Left: Controls & Coloring Book Print Settings */}
        <div className="lg:col-span-5 bg-white border border-zinc-200 rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-5">
          <div className="space-y-5">
            {/* Integrity Guarantee Banner */}
            <div className="flex items-start gap-3 p-3.5 rounded-xl bg-zinc-50 border border-zinc-200/80">
              <ShieldCheck className="w-4 h-4 text-blue-600 shrink-0 mt-0.5" />
              <div className="text-xs text-zinc-600 leading-relaxed">
                <span className="font-semibold text-zinc-900">Character-Fit Garment & Integrity Lock:</span> Replaces shirts with fitting period attire (not just color tint) while keeping faces, hands, and background intact.
              </div>
            </div>

            {/* Output Format Switch */}
            <div className="space-y-2">
              <span className="text-xs font-semibold text-zinc-700 block">Output Format</span>
              <div className="grid grid-cols-2 gap-1.5 p-1 bg-zinc-100 rounded-xl">
                <button
                  type="button"
                  onClick={() => setColoringEnabled(true)}
                  className={`min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    coloringEnabled
                      ? "bg-zinc-950 text-white shadow-sm"
                      : "text-zinc-600 hover:text-zinc-950"
                  }`}
                >
                  Coloring Book (300+ DPI)
                </button>
                <button
                  type="button"
                  onClick={() => setColoringEnabled(false)}
                  className={`min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
                    !coloringEnabled
                      ? "bg-zinc-950 text-white shadow-sm"
                      : "text-zinc-600 hover:text-zinc-950"
                  }`}
                >
                  Original Photo Mode
                </button>
              </div>
            </div>

            {/* Quick Select from Photo Hall */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold text-zinc-700">
                  Source Image ({sourcePhoto ? `${sourcePhoto.width}×${sourcePhoto.height}` : "None selected"})
                </span>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="text-xs font-medium text-blue-600 hover:text-blue-700 cursor-pointer"
                >
                  Choose File
                </button>
              </div>
              {photos.length > 0 && (
                <div className="flex gap-2 overflow-x-auto pb-1">
                  {photos.slice(0, 8).map((p) => {
                    const selected = sourcePhoto?.dataUrl === p.dataUrl;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => handleSelectFromHall(p)}
                        title={p.title}
                        className={`shrink-0 w-16 h-12 rounded-lg overflow-hidden border-2 transition-all cursor-pointer ${
                          selected ? "border-blue-600 ring-2 ring-blue-600/20" : "border-zinc-200 hover:border-zinc-400"
                        }`}
                      >
                        <img
                          src={p.dataUrl}
                          alt={p.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Modification Instruction */}
            <div className="space-y-2">
              <label htmlFor="ai-edit-instruction" className="text-sm font-semibold text-zinc-950 block">
                Edit Instruction (English / မြန်မာ)
              </label>
              <textarea
                id="ai-edit-instruction"
                rows={3}
                value={instruction}
                onChange={(e) => setInstruction(e.target.value)}
                placeholder="ဥပမာ — Noah အတွက် အင်္ကျီကို ရှေးခေတ် Israel ဝတ်ရုံ (Old Israel dress) ပြောင်းပေးပါ... or Add an olive branch / small dot / line..."
                className="w-full p-3.5 text-sm rounded-xl border border-zinc-200 bg-zinc-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 resize-none leading-relaxed"
              />
            </div>

            {/* Presets */}
            <div className="space-y-2">
              <span className="text-xs font-medium text-zinc-500 block">Quick Coloring Edits</span>
              <div className="flex flex-wrap gap-1.5">
                {COLORING_EDIT_PRESETS.map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => setInstruction(sample)}
                    className="px-2.5 py-1.5 text-xs text-zinc-700 bg-zinc-100 hover:bg-zinc-200 rounded-md transition-colors cursor-pointer text-left truncate max-w-full"
                  >
                    {sample}
                  </button>
                ))}
              </div>
            </div>

            {/* Coloring Book Print Settings */}
            {coloringEnabled && (
              <div className="space-y-4 pt-2 border-t border-zinc-100">
                {/* Page Size */}
                <div className="space-y-2">
                  <span className="text-xs font-semibold text-zinc-700 block">
                    Page Size (စာရွက်အရွယ်အစား)
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setPageSize("us-letter")}
                      className={`p-2.5 text-left rounded-xl border transition-colors cursor-pointer ${
                        pageSize === "us-letter"
                          ? "bg-zinc-950 text-white border-zinc-950"
                          : "bg-white text-zinc-800 border-zinc-200 hover:border-zinc-400"
                      }`}
                    >
                      <div className="text-xs font-semibold">US Letter</div>
                      <div
                        className={`text-[11px] tabular-nums mt-0.5 ${
                          pageSize === "us-letter" ? "text-zinc-300" : "text-zinc-500"
                        }`}
                      >
                        8.5 × 11 inches
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setPageSize("a4")}
                      className={`p-2.5 text-left rounded-xl border transition-colors cursor-pointer ${
                        pageSize === "a4"
                          ? "bg-zinc-950 text-white border-zinc-950"
                          : "bg-white text-zinc-800 border-zinc-200 hover:border-zinc-400"
                      }`}
                    >
                      <div className="text-xs font-semibold">A4 Size</div>
                      <div
                        className={`text-[11px] tabular-nums mt-0.5 ${
                          pageSize === "a4" ? "text-zinc-300" : "text-zinc-500"
                        }`}
                      >
                        210 × 297 mm
                      </div>
                    </button>
                  </div>
                </div>

                {/* Print Resolution (300+ DPI) */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-zinc-700">
                      Print Resolution (300+ DPI)
                    </span>
                    <span className="text-[11px] text-zinc-500 tabular-nums">
                      {coloringDims.width} × {coloringDims.height} px
                    </span>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setDpi(300)}
                      className={`min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer tabular-nums ${
                        dpi === 300
                          ? "bg-blue-600 text-white border-blue-600"
                          : "bg-white text-zinc-700 border-zinc-200 hover:border-zinc-400"
                      }`}
                    >
                      300 DPI (Standard)
                    </button>
                    <button
                      type="button"
                      onClick={() => setDpi(350)}
                      className={`min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer tabular-nums ${
                        dpi === 350
                          ? "bg-blue-600 text-white border-blue-600"
                          : "bg-white text-zinc-700 border-zinc-200 hover:border-zinc-400"
                      }`}
                    >
                      350 DPI (Ultra High)
                    </button>
                  </div>
                </div>

                {/* Color Mode (Black & White / Grayscale) */}
                <div className="space-y-2">
                  <span className="text-xs font-semibold text-zinc-700 block">
                    Color Mode (Line Art Only · No RGB/CMYK Color)
                  </span>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setColorMode("bw")}
                      className={`p-2.5 text-left rounded-xl border transition-colors cursor-pointer ${
                        colorMode === "bw"
                          ? "bg-zinc-950 text-white border-zinc-950"
                          : "bg-white text-zinc-800 border-zinc-200 hover:border-zinc-400"
                      }`}
                    >
                      <div className="text-xs font-semibold">Black & White</div>
                      <div
                        className={`text-[11px] mt-0.5 ${
                          colorMode === "bw" ? "text-zinc-300" : "text-zinc-500"
                        }`}
                      >
                        Pure Monochrome Line Art
                      </div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setColorMode("grayscale")}
                      className={`p-2.5 text-left rounded-xl border transition-colors cursor-pointer ${
                        colorMode === "grayscale"
                          ? "bg-zinc-950 text-white border-zinc-950"
                          : "bg-white text-zinc-800 border-zinc-200 hover:border-zinc-400"
                      }`}
                    >
                      <div className="text-xs font-semibold">Grayscale</div>
                      <div
                        className={`text-[11px] mt-0.5 ${
                          colorMode === "grayscale" ? "text-zinc-300" : "text-zinc-500"
                        }`}
                      >
                        Line Art + Light Gray Tone
                      </div>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Blend Intensity Slider */}
            {editPlan && (
              <div className="space-y-2 pt-3 border-t border-zinc-100">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-zinc-800 inline-flex items-center gap-1.5">
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                    Edit Blend Strength
                  </span>
                  <span className="tabular-nums text-zinc-500">{intensity}%</span>
                </div>
                <input
                  type="range"
                  min={10}
                  max={100}
                  value={intensity}
                  onChange={(e) => setIntensity(Number(e.target.value))}
                  className="w-full accent-zinc-950 cursor-pointer"
                />
              </div>
            )}
          </div>

          {errorMsg && (
            <p className="text-xs font-medium text-red-600 bg-red-50 px-3 py-2 rounded-lg">
              {errorMsg}
            </p>
          )}

          {noticeMsg && (
            <p className="text-xs font-medium text-amber-800 bg-amber-50 border border-amber-200 px-3 py-2 rounded-lg">
              {noticeMsg}
            </p>
          )}

          {savedToast && (
            <p className="text-xs font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-3 py-2 rounded-lg inline-flex items-center gap-1.5">
              <Check className="w-3.5 h-3.5" />
              <span>{savedToast}</span>
            </p>
          )}

          <button
            type="button"
            disabled={processing || !sourcePhoto}
            onClick={handleApplyAiEdit}
            className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 px-5 py-3 text-sm font-semibold text-white bg-zinc-950 rounded-xl hover:bg-zinc-800 active:scale-[0.99] disabled:opacity-50 transition-all cursor-pointer whitespace-nowrap"
          >
            {processing ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                <span>
                  {coloringEnabled
                    ? `Editing & Rendering ${dpi} DPI Line Art...`
                    : "Analyzing & Applying Precise Edit..."}
                </span>
              </>
            ) : (
              <>
                <Wand2 className="w-4 h-4" />
                <span>
                  {coloringEnabled
                    ? `Apply Edit (${dpi} DPI Coloring Page)`
                    : "Apply Precision Edit"}
                </span>
              </>
            )}
          </button>
        </div>

        {/* Right: Before / After Preview Stage */}
        <div className="lg:col-span-7 bg-white border border-zinc-200 rounded-2xl p-5 sm:p-6 flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm font-semibold text-zinc-950">
                {editedResult ? "Before / After Comparison" : "Original Image Stage"}
              </span>
              {editedResult ? (
                <span className="text-xs text-zinc-500 tabular-nums">
                  {editedResult.width}×{editedResult.height} px
                  {coloringEnabled
                    ? ` · ${dpi} DPI · ${pageSize === "a4" ? "A4" : "US Letter"} · ${
                        colorMode === "bw" ? "B&W" : "Grayscale"
                      }`
                    : ""}
                </span>
              ) : (
                coloringEnabled && (
                  <span className="text-xs text-zinc-500 tabular-nums">
                    Output: {coloringDims.physicalLabel} · {colorMode === "bw" ? "B&W" : "Grayscale"}
                  </span>
                )
              )}
            </div>

            {editedResult && (
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onMouseDown={() => setShowOriginalOnly(true)}
                  onMouseUp={() => setShowOriginalOnly(false)}
                  onMouseLeave={() => setShowOriginalOnly(false)}
                  onClick={() => setShowOriginalOnly((v) => !v)}
                  className={`min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium rounded-lg border cursor-pointer ${
                    showOriginalOnly
                      ? "bg-zinc-950 text-white border-zinc-950"
                      : "bg-white text-zinc-700 border-zinc-200 hover:border-zinc-400"
                  }`}
                >
                  <Eye className="w-3.5 h-3.5" />
                  <span>{showOriginalOnly ? "Viewing Original" : "Compare Original"}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditPlan(null);
                    setEditedResult(null);
                    setAlignedBeforeUrl(null);
                  }}
                  className="min-h-[34px] inline-flex items-center gap-1.5 px-3 py-1 text-xs font-medium text-zinc-600 hover:text-zinc-950 rounded-lg border border-zinc-200 hover:border-zinc-400 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Revert</span>
                </button>
              </div>
            )}
          </div>

          {/* Canvas Container */}
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const file = e.dataTransfer.files?.[0];
              if (file && file.type.startsWith("image/")) {
                handleUploadFile(file);
              }
            }}
            className="flex-1 min-h-[380px] bg-[#141416] rounded-xl flex items-center justify-center p-4 overflow-hidden relative"
          >
            {processing ? (
              <div className="text-center space-y-3 text-zinc-300">
                <Loader2 className="w-8 h-8 animate-spin mx-auto text-blue-400" />
                <p className="text-sm font-medium">
                  {coloringEnabled
                    ? `Fitting replacement attire & rendering ${coloringDims.width}×${coloringDims.height} px (${dpi} DPI)...`
                    : "Inspecting image geometry & preserving unedited pixels..."}
                </p>
              </div>
            ) : !sourcePhoto ? (
              <div className="text-center space-y-3 max-w-sm text-zinc-400 px-4">
                <Upload className="w-8 h-8 mx-auto opacity-60" />
                <p className="text-sm font-medium text-zinc-200">
                  Upload an Original Image
                </p>
                <p className="text-xs leading-relaxed">
                  Drag and drop a photo here, click Upload Original Image, or pick any existing photo from the strip on the left. Outputs {coloringDims.physicalLabel} ready for Coloring Book printing.
                </p>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="min-h-[40px] px-4 py-2 text-xs font-semibold text-zinc-950 bg-white rounded-lg hover:bg-zinc-200 cursor-pointer"
                >
                  Select Photo from Device
                </button>
              </div>
            ) : editedResult && !showOriginalOnly ? (
              <div className="relative inline-flex items-center justify-center max-h-[460px] select-none">
                {/* Base: Edited Output */}
                <img
                  src={editedResult.dataUrl}
                  alt="Edited preview"
                  referrerPolicy="no-referrer"
                  className="max-h-[460px] w-auto object-contain rounded shadow-lg bg-white"
                />
                {/* Overlay Clipped: Aligned Original Image on Left */}
                <img
                  src={alignedBeforeUrl || sourcePhoto.dataUrl}
                  alt="Original reference"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-contain rounded pointer-events-none bg-white"
                  style={{
                    clipPath: `inset(0 ${100 - compareSplit}% 0 0)`,
                  }}
                />
                {/* Split Divider Line */}
                <div
                  className="absolute top-0 bottom-0 w-0.5 bg-blue-600 shadow-[0_0_8px_rgba(0,0,0,0.65)] pointer-events-none"
                  style={{ left: `${compareSplit}%` }}
                >
                  <div className="absolute top-1/2 -translate-x-1/2 -translate-y-1/2 px-2 py-0.5 rounded bg-zinc-950/90 text-[10px] font-semibold text-white whitespace-nowrap border border-white/25">
                    Before | After
                  </div>
                </div>
              </div>
            ) : (
              <img
                src={sourcePhoto.dataUrl}
                alt={sourcePhoto.title}
                referrerPolicy="no-referrer"
                className="max-h-[460px] w-auto object-contain rounded shadow-lg bg-white"
              />
            )}
          </div>

          {/* Comparison Slider */}
          {editedResult && !showOriginalOnly && (
            <div className="flex items-center gap-3 px-1">
              <span className="text-[11px] font-medium text-zinc-500">Original</span>
              <input
                type="range"
                min={0}
                max={100}
                value={compareSplit}
                onChange={(e) => setCompareSplit(Number(e.target.value))}
                aria-label="Before and after split slider"
                className="flex-1 accent-zinc-950 cursor-pointer"
              />
              <span className="text-[11px] font-medium text-zinc-500">Edited</span>
            </div>
          )}

          {/* Action Bar */}
          {editedResult && sourcePhoto && (
            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-zinc-100">
              <button
                type="button"
                onClick={handleChainEdit}
                className="min-h-[40px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-zinc-900 bg-zinc-100 hover:bg-zinc-200 rounded-lg cursor-pointer whitespace-nowrap"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>Chain Another Edit</span>
              </button>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleSaveToPhotoHall}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-zinc-900 bg-white border border-zinc-300 hover:bg-zinc-50 rounded-lg cursor-pointer whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5 text-blue-600" />
                  <span>Save to Photo Hall</span>
                </button>
                <button
                  type="button"
                  disabled={exportingPdf}
                  onClick={handleDownloadPdf}
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-blue-600 hover:bg-blue-700 rounded-lg cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>{exportingPdf ? "Exporting..." : "Download PDF"}</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    triggerDownload(
                      editedResult.dataUrl,
                      `${sourcePhoto.title || "lumina"}-coloring-${dpi}dpi.png`
                    )
                  }
                  className="min-h-[40px] inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-white bg-zinc-950 hover:bg-zinc-800 rounded-lg cursor-pointer whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download PNG</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </section>

      {/* AI Workflow Audit Trail */}
      {editPlan && (
        <section className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="bg-white border border-zinc-200 rounded-2xl p-5 space-y-1.5">
            <div className="text-xs font-semibold text-zinc-500 uppercase tracking-wider">
              Step 1 · Image Analysis
            </div>
            <p className="text-sm text-zinc-800 leading-relaxed">{editPlan.analysis}</p>
          </div>
          <div className="bg-white border border-zinc-200 rounded-2xl p-5 space-y-1.5">
            <div className="text-xs font-semibold text-blue-600 uppercase tracking-wider">
              Step 2 · Character Edit Applied
            </div>
            <p className="text-sm text-zinc-800 leading-relaxed">{editPlan.editSummary}</p>
          </div>
          <div className="bg-white border border-zinc-200 rounded-2xl p-5 space-y-1.5">
            <div className="text-xs font-semibold text-emerald-700 uppercase tracking-wider">
              Step 3 · Integrity Preserved
            </div>
            <p className="text-sm text-zinc-800 leading-relaxed">
              {editPlan.preservedIntegrityNote}
            </p>
          </div>
        </section>
      )}
    </div>
  );
}
