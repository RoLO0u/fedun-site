"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Konva from "konva";
import {
  AlignCenterIcon,
  CheckIcon,
  CropIcon,
  FlipHorizontal2Icon,
  Maximize2Icon,
  Minimize2Icon,
  RotateCcwIcon,
  RotateCwIcon,
  Trash2Icon,
  TypeIcon,
  UploadIcon,
  XIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";
import { cn } from "@/lib/utils";

const STAGE_SIZE = 280;
const IMAGE_NODE_ID = "sticker-base-image";
const MIN_CROP_SIZE = 24;

const FONT_PRESETS = [
  { label: "Impact", family: "Impact, Haettenschweiler, 'Arial Narrow Bold', sans-serif", style: "normal" },
  { label: "Sans", family: "system-ui, -apple-system, BlinkMacSystemFont, sans-serif", style: "bold" },
  { label: "Rounded", family: "'Arial Rounded MT Bold', ui-rounded, system-ui, sans-serif", style: "bold" },
  { label: "Serif", family: "Georgia, 'Times New Roman', serif", style: "bold" },
  { label: "Mono", family: "ui-monospace, SFMono-Regular, Menlo, monospace", style: "bold" },
] as const;

const COLOR_SWATCHES = [
  "#ffffff",
  "#000000",
  "#ef4444",
  "#f97316",
  "#eab308",
  "#22c55e",
  "#3b82f6",
  "#a855f7",
  "#ec4899",
];

type CropAspect = "free" | "1:1" | "4:3" | "3:4";

const CROP_ASPECTS: Array<{ id: CropAspect; label: string; ratio: number | null }> = [
  { id: "free", label: "Free", ratio: null },
  { id: "1:1", label: "1:1", ratio: 1 },
  { id: "4:3", label: "4:3", ratio: 4 / 3 },
  { id: "3:4", label: "3:4", ratio: 3 / 4 },
];

type CropRect = {
  x: number;
  y: number;
  width: number;
  height: number;
};

type ImageTransformState = {
  x: number;
  y: number;
  scale: number;
  rotation: number;
  flipX: boolean;
};

type EditorTextLayer = {
  id: string;
  text: string;
  x: number;
  y: number;
  fontSize: number;
  fontFamily: string;
  fontStyle: string;
  fill: string;
  stroke: string;
  strokeWidth: number;
  rotation: number;
};

const createDefaultImageTransform = (): ImageTransformState => ({
  x: STAGE_SIZE / 2,
  y: STAGE_SIZE / 2,
  scale: 1,
  rotation: 0,
  flipX: false,
});

const createStarterTextLayer = (index: number, centered = false): EditorTextLayer => ({
  id: `text-${Date.now()}-${index}`,
  text: "Sticker text",
  x: STAGE_SIZE / 2 - 78,
  y: centered ? STAGE_SIZE / 2 - 18 : Math.min(STAGE_SIZE - 52, 20 + index * 34),
  fontSize: 30,
  fontFamily: FONT_PRESETS[0].family,
  fontStyle: FONT_PRESETS[0].style,
  fill: "#ffffff",
  stroke: "#000000",
  strokeWidth: 4,
  rotation: 0,
});

const getFittedDimensions = (naturalWidth: number, naturalHeight: number) => {
  const ratio = Math.min(STAGE_SIZE / naturalWidth, STAGE_SIZE / naturalHeight);
  return {
    width: Math.max(1, naturalWidth * ratio),
    height: Math.max(1, naturalHeight * ratio),
  };
};

export const StickerImageEditor = ({
  sourceFile,
  stickerType,
  fileSizeLabel,
  onReplaceFile,
  onClear,
  onCanvasChange,
}: {
  sourceFile: File | null;
  stickerType: string;
  fileSizeLabel?: string | null;
  onReplaceFile: () => void;
  onClear: () => void;
  onCanvasChange: (canvas: HTMLCanvasElement) => void;
}) => {
  const exportSize = stickerType === "custom_emoji" ? 100 : 512;
  const containerRef = useRef<HTMLDivElement | null>(null);
  const stageRef = useRef<Konva.Stage | null>(null);
  const layerRef = useRef<Konva.Layer | null>(null);
  const cropLayerRef = useRef<Konva.Layer | null>(null);
  const transformerRef = useRef<Konva.Transformer | null>(null);
  const imageNodeRef = useRef<Konva.Image | null>(null);
  const textNodesRef = useRef<Map<string, Konva.Text>>(new Map());
  const textInputRef = useRef<HTMLInputElement | null>(null);
  const onCanvasChangeRef = useRef(onCanvasChange);
  onCanvasChangeRef.current = onCanvasChange;

  const [loadedImage, setLoadedImage] = useState<HTMLImageElement | null>(null);
  const [crop, setCrop] = useState<CropRect | null>(null);
  const [isCropping, setIsCropping] = useState(false);
  const [cropAspect, setCropAspect] = useState<CropAspect>("free");
  const [draftCropBox, setDraftCropBox] = useState<CropRect | null>(null);
  const draftCropBoxRef = useRef<CropRect | null>(null);
  const [imageTransform, setImageTransform] = useState<ImageTransformState>(
    createDefaultImageTransform,
  );
  const [texts, setTexts] = useState<EditorTextLayer[]>(() =>
    sourceFile ? [] : [createStarterTextLayer(0, true)],
  );
  const [selectedId, setSelectedId] = useState<string | null>(() =>
    sourceFile ? IMAGE_NODE_ID : null,
  );
  const [renderTrigger, setRenderTrigger] = useState(0);

  // Initialize imperative Konva Stage, main Layer, crop Layer, and Transformer once
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const stage = new Konva.Stage({
      container,
      width: STAGE_SIZE,
      height: STAGE_SIZE,
    });
    const layer = new Konva.Layer();
    const cropLayer = new Konva.Layer({ visible: false });
    const transformer = new Konva.Transformer({
      keepRatio: true,
      enabledAnchors: ["top-left", "top-right", "bottom-left", "bottom-right"],
      rotateEnabled: true,
      boundBoxFunc: (oldBox, newBox) => {
        if (Math.abs(newBox.width) < 16 || Math.abs(newBox.height) < 16) {
          return oldBox;
        }
        return newBox;
      },
    });

    layer.add(transformer);
    stage.add(layer);
    stage.add(cropLayer);

    stage.on("mousedown touchstart", (event) => {
      if (event.target === stage) {
        setSelectedId(null);
      }
    });

    stageRef.current = stage;
    layerRef.current = layer;
    cropLayerRef.current = cropLayer;
    transformerRef.current = transformer;
    const textNodes = textNodesRef.current;

    return () => {
      textNodes.clear();
      imageNodeRef.current = null;
      transformerRef.current = null;
      cropLayerRef.current = null;
      layerRef.current = null;
      stageRef.current = null;
      stage.destroy();
    };
  }, []);

  // Load source image file into HTMLImageElement
  useEffect(() => {
    if (!sourceFile) {
      setLoadedImage(null);
      setCrop(null);
      setIsCropping(false);
      setDraftCropBox(null);
      draftCropBoxRef.current = null;
      setImageTransform(createDefaultImageTransform());
      setTexts((prev) => {
        if (prev.length > 0) return prev;
        const starter = createStarterTextLayer(0, true);
        setSelectedId(starter.id);
        return [starter];
      });
      return;
    }

    setCrop(null);
    setIsCropping(false);
    setDraftCropBox(null);
    draftCropBoxRef.current = null;
    setImageTransform(createDefaultImageTransform());
    setSelectedId(IMAGE_NODE_ID);

    const objectUrl = URL.createObjectURL(sourceFile);
    const img = new window.Image();
    img.onload = () => {
      setLoadedImage(img);
      setRenderTrigger((n) => n + 1);
    };
    img.src = objectUrl;
    return () => {
      URL.revokeObjectURL(objectUrl);
    };
  }, [sourceFile]);

  const fullImageDimensions = loadedImage
    ? getFittedDimensions(loadedImage.naturalWidth, loadedImage.naturalHeight)
    : { width: STAGE_SIZE, height: STAGE_SIZE };

  const activeSourceWidth = crop ? crop.width : (loadedImage?.naturalWidth ?? STAGE_SIZE);
  const activeSourceHeight = crop ? crop.height : (loadedImage?.naturalHeight ?? STAGE_SIZE);

  const baseDimensions = loadedImage
    ? getFittedDimensions(activeSourceWidth, activeSourceHeight)
    : { width: STAGE_SIZE, height: STAGE_SIZE };

  // Sync base image node
  useEffect(() => {
    const layer = layerRef.current;
    const transformer = transformerRef.current;
    if (!layer || !transformer) return;

    if (!loadedImage) {
      if (imageNodeRef.current) {
        imageNodeRef.current.destroy();
        imageNodeRef.current = null;
        layer.batchDraw();
      }
      return;
    }

    let node = imageNodeRef.current;
    if (!node) {
      node = new Konva.Image({
        id: IMAGE_NODE_ID,
        image: loadedImage,
        draggable: true,
      });
      node.on("click tap", () => setSelectedId(IMAGE_NODE_ID));
      node.on("dragend", () => {
        if (!node) return;
        setImageTransform((prev) => ({
          ...prev,
          x: node!.x(),
          y: node!.y(),
        }));
      });
      node.on("transformend", () => {
        if (!node) return;
        const nextScale = Math.max(0.15, Math.min(4, Math.abs(node.scaleY())));
        const nextFlipX = node.scaleX() < 0;
        setImageTransform({
          x: node.x(),
          y: node.y(),
          scale: Number(nextScale.toFixed(2)),
          rotation: node.rotation(),
          flipX: nextFlipX,
        });
      });
      layer.add(node);
      node.moveToBottom();
      imageNodeRef.current = node;
    }

    node.setAttrs({
      image: loadedImage,
      crop: crop ?? {
        x: 0,
        y: 0,
        width: loadedImage.naturalWidth,
        height: loadedImage.naturalHeight,
      },
      x: imageTransform.x,
      y: imageTransform.y,
      width: baseDimensions.width,
      height: baseDimensions.height,
      offsetX: baseDimensions.width / 2,
      offsetY: baseDimensions.height / 2,
      scaleX: imageTransform.scale * (imageTransform.flipX ? -1 : 1),
      scaleY: imageTransform.scale,
      rotation: imageTransform.rotation,
    });
    transformer.moveToTop();
    layer.batchDraw();
  }, [loadedImage, crop, imageTransform, baseDimensions.width, baseDimensions.height]);

  // Sync text layer nodes
  useEffect(() => {
    const layer = layerRef.current;
    const transformer = transformerRef.current;
    if (!layer || !transformer) return;

    const currentIds = new Set(texts.map((item) => item.id));
    for (const [id, node] of textNodesRef.current.entries()) {
      if (!currentIds.has(id)) {
        node.destroy();
        textNodesRef.current.delete(id);
      }
    }

    for (const textItem of texts) {
      let node = textNodesRef.current.get(textItem.id);
      if (!node) {
        const textId = textItem.id;
        node = new Konva.Text({
          id: textId,
          draggable: true,
          fillAfterStrokeEnabled: true,
          lineJoin: "round",
        });
        node.on("click tap", () => setSelectedId(textId));
        node.on("dblclick dbltap", () => {
          setSelectedId(textId);
          textInputRef.current?.focus();
          textInputRef.current?.select();
        });
        node.on("dragend", () => {
          if (!node) return;
          setTexts((prev) =>
            prev.map((item) =>
              item.id === textId ? { ...item, x: node!.x(), y: node!.y() } : item,
            ),
          );
        });
        node.on("transformend", () => {
          if (!node) return;
          const scaleY = Math.abs(node.scaleY());
          node.scaleX(1);
          node.scaleY(1);
          setTexts((prev) =>
            prev.map((item) =>
              item.id === textId
                ? {
                    ...item,
                    x: node!.x(),
                    y: node!.y(),
                    fontSize: Math.max(12, Math.min(120, Math.round(item.fontSize * scaleY))),
                    rotation: node!.rotation(),
                  }
                : item,
            ),
          );
        });
        layer.add(node);
        textNodesRef.current.set(textId, node);
      }

      node.setAttrs({
        text: textItem.text,
        x: textItem.x,
        y: textItem.y,
        fontSize: textItem.fontSize,
        fontFamily: textItem.fontFamily,
        fontStyle: textItem.fontStyle,
        fill: textItem.fill,
        stroke: textItem.strokeWidth > 0 ? textItem.stroke : undefined,
        strokeWidth: textItem.strokeWidth * 2,
        rotation: textItem.rotation,
      });
    }

    transformer.moveToTop();
    layer.batchDraw();
  }, [texts]);

  // Sync Transformer selection
  useEffect(() => {
    const transformer = transformerRef.current;
    const layer = layerRef.current;
    if (!transformer || !layer) return;

    if (isCropping) {
      transformer.nodes([]);
    } else if (selectedId === IMAGE_NODE_ID && imageNodeRef.current) {
      transformer.nodes([imageNodeRef.current]);
    } else if (selectedId && textNodesRef.current.has(selectedId)) {
      transformer.nodes([textNodesRef.current.get(selectedId)!]);
    } else {
      transformer.nodes([]);
    }
    transformer.moveToTop();
    layer.batchDraw();
  }, [selectedId, isCropping, loadedImage, texts, imageTransform]);

  // Render interactive crop overlay layer when in crop mode
  useEffect(() => {
    const mainLayer = layerRef.current;
    const cropLayer = cropLayerRef.current;
    if (!mainLayer || !cropLayer) return;

    cropLayer.destroyChildren();

    if (!isCropping || !loadedImage || !draftCropBox) {
      mainLayer.visible(true);
      cropLayer.visible(false);
      mainLayer.batchDraw();
      cropLayer.batchDraw();
      return;
    }

    mainLayer.visible(false);
    cropLayer.visible(true);

    const imgLeft = (STAGE_SIZE - fullImageDimensions.width) / 2;
    const imgTop = (STAGE_SIZE - fullImageDimensions.height) / 2;
    const imgRight = imgLeft + fullImageDimensions.width;
    const imgBottom = imgTop + fullImageDimensions.height;

    const previewImage = new Konva.Image({
      image: loadedImage,
      x: imgLeft,
      y: imgTop,
      width: fullImageDimensions.width,
      height: fullImageDimensions.height,
      listening: false,
    });

    const maskColor = "rgba(0, 0, 0, 0.58)";
    const topMask = new Konva.Rect({ fill: maskColor, listening: false });
    const bottomMask = new Konva.Rect({ fill: maskColor, listening: false });
    const leftMask = new Konva.Rect({ fill: maskColor, listening: false });
    const rightMask = new Konva.Rect({ fill: maskColor, listening: false });

    const cropRect: Konva.Rect = new Konva.Rect({
      x: draftCropBox.x,
      y: draftCropBox.y,
      width: draftCropBox.width,
      height: draftCropBox.height,
      stroke: "#ffffff",
      strokeWidth: 1.5,
      dash: [5, 4],
      draggable: true,
      dragBoundFunc: (pos) => {
        const w = cropRect.width() * cropRect.scaleX();
        const h = cropRect.height() * cropRect.scaleY();
        return {
          x: Math.max(imgLeft, Math.min(imgRight - w, pos.x)),
          y: Math.max(imgTop, Math.min(imgBottom - h, pos.y)),
        };
      },
    });

    const syncMasks = () => {
      const cx = cropRect.x();
      const cy = cropRect.y();
      const cw = cropRect.width() * cropRect.scaleX();
      const ch = cropRect.height() * cropRect.scaleY();
      topMask.setAttrs({ x: 0, y: 0, width: STAGE_SIZE, height: Math.max(0, cy) });
      bottomMask.setAttrs({
        x: 0,
        y: cy + ch,
        width: STAGE_SIZE,
        height: Math.max(0, STAGE_SIZE - (cy + ch)),
      });
      leftMask.setAttrs({ x: 0, y: cy, width: Math.max(0, cx), height: Math.max(0, ch) });
      rightMask.setAttrs({
        x: cx + cw,
        y: cy,
        width: Math.max(0, STAGE_SIZE - (cx + cw)),
        height: Math.max(0, ch),
      });
    };

    const commitDraft = () => {
      const w = Math.max(MIN_CROP_SIZE, cropRect.width() * cropRect.scaleX());
      const h = Math.max(MIN_CROP_SIZE, cropRect.height() * cropRect.scaleY());
      cropRect.scaleX(1);
      cropRect.scaleY(1);
      const clampedX = Math.max(imgLeft, Math.min(imgRight - w, cropRect.x()));
      const clampedY = Math.max(imgTop, Math.min(imgBottom - h, cropRect.y()));
      const clampedW = Math.min(w, imgRight - clampedX);
      const clampedH = Math.min(h, imgBottom - clampedY);
      cropRect.setAttrs({
        x: clampedX,
        y: clampedY,
        width: clampedW,
        height: clampedH,
      });
      syncMasks();
      const nextBox = { x: clampedX, y: clampedY, width: clampedW, height: clampedH };
      draftCropBoxRef.current = nextBox;
      setDraftCropBox(nextBox);
      cropLayer.batchDraw();
    };

    cropRect.on("dragmove", () => {
      syncMasks();
      cropLayer.batchDraw();
    });
    cropRect.on("dragend", commitDraft);
    cropRect.on("transform", () => {
      syncMasks();
      cropLayer.batchDraw();
    });
    cropRect.on("transformend", commitDraft);

    const keepRatio = cropAspect !== "free";
    const cropTransformer = new Konva.Transformer({
      nodes: [cropRect],
      rotateEnabled: false,
      keepRatio,
      flipEnabled: false,
      borderStroke: "#ffffff",
      anchorStroke: "#ffffff",
      anchorFill: "#0f172a",
      anchorSize: 9,
      enabledAnchors: keepRatio
        ? ["top-left", "top-right", "bottom-left", "bottom-right"]
        : [
            "top-left",
            "top-center",
            "top-right",
            "middle-right",
            "bottom-right",
            "bottom-center",
            "bottom-left",
            "middle-left",
          ],
      boundBoxFunc: (oldBox, newBox) => {
        if (newBox.width < MIN_CROP_SIZE || newBox.height < MIN_CROP_SIZE) {
          return oldBox;
        }
        if (keepRatio) {
          if (
            newBox.x < imgLeft - 0.5 ||
            newBox.y < imgTop - 0.5 ||
            newBox.x + newBox.width > imgRight + 0.5 ||
            newBox.y + newBox.height > imgBottom + 0.5
          ) {
            return oldBox;
          }
          return newBox;
        }
        const left = Math.max(imgLeft, newBox.x);
        const top = Math.max(imgTop, newBox.y);
        const right = Math.min(imgRight, newBox.x + newBox.width);
        const bottom = Math.min(imgBottom, newBox.y + newBox.height);
        const width = right - left;
        const height = bottom - top;
        if (width < MIN_CROP_SIZE || height < MIN_CROP_SIZE) {
          return oldBox;
        }
        return { ...newBox, x: left, y: top, width, height };
      },
    });

    syncMasks();
    cropLayer.add(previewImage, topMask, bottomMask, leftMask, rightMask, cropRect, cropTransformer);
    cropLayer.batchDraw();
  }, [isCropping, loadedImage, cropAspect, draftCropBox, fullImageDimensions.width, fullImageDimensions.height]);

  const exportCurrentCanvas = useCallback(() => {
    const stage = stageRef.current;
    const layer = layerRef.current;
    if (!stage || !layer || isCropping) return;
    if (sourceFile && !loadedImage) return;

    const transformer = transformerRef.current;
    const previousVisibility = transformer?.visible() ?? true;
    try {
      if (transformer) {
        transformer.visible(false);
        layer.draw();
      }

      const stageCanvas = stage.toCanvas({
        pixelRatio: exportSize / STAGE_SIZE,
      });

      const outputCanvas = document.createElement("canvas");
      outputCanvas.width = exportSize;
      outputCanvas.height = exportSize;
      const context = outputCanvas.getContext("2d", { alpha: true });
      if (!context) return;
      context.imageSmoothingEnabled = true;
      context.imageSmoothingQuality = "high";
      context.drawImage(stageCanvas, 0, 0, exportSize, exportSize);

      onCanvasChangeRef.current(outputCanvas);
    } finally {
      if (transformer) {
        transformer.visible(previousVisibility);
        layer.draw();
      }
    }
  }, [exportSize, isCropping, loadedImage, sourceFile]);

  useEffect(() => {
    if (isCropping) return;
    if (sourceFile && !loadedImage) return;
    if (!sourceFile && texts.length === 0) return;

    const timeout = window.setTimeout(() => {
      exportCurrentCanvas();
    }, 180);

    return () => window.clearTimeout(timeout);
  }, [exportCurrentCanvas, isCropping, crop, imageTransform, texts, loadedImage, sourceFile, renderTrigger]);

  const selectedText = !isCropping ? (texts.find((layer) => layer.id === selectedId) ?? null) : null;

  const deleteSelectedText = useCallback(() => {
    if (!selectedId || selectedId === IMAGE_NODE_ID) return;
    setTexts((prev) => prev.filter((item) => item.id !== selectedId));
    setSelectedId(sourceFile ? IMAGE_NODE_ID : null);
  }, [selectedId, sourceFile]);

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (isCropping) return;
      if (event.key !== "Delete" && event.key !== "Backspace") return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable)
      ) {
        return;
      }
      if (selectedId && selectedId !== IMAGE_NODE_ID) {
        event.preventDefault();
        deleteSelectedText();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isCropping, selectedId, deleteSelectedText]);

  const updateSelectedText = (patch: Partial<EditorTextLayer>) => {
    if (!selectedId || selectedId === IMAGE_NODE_ID) return;
    setTexts((prev) =>
      prev.map((layer) => (layer.id === selectedId ? { ...layer, ...patch } : layer)),
    );
  };

  const handleStartCrop = () => {
    if (!loadedImage) return;
    const imgLeft = (STAGE_SIZE - fullImageDimensions.width) / 2;
    const imgTop = (STAGE_SIZE - fullImageDimensions.height) / 2;
    const initialBox: CropRect = crop
      ? {
          x: imgLeft + (crop.x / loadedImage.naturalWidth) * fullImageDimensions.width,
          y: imgTop + (crop.y / loadedImage.naturalHeight) * fullImageDimensions.height,
          width: Math.max(
            MIN_CROP_SIZE,
            (crop.width / loadedImage.naturalWidth) * fullImageDimensions.width,
          ),
          height: Math.max(
            MIN_CROP_SIZE,
            (crop.height / loadedImage.naturalHeight) * fullImageDimensions.height,
          ),
        }
      : {
          x: imgLeft,
          y: imgTop,
          width: fullImageDimensions.width,
          height: fullImageDimensions.height,
        };
    setCropAspect("free");
    draftCropBoxRef.current = initialBox;
    setDraftCropBox(initialBox);
    setIsCropping(true);
  };

  const handleSelectCropAspect = (aspect: CropAspect) => {
    setCropAspect(aspect);
    const preset = CROP_ASPECTS.find((item) => item.id === aspect);
    if (!preset?.ratio || !loadedImage) return;

    const imgLeft = (STAGE_SIZE - fullImageDimensions.width) / 2;
    const imgTop = (STAGE_SIZE - fullImageDimensions.height) / 2;
    let width = fullImageDimensions.width;
    let height = width / preset.ratio;
    if (height > fullImageDimensions.height) {
      height = fullImageDimensions.height;
      width = height * preset.ratio;
    }
    const nextBox = {
      x: imgLeft + (fullImageDimensions.width - width) / 2,
      y: imgTop + (fullImageDimensions.height - height) / 2,
      width,
      height,
    };
    draftCropBoxRef.current = nextBox;
    setDraftCropBox(nextBox);
  };

  const handleApplyCrop = () => {
    const box = draftCropBoxRef.current ?? draftCropBox;
    if (!loadedImage || !box) {
      setIsCropping(false);
      return;
    }

    const imgLeft = (STAGE_SIZE - fullImageDimensions.width) / 2;
    const imgTop = (STAGE_SIZE - fullImageDimensions.height) / 2;
    const scaleX = loadedImage.naturalWidth / fullImageDimensions.width;
    const scaleY = loadedImage.naturalHeight / fullImageDimensions.height;

    const x = Math.max(0, Math.min(loadedImage.naturalWidth - 1, Math.round((box.x - imgLeft) * scaleX)));
    const y = Math.max(0, Math.min(loadedImage.naturalHeight - 1, Math.round((box.y - imgTop) * scaleY)));
    const width = Math.max(1, Math.min(loadedImage.naturalWidth - x, Math.round(box.width * scaleX)));
    const height = Math.max(1, Math.min(loadedImage.naturalHeight - y, Math.round(box.height * scaleY)));

    const isFullImage =
      x <= 1 &&
      y <= 1 &&
      width >= loadedImage.naturalWidth - 2 &&
      height >= loadedImage.naturalHeight - 2;

    setCrop(isFullImage ? null : { x, y, width, height });
    setImageTransform((prev) => ({
      ...prev,
      x: STAGE_SIZE / 2,
      y: STAGE_SIZE / 2,
      scale: 1,
    }));
    setIsCropping(false);
    setSelectedId(IMAGE_NODE_ID);
    setRenderTrigger((n) => n + 1);
  };

  const handleClearCrop = () => {
    setCrop(null);
    setIsCropping(false);
    setImageTransform((prev) => ({
      ...prev,
      x: STAGE_SIZE / 2,
      y: STAGE_SIZE / 2,
      scale: 1,
    }));
    setSelectedId(IMAGE_NODE_ID);
    setRenderTrigger((n) => n + 1);
  };

  const handleAddText = () => {
    if (isCropping) setIsCropping(false);
    const newLayer = createStarterTextLayer(texts.length, !sourceFile && texts.length === 0);
    setTexts((prev) => [...prev, newLayer]);
    setSelectedId(newLayer.id);
    window.requestAnimationFrame(() => {
      textInputRef.current?.focus();
      textInputRef.current?.select();
    });
  };

  const handleFitImage = () => {
    setImageTransform((prev) => ({
      ...prev,
      x: STAGE_SIZE / 2,
      y: STAGE_SIZE / 2,
      scale: 1,
    }));
    setSelectedId(IMAGE_NODE_ID);
  };

  const handleFillImage = () => {
    if (!loadedImage) return;
    const coverScale = Math.max(
      STAGE_SIZE / baseDimensions.width,
      STAGE_SIZE / baseDimensions.height,
    );
    setImageTransform((prev) => ({
      ...prev,
      x: STAGE_SIZE / 2,
      y: STAGE_SIZE / 2,
      scale: Number(coverScale.toFixed(2)),
    }));
    setSelectedId(IMAGE_NODE_ID);
  };

  const handleCenterImage = () => {
    setImageTransform((prev) => ({
      ...prev,
      x: STAGE_SIZE / 2,
      y: STAGE_SIZE / 2,
    }));
    setSelectedId(IMAGE_NODE_ID);
  };

  const handleRotate90 = () => {
    setImageTransform((prev) => ({
      ...prev,
      rotation: (prev.rotation + 90) % 360,
    }));
    setSelectedId(IMAGE_NODE_ID);
  };

  const handleFlipX = () => {
    setImageTransform((prev) => ({
      ...prev,
      flipX: !prev.flipX,
    }));
    setSelectedId(IMAGE_NODE_ID);
  };

  const handleReset = () => {
    setCrop(null);
    setIsCropping(false);
    setImageTransform(createDefaultImageTransform());
    if (sourceFile) {
      setTexts([]);
      setSelectedId(IMAGE_NODE_ID);
    } else {
      const starter = createStarterTextLayer(0, true);
      setTexts([starter]);
      setSelectedId(starter.id);
    }
  };

  const draftPixelDimensions = (() => {
    if (!loadedImage || !draftCropBox) return null;
    const scaleX = loadedImage.naturalWidth / fullImageDimensions.width;
    const scaleY = loadedImage.naturalHeight / fullImageDimensions.height;
    return {
      width: Math.max(1, Math.round(draftCropBox.width * scaleX)),
      height: Math.max(1, Math.round(draftCropBox.height * scaleY)),
    };
  })();

  return (
    <div className="flex flex-col gap-3 rounded-lg border bg-muted/15 p-3">
      <div className="flex min-h-8 flex-wrap items-center justify-between gap-1">
        <div className="flex flex-wrap items-center gap-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="px-2"
            disabled={isCropping}
            onClick={handleAddText}
          >
            <TypeIcon className="size-4" aria-hidden="true" />
            Text
          </Button>
          {sourceFile && (
            <>
              <Button
                type="button"
                variant={isCropping ? "default" : "outline"}
                size="sm"
                className="px-2"
                disabled={!loadedImage}
                onClick={() => (isCropping ? setIsCropping(false) : handleStartCrop())}
              >
                <CropIcon className="size-4" aria-hidden="true" />
                Crop
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="px-2"
                disabled={isCropping}
                onClick={handleFitImage}
                title="Fit image inside frame"
              >
                <Minimize2Icon className="size-4" aria-hidden="true" />
                Fit
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="px-2"
                disabled={isCropping}
                onClick={handleFillImage}
                title="Fill frame"
              >
                <Maximize2Icon className="size-4" aria-hidden="true" />
                Fill
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                disabled={isCropping}
                onClick={handleCenterImage}
                aria-label="Center image"
                title="Center image"
              >
                <AlignCenterIcon className="size-4" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                disabled={isCropping}
                onClick={handleRotate90}
                aria-label="Rotate 90 degrees"
                title="Rotate 90°"
              >
                <RotateCwIcon className="size-4" aria-hidden="true" />
              </Button>
              <Button
                type="button"
                variant="outline"
                size="icon-sm"
                disabled={isCropping}
                onClick={handleFlipX}
                aria-label="Flip horizontally"
                title="Flip horizontally"
              >
                <FlipHorizontal2Icon className="size-4" aria-hidden="true" />
              </Button>
            </>
          )}
        </div>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={handleReset}
            aria-label="Reset edits"
            title="Reset edits"
          >
            <RotateCcwIcon className="size-4" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onReplaceFile}
            aria-label="Choose another image"
            title="Choose another image"
          >
            <UploadIcon className="size-4" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            onClick={onClear}
            aria-label="Clear selection"
            title="Clear selection"
          >
            <XIcon className="size-4" aria-hidden="true" />
          </Button>
        </div>
      </div>

      <div className="flex flex-col items-center gap-1.5">
        <div
          ref={containerRef}
          className="relative overflow-hidden rounded-lg border shadow-xs"
          style={{
            width: STAGE_SIZE,
            height: STAGE_SIZE,
            backgroundImage:
              "linear-gradient(45deg, color-mix(in srgb, currentColor 10%, transparent) 25%, transparent 25%), linear-gradient(-45deg, color-mix(in srgb, currentColor 10%, transparent) 25%, transparent 25%), linear-gradient(45deg, transparent 75%, color-mix(in srgb, currentColor 10%, transparent) 75%), linear-gradient(-45deg, transparent 75%, color-mix(in srgb, currentColor 10%, transparent) 75%)",
            backgroundSize: "16px 16px",
            backgroundPosition: "0 0, 0 8px, 8px -8px, -8px 0px",
          }}
        />
        <p className="text-xs text-muted-foreground">
          {isCropping
            ? `Drag the edges or corners to crop${draftPixelDimensions ? ` · ${draftPixelDimensions.width}×${draftPixelDimensions.height} px` : ""}`
            : `${exportSize}×${exportSize} px${fileSizeLabel ? ` · ${fileSizeLabel}` : ""} · Drag handles to resize or rotate`}
        </p>
      </div>

      {/* Fixed-height inspector prevents layout jitter when selecting/deselecting text or toggling crop */}
      <div className="h-[252px] overflow-y-auto rounded-md border bg-background p-3">
        {isCropping ? (
          <div className="flex h-full flex-col justify-between gap-3">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium">Crop aspect ratio</span>
                {crop && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 px-2 text-xs"
                    onClick={handleClearCrop}
                  >
                    Reset crop
                  </Button>
                )}
              </div>
              <div className="flex flex-wrap gap-1.5">
                {CROP_ASPECTS.map((aspect) => (
                  <Button
                    key={aspect.id}
                    type="button"
                    size="sm"
                    variant={cropAspect === aspect.id ? "default" : "outline"}
                    className="h-8 px-3 text-xs"
                    onClick={() => handleSelectCropAspect(aspect.id)}
                  >
                    {aspect.label}
                  </Button>
                ))}
              </div>
              <p className="text-xs text-muted-foreground">
                Move or resize the white frame over the part of the image you want to keep. You can re-crop or reset later without losing quality.
              </p>
            </div>
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setIsCropping(false)}>
                Cancel
              </Button>
              <Button type="button" size="sm" onClick={handleApplyCrop}>
                <CheckIcon className="size-4" aria-hidden="true" />
                Apply crop
              </Button>
            </div>
          </div>
        ) : selectedText ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="sticker-editor-text-input" className="text-xs font-medium">
                Selected text
              </Label>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                className="h-7 px-2 text-destructive hover:bg-destructive/10 hover:text-destructive"
                onClick={deleteSelectedText}
              >
                <Trash2Icon className="size-3.5" aria-hidden="true" />
                Remove
              </Button>
            </div>

            <Input
              ref={textInputRef}
              id="sticker-editor-text-input"
              value={selectedText.text}
              onChange={(event) => updateSelectedText({ text: event.target.value })}
              placeholder="Enter sticker text"
            />

            <div className="flex flex-wrap gap-1.5">
              {FONT_PRESETS.map((preset) => (
                <Button
                  key={preset.label}
                  type="button"
                  size="sm"
                  variant={selectedText.fontFamily === preset.family ? "default" : "outline"}
                  className="h-7 px-2.5 text-xs"
                  onClick={() =>
                    updateSelectedText({
                      fontFamily: preset.family,
                      fontStyle: preset.style,
                    })
                  }
                >
                  {preset.label}
                </Button>
              ))}
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span>Text size</span>
                  <span className="text-muted-foreground">{selectedText.fontSize}px</span>
                </div>
                <Slider
                  value={[selectedText.fontSize]}
                  min={12}
                  max={96}
                  step={1}
                  onValueChange={([value]) => updateSelectedText({ fontSize: value })}
                />
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between text-xs">
                  <span>Outline</span>
                  <span className="text-muted-foreground">{selectedText.strokeWidth}px</span>
                </div>
                <Slider
                  value={[selectedText.strokeWidth]}
                  min={0}
                  max={12}
                  step={1}
                  onValueChange={([value]) => updateSelectedText({ strokeWidth: value })}
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <span className="text-xs">Text color</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {COLOR_SWATCHES.map((swatch) => (
                    <button
                      key={`fill-${swatch}`}
                      type="button"
                      aria-label={`Text color ${swatch}`}
                      onClick={() => updateSelectedText({ fill: swatch })}
                      className={cn(
                        "size-5 rounded-full border transition-transform hover:scale-110",
                        selectedText.fill.toLowerCase() === swatch && "ring-2 ring-primary ring-offset-1",
                      )}
                      style={{ backgroundColor: swatch }}
                    />
                  ))}
                  <input
                    type="color"
                    aria-label="Custom text color"
                    value={selectedText.fill}
                    onChange={(event) => updateSelectedText({ fill: event.target.value })}
                    className="size-5 cursor-pointer rounded border bg-transparent p-0"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <span className="text-xs">Outline color</span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {COLOR_SWATCHES.slice(0, 6).map((swatch) => (
                    <button
                      key={`stroke-${swatch}`}
                      type="button"
                      aria-label={`Outline color ${swatch}`}
                      onClick={() => updateSelectedText({ stroke: swatch })}
                      className={cn(
                        "size-5 rounded-full border transition-transform hover:scale-110",
                        selectedText.stroke.toLowerCase() === swatch && "ring-2 ring-primary ring-offset-1",
                      )}
                      style={{ backgroundColor: swatch }}
                    />
                  ))}
                  <input
                    type="color"
                    aria-label="Custom outline color"
                    value={selectedText.stroke}
                    onChange={(event) => updateSelectedText({ stroke: event.target.value })}
                    className="size-5 cursor-pointer rounded border bg-transparent p-0"
                  />
                </div>
              </div>
            </div>
          </div>
        ) : sourceFile ? (
          <div className="flex h-full flex-col justify-between gap-3">
            <div className="space-y-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium">Image size</span>
                  <span className="text-muted-foreground">
                    {Math.round(imageTransform.scale * 100)}%
                  </span>
                </div>
                <Slider
                  value={[Math.round(imageTransform.scale * 100)]}
                  min={20}
                  max={300}
                  step={1}
                  onValueChange={([value]) => {
                    setImageTransform((prev) => ({ ...prev, scale: value / 100 }));
                    setSelectedId(IMAGE_NODE_ID);
                  }}
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium">Rotation</span>
                  <span className="text-muted-foreground">
                    {Math.round(((imageTransform.rotation % 360) + 360) % 360)}°
                  </span>
                </div>
                <Slider
                  value={[Math.round(((imageTransform.rotation % 360) + 360) % 360)]}
                  min={0}
                  max={359}
                  step={1}
                  onValueChange={([value]) => {
                    setImageTransform((prev) => ({ ...prev, rotation: value }));
                    setSelectedId(IMAGE_NODE_ID);
                  }}
                />
              </div>

              {crop && (
                <div className="flex items-center justify-between rounded-md border bg-muted/30 px-2.5 py-1.5 text-xs">
                  <span className="text-muted-foreground">
                    Cropped to {crop.width}×{crop.height} px
                  </span>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-6 px-2 text-xs"
                    onClick={handleClearCrop}
                  >
                    Reset crop
                  </Button>
                </div>
              )}
            </div>

            <p className="text-xs text-muted-foreground">
              Click any text layer on the canvas to edit its style, or click <strong>Add text</strong> or <strong>Crop</strong> above.
            </p>
          </div>
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center text-xs text-muted-foreground">
            <p>Select a text layer on the canvas to edit it, or add a new one.</p>
            <Button type="button" variant="outline" size="sm" onClick={handleAddText}>
              <TypeIcon className="size-4" aria-hidden="true" />
              Add text
            </Button>
          </div>
        )}
      </div>
    </div>
  );
};
