"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2Icon } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { StickerUpload } from "@/components/stickerUpload";
import { StickerEmojiInput, parseStickerEmojiList } from "@/components/stickerEmojiInput";

const slugifyShortName = (value: string) =>
  value
    .trim()
    .replace(/[^A-Za-z0-9]+/g, "_")
    .replace(/^[^A-Za-z]+/, "")
    .replace(/_+/g, "_")
    .replace(/_+$/, "")
    .slice(0, 48);

const validateStickerFile = async (file: File, stickerType: "regular" | "custom_emoji") => {
  const extension = file.name.toLowerCase().split(".").pop();
  const maxSizeByExtension: Record<string, number> = {
    png: 512 * 1024,
    webp: 512 * 1024,
    tgs: 64 * 1024,
    webm: 256 * 1024,
  };
  const maxSize = extension ? maxSizeByExtension[extension] : undefined;
  if (!maxSize) {
    throw new Error("Choose a PNG, WEBP, TGS, or WEBM sticker file.");
  }

  const validateDimensions = (width: number, height: number) => {
    if (stickerType === "custom_emoji") {
      if (width !== 100 || height !== 100) {
        throw new Error("Custom emoji stickers must be 100×100 pixels.");
      }
    } else if (width > 512 || height > 512 || (width !== 512 && height !== 512)) {
      throw new Error(
        "Sticker dimensions must be at most 512×512 pixels, with one side exactly 512 pixels.",
      );
    }
  };

  if (extension === "webm") {
    const objectUrl = URL.createObjectURL(file);
    const video = document.createElement("video");
    video.preload = "metadata";
    video.src = objectUrl;
    try {
      await new Promise<void>((resolve, reject) => {
        video.onloadedmetadata = () => resolve();
        video.onerror = () => reject(new Error("Could not read WEBM video metadata."));
      });
      validateDimensions(video.videoWidth, video.videoHeight);
      if (!Number.isFinite(video.duration) || video.duration > 3) {
        throw new Error("Video stickers must be no longer than 3 seconds. Trim the video before upload.");
      }
    } finally {
      URL.revokeObjectURL(objectUrl);
    }
  }

  if (file.size > maxSize) {
    throw new Error(`This file exceeds Telegram's ${Math.round(maxSize / 1024)} KB limit.`);
  }

  if (extension === "png" || extension === "webp") {
    const bitmap = await createImageBitmap(file);
    try {
      validateDimensions(bitmap.width, bitmap.height);
    } finally {
      bitmap.close();
    }
  }
};

export const CreateStickerSetDialog = ({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onCreated: () => Promise<void>;
}) => {
  const router = useRouter();
  const [title, setTitle] = useState("");
  const [shortName, setShortName] = useState("");
  const [shortNameTouched, setShortNameTouched] = useState(false);
  const [stickerType, setStickerType] = useState<"regular" | "custom_emoji">("regular");
  const [stickerFile, setStickerFile] = useState<File | null>(null);
  const [emojiText, setEmojiText] = useState("😀");
  const [isCreating, setIsCreating] = useState(false);

  const resetForm = () => {
    setTitle("");
    setShortName("");
    setShortNameTouched(false);
    setStickerType("regular");
    setStickerFile(null);
    setEmojiText("😀");
  };

  const handleTitleChange = (nextTitle: string) => {
    setTitle(nextTitle);
    if (!shortNameTouched) {
      setShortName(slugifyShortName(nextTitle));
    }
  };

  const handleStickerTypeChange = (nextType: "regular" | "custom_emoji") => {
    if (nextType === stickerType) return;
    setStickerType(nextType);
    setStickerFile(null);
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const normalizedTitle = title.trim();
    if (!normalizedTitle || [...normalizedTitle].length > 64) {
      toast.error("Title must be between 1 and 64 characters.");
      return;
    }

    const normalizedShortName = shortName.trim();
    if (
      !normalizedShortName ||
      !/^[A-Za-z][A-Za-z0-9_]*$/.test(normalizedShortName) ||
      normalizedShortName.includes("__") ||
      normalizedShortName.endsWith("_")
    ) {
      toast.error(
        "Short name must start with a letter, use only English letters, numbers, and single underscores, and not end with an underscore.",
      );
      return;
    }

    if (!stickerFile) {
      toast.error("Choose the first sticker for your new set.");
      return;
    }

    const emojiList = parseStickerEmojiList(emojiText);
    if (emojiList.length < 1 || emojiList.length > 20) {
      toast.error("Enter between 1 and 20 emoji, separated by commas or spaces.");
      return;
    }

    setIsCreating(true);
    try {
      await validateStickerFile(stickerFile, stickerType);
      const formData = new FormData();
      formData.set("title", normalizedTitle);
      formData.set("shortName", normalizedShortName);
      formData.set("stickerType", stickerType);
      formData.set("emojiList", JSON.stringify(emojiList));
      formData.set("sticker", stickerFile);

      const response = await fetch("/api/sticker-set/create", {
        method: "POST",
        body: formData,
      });
      const result: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        const message =
          result &&
          typeof result === "object" &&
          "error" in result &&
          typeof result.error === "string"
            ? result.error
            : `Could not create sticker set (${response.status}).`;
        throw new Error(message);
      }

      const createdName =
        result &&
        typeof result === "object" &&
        "name" in result &&
        typeof result.name === "string"
          ? result.name
          : null;

      toast.success("Sticker set created.");
      resetForm();
      onOpenChange(false);

      try {
        await onCreated();
      } catch (refreshError) {
        console.error("Could not refresh sticker sets after creating:", refreshError);
      }

      if (createdName) {
        router.push(`/sticker-sets/${encodeURIComponent(createdName)}`);
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not create sticker set.");
    } finally {
      setIsCreating(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !isCreating) {
          resetForm();
        }
        if (!isCreating) {
          onOpenChange(nextOpen);
        }
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Create sticker set</DialogTitle>
          <DialogDescription>
            Choose a title, short link name, and your first sticker to create a new Telegram pack.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <div className="space-y-1.5">
            <Label htmlFor="create-sticker-set-title">Title</Label>
            <Input
              id="create-sticker-set-title"
              autoFocus
              value={title}
              onChange={(event) => handleTitleChange(event.target.value)}
              placeholder="My cool stickers"
              maxLength={64}
              disabled={isCreating}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="create-sticker-set-short-name">Short name (link)</Label>
            <Input
              id="create-sticker-set-short-name"
              value={shortName}
              onChange={(event) => {
                setShortNameTouched(true);
                setShortName(event.target.value);
              }}
              placeholder="my_cool_stickers"
              maxLength={48}
              disabled={isCreating}
              required
            />
            <p className="text-xs text-muted-foreground">
              English letters, numbers, and single underscores, starting with a letter. The bot suffix is added automatically.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label>Pack type</Label>
            <div className="grid grid-cols-2 gap-2">
              <Button
                type="button"
                variant={stickerType === "regular" ? "default" : "outline"}
                size="sm"
                disabled={isCreating}
                onClick={() => handleStickerTypeChange("regular")}
              >
                Regular stickers
              </Button>
              <Button
                type="button"
                variant={stickerType === "custom_emoji" ? "default" : "outline"}
                size="sm"
                disabled={isCreating}
                onClick={() => handleStickerTypeChange("custom_emoji")}
              >
                Custom emoji
              </Button>
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>First sticker</Label>
            <StickerUpload
              stickerType={stickerType}
              file={stickerFile}
              onFileChange={setStickerFile}
            />
            <p className="text-xs text-muted-foreground">
              Telegram requires at least one sticker to create a pack. Images are automatically resized to{" "}
              {stickerType === "custom_emoji" ? "100×100 px" : "512 px"}.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label>Emoji for first sticker</Label>
            <StickerEmojiInput
              value={emojiText}
              onChange={setEmojiText}
              label="Emoji list for first sticker"
              required
            />
          </div>

          <DialogFooter>
            <Button type="submit" disabled={isCreating}>
              {isCreating && <Loader2Icon className="animate-spin" aria-hidden="true" />}
              {isCreating ? "Creating…" : "Create sticker set"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
};
