import { createContext, useContext } from "react";
import { useTranslation } from "react-i18next";
import {
  BookmarkPlus,
  Bug,
  Copy,
  Cpu,
  Eraser,
  FileDown,
  ImageOff,
  Layers,
  Link,
  MoreHorizontal,
  Sparkles,
  Star,
  StickyNote,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { copyText, downloadText } from "../lib/download";
import type { ImageTask } from "../types";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";

export type QuickEdit = "removeBackground" | "enhance";

/** Drag data type for a result image dragged from the queue onto an input dropzone. */
export const DRAG_IMAGE_URL_TYPE = "application/x-image-labs-url";

export interface TaskActions {
  preview: (imageUrl: string) => void;
  retry: (id: string) => void;
  cancel: (id: string) => void;
  remove: (id: string) => void;
  clearImage: (id: string) => void;
  reuseParams: (task: ImageTask) => void;
  editImage: (imageUrl: string) => void;
  useAsPrompt: (text: string) => void;
  toggleStar: (task: ImageTask) => void;
  editNote: (task: ImageTask) => void;
  savePreset: (task: ImageTask) => void;
  variations: (task: ImageTask, count: number) => void;
  quickEdit: (task: ImageTask, kind: QuickEdit) => void;
  rerunWithModel: (task: ImageTask, model: string) => void;
  toggleSelect: (id: string, range: boolean) => void;
  /** Image models offered under "Run with model". */
  models: string[];
}

export const TaskActionsContext = createContext<TaskActions | null>(null);

export function useTaskActions() {
  const actions = useContext(TaskActionsContext);
  if (!actions) throw new Error("useTaskActions must be used inside TaskActionsContext");
  return actions;
}

export function formatTaskDebug(task: ImageTask, errorText: string) {
  return JSON.stringify(
    {
      id: task.id,
      status: task.status,
      error: errorText || undefined,
      model: task.model,
      size: task.size,
      responseFormat: task.responseFormat,
      imageCached: task.imageCached,
      imageSize: task.imageSize,
      outputText: task.outputText,
      debug: task.debug,
    },
    null,
    2,
  );
}

/** The ⋯ menu shared by single cards and group tiles. */
export function TaskMenu({ task, errorText, className }: { task: ImageTask; errorText: string; className?: string }) {
  const { t } = useTranslation();
  const actions = useTaskActions();
  const isVision = task.mode === "vision";
  const hasImage = Boolean(task.imageUrl);
  const hasOutputText = Boolean(task.outputText?.trim());
  const otherModels = actions.models.filter((model) => model !== task.model);

  async function copy(text: string, messageKey: string) {
    await copyText(text);
    toast.success(t(messageKey));
  }

  return (
    <DropdownMenu>
      <Tooltip>
        <TooltipTrigger asChild>
          <DropdownMenuTrigger asChild>
            <Button type="button" variant="ghost" size="icon" className={className ?? "size-8"} aria-label={t("tasks.actions.more")}>
              <MoreHorizontal aria-hidden="true" />
            </Button>
          </DropdownMenuTrigger>
        </TooltipTrigger>
        <TooltipContent>{t("tasks.actions.more")}</TooltipContent>
      </Tooltip>
      <DropdownMenuContent align="end" className="w-56">
        <DropdownMenuItem onSelect={() => actions.toggleStar(task)}>
          <Star aria-hidden="true" />
          {t(task.starred ? "tasks.actions.unstar" : "tasks.actions.star")}
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={() => actions.editNote(task)}>
          <StickyNote aria-hidden="true" />
          {t(task.note ? "tasks.actions.editNote" : "tasks.actions.addNote")}
        </DropdownMenuItem>
        {!isVision ? (
          <DropdownMenuItem onSelect={() => actions.savePreset(task)}>
            <BookmarkPlus aria-hidden="true" />
            {t("tasks.actions.savePreset")}
          </DropdownMenuItem>
        ) : null}

        {!isVision ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuSub>
              <DropdownMenuSubTrigger>
                <Layers aria-hidden="true" />
                {t("tasks.actions.variations")}
              </DropdownMenuSubTrigger>
              <DropdownMenuSubContent>
                {[1, 2, 4].map((count) => (
                  <DropdownMenuItem key={count} onSelect={() => actions.variations(task, count)}>
                    {t("tasks.actions.variationCount", { count })}
                  </DropdownMenuItem>
                ))}
              </DropdownMenuSubContent>
            </DropdownMenuSub>
            {otherModels.length ? (
              <DropdownMenuSub>
                <DropdownMenuSubTrigger>
                  <Cpu aria-hidden="true" />
                  {t("tasks.actions.runWithModel")}
                </DropdownMenuSubTrigger>
                <DropdownMenuSubContent>
                  {otherModels.map((model) => (
                    <DropdownMenuItem key={model} className="font-mono text-xs" onSelect={() => actions.rerunWithModel(task, model)}>
                      {model}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuSubContent>
              </DropdownMenuSub>
            ) : null}
            <DropdownMenuItem disabled={!hasImage} onSelect={() => actions.quickEdit(task, "removeBackground")}>
              <Eraser aria-hidden="true" />
              {t("tasks.actions.removeBackground")}
            </DropdownMenuItem>
            <DropdownMenuItem disabled={!hasImage} onSelect={() => actions.quickEdit(task, "enhance")}>
              <Sparkles aria-hidden="true" />
              {t("tasks.actions.enhance")}
            </DropdownMenuItem>
          </>
        ) : null}

        <DropdownMenuSeparator />
        {isVision ? (
          <>
            <DropdownMenuItem disabled={!hasOutputText} onSelect={() => void copy(task.outputText ?? "", "tasks.messages.outputCopied")}>
              <Copy aria-hidden="true" />
              {t("tasks.actions.copyOutput")}
            </DropdownMenuItem>
            <DropdownMenuItem
              disabled={!hasOutputText}
              onSelect={() => {
                downloadText(task.outputText ?? "", `openai-ocr-${task.id.slice(0, 8)}`);
                toast.success(t("tasks.messages.outputDownloadStarted"));
              }}
            >
              <FileDown aria-hidden="true" />
              {t("tasks.actions.downloadText")}
            </DropdownMenuItem>
          </>
        ) : (
          <DropdownMenuItem disabled={!hasImage} onSelect={() => void copy(task.imageUrl ?? "", "tasks.messages.imageUrlCopied")}>
            <Link aria-hidden="true" />
            {t("tasks.actions.copyImageUrl")}
          </DropdownMenuItem>
        )}
        <DropdownMenuItem onSelect={() => void copy(task.prompt, "tasks.messages.promptCopied")}>
          <Copy aria-hidden="true" />
          {t("tasks.actions.copyPrompt")}
        </DropdownMenuItem>
        <DropdownMenuItem disabled={!task.debug} onSelect={() => void copy(formatTaskDebug(task, errorText), "tasks.messages.debugCopied")}>
          <Bug aria-hidden="true" />
          {t("tasks.actions.copyDebug")}
        </DropdownMenuItem>
        {!isVision ? (
          <DropdownMenuItem
            disabled={!hasImage && !task.imageCached}
            onSelect={() => {
              actions.clearImage(task.id);
              toast.success(t("tasks.messages.imageCacheDeleted"));
            }}
          >
            <ImageOff aria-hidden="true" />
            {t("tasks.actions.deleteImageCache")}
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuSeparator />
        <DropdownMenuItem className="text-destructive focus:bg-destructive-soft focus:text-destructive" onSelect={() => actions.remove(task.id)}>
          <Trash2 aria-hidden="true" />
          {t("tasks.actions.delete")}
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
