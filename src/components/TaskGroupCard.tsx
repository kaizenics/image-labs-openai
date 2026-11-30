import { memo, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  Check,
  CircleStop,
  ClipboardCopy,
  Copy,
  Download,
  Image as ImageIcon,
  ImageOff,
  Loader2,
  RotateCcw,
  SlidersHorizontal,
  StickyNote,
  Trash2,
  Wand2,
} from "lucide-react";
import { toast } from "sonner";
import { copyImage, copyText, downloadImage } from "../lib/download";
import { formatCostUsd } from "../lib/pricing";
import type { ImageTask } from "../types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import {
  DiffLine,
  IconAction,
  SelectBox,
  StarButton,
  StatusBadge,
  aspectRatioOf,
  checkerboard,
  isI18nKey,
  revealOnHover,
  startImageDrag,
} from "./TaskCard";
import { TaskMenu, useTaskActions } from "./taskActions";

interface TaskGroupCardProps {
  tasks: ImageTask[];
  selectedIds: ReadonlySet<string>;
  selecting: boolean;
  diff?: string[];
}

const metaClass = "font-mono text-xs tabular-nums text-muted-foreground";

export const TaskGroupCard = memo(function TaskGroupCard({ tasks, selectedIds, selecting, diff }: TaskGroupCardProps) {
  const { t } = useTranslation();
  const {
    preview: onPreview,
    retry: onRetry,
    cancel: onCancel,
    remove: onRemove,
    reuseParams: onReuseParams,
    editImage: onEditImage,
  } = useTaskActions();
  const [messageKey, setMessageKey] = useState("");
  const first = tasks[0];
  const done = tasks.filter((task) => task.status === "success").length;
  const failed = tasks.filter((task) => task.status === "error" || task.status === "cancelled");
  const active = tasks.filter((task) => task.status === "pending" || task.status === "running");
  const costs = tasks.flatMap((task) => (task.estimatedCostUsd != null ? [task.estimatedCostUsd] : []));
  const errorTextOf = (task: ImageTask) => (task.error ? (isI18nKey(task.error) ? t(task.error) : task.error) : "");

  async function handleCopyPrompt() {
    await copyText(first.prompt);
    setMessageKey("tasks.messages.promptCopied");
  }

  async function handleCopyImageFile(task: ImageTask) {
    if (!task.imageUrl) return;
    try {
      await copyImage(task.imageUrl);
      setMessageKey("tasks.messages.imageCopied");
    } catch {
      toast.error(t("tasks.messages.imageCopyFailed"));
    }
  }

  async function handleDownload(task: ImageTask) {
    if (!task.imageUrl) return;
    await downloadImage(task.imageUrl, `openai-image-${task.id.slice(0, 8)}`, task.imageMimeType);
    setMessageKey("tasks.messages.downloadStarted");
  }

  return (
    <article className="rounded-lg border bg-card p-4 text-card-foreground">
      <div className="mb-2 flex flex-wrap items-center gap-x-3 gap-y-2">
        <StatusBadge status={active.length ? "running" : failed.length ? "error" : "success"} live className="normal-case">
          {t("tasks.group.progress", { done, total: tasks.length })}
        </StatusBadge>
        <span className={metaClass}>{first.model}</span>
        <span className={metaClass}>{first.size}</span>
        {first.mode === "edit" ? (
          <Badge variant="outline" className="font-medium text-muted-foreground">
            {t("tasks.group.edit")}
          </Badge>
        ) : null}
        <time className={metaClass} dateTime={new Date(first.createdAt).toISOString()}>
          {new Date(first.createdAt).toLocaleString()}
        </time>
        {costs.length ? (
          <span className="font-mono text-xs tabular-nums text-foreground">
            {formatCostUsd(costs.reduce((sum, cost) => sum + cost, 0))}
          </span>
        ) : null}
      </div>

      <p className="mb-2 line-clamp-3 text-sm leading-6">{first.prompt}</p>
      <div className="mb-4">
        <DiffLine diff={diff} />
      </div>

      <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
        {tasks.map((task) => {
          const errorText = errorTextOf(task);
          const isActive = task.status === "pending" || task.status === "running";
          const isFailed = task.status === "error" || task.status === "cancelled";
          return (
            <li key={task.id} className="group/card flex flex-col gap-1">
              <div
                className={cn("relative overflow-hidden rounded-lg border bg-muted", selectedIds.has(task.id) && "ring-2 ring-brand")}
                style={{ aspectRatio: aspectRatioOf(task.size), ...(task.imageUrl && checkerboard) }}
              >
                {task.imageUrl ? (
                  <button
                    type="button"
                    className="size-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                    onClick={() => onPreview(task.imageUrl as string)}
                    aria-label={t("tasks.previewGeneratedImage")}
                  >
                    <img
                      className="size-full object-contain"
                      src={task.imageUrl}
                      alt={task.prompt}
                      loading="lazy"
                      onDragStart={(event) => startImageDrag(event, task.imageUrl as string)}
                    />
                  </button>
                ) : (
                  <>
                    {isActive ? <Skeleton className="absolute inset-0 rounded-none" /> : null}
                    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-3 text-center text-xs text-muted-foreground">
                      {isActive ? (
                        <Loader2 aria-hidden="true" className="size-5 animate-spin text-brand" />
                      ) : isFailed ? (
                        <ImageOff aria-hidden="true" className="size-5" />
                      ) : (
                        <ImageIcon aria-hidden="true" className="size-5" />
                      )}
                      <StatusBadge status={task.status}>{t(`tasks.status.${task.status}`)}</StatusBadge>
                      {errorText ? (
                        <span
                          className={`line-clamp-4 break-words ${task.status === "error" ? "text-destructive" : "text-warning"}`}
                          title={errorText}
                        >
                          {errorText}
                        </span>
                      ) : (
                        <span>
                          {task.status === "running"
                            ? t("tasks.generating")
                            : task.imageCached
                              ? t("tasks.restoringCachedImage")
                              : task.status === "success"
                                ? t("tasks.noImageYet")
                                : null}
                        </span>
                      )}
                    </div>
                  </>
                )}
                <div className="pointer-events-none absolute inset-x-1.5 top-1.5 flex items-center">
                  <span
                    className={cn(
                      "grid size-6 place-items-center rounded-md bg-background/85 backdrop-blur",
                      !selecting && revealOnHover,
                    )}
                  >
                    <SelectBox task={task} selected={selectedIds.has(task.id)} />
                  </span>
                  <span className={cn("ml-auto rounded-md bg-background/85 backdrop-blur", !task.starred && revealOnHover)}>
                    <StarButton task={task} />
                  </span>
                </div>
              </div>
              {task.note ? (
                <p className="flex items-start gap-1 text-xs text-muted-foreground" title={task.note}>
                  <StickyNote aria-hidden="true" className="mt-0.5 size-3 shrink-0" />
                  <span className="line-clamp-2 break-words">{task.note}</span>
                </p>
              ) : null}
              <div className="flex items-center gap-0.5">
                {isFailed ? (
                  <Button type="button" variant="outline" size="sm" className="h-7 px-2" onClick={() => onRetry(task.id)}>
                    <RotateCcw aria-hidden="true" className="!size-3.5" />
                    {t("tasks.actions.retry")}
                  </Button>
                ) : null}
                {isActive ? (
                  <IconAction label={t("tasks.actions.cancel")} icon={CircleStop} onClick={() => onCancel(task.id)} />
                ) : null}
                {task.imageUrl ? (
                  <>
                    <IconAction label={t("tasks.actions.download")} icon={Download} onClick={() => void handleDownload(task)} />
                    <IconAction label={t("tasks.actions.copyImage")} icon={ClipboardCopy} onClick={() => void handleCopyImageFile(task)} />
                    <IconAction
                      label={t("tasks.actions.editImage")}
                      icon={Wand2}
                      onClick={() => onEditImage(task.imageUrl as string)}
                    />
                  </>
                ) : null}
                <TaskMenu task={task} errorText={errorText} className="ml-auto size-8" />
              </div>
            </li>
          );
        })}
      </ul>

      {messageKey ? (
        <p role="status" className="mt-3 flex items-center gap-1.5 text-xs text-success">
          <Check aria-hidden="true" className="size-3.5" />
          {t(messageKey)}
        </p>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center gap-2 border-t pt-4">
        {failed.length ? (
          <Button type="button" variant="outline" size="sm" onClick={() => failed.forEach((task) => onRetry(task.id))}>
            <RotateCcw aria-hidden="true" />
            {t("tasks.group.retryFailed", { count: failed.length })}
          </Button>
        ) : null}
        {active.length ? (
          <Button type="button" variant="outline" size="sm" onClick={() => active.forEach((task) => onCancel(task.id))}>
            <CircleStop aria-hidden="true" />
            {t("tasks.group.cancelAll")}
          </Button>
        ) : null}
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => onReuseParams(tasks.find((task) => task.status === "success") ?? first)}
        >
          <SlidersHorizontal aria-hidden="true" />
          {t("tasks.actions.reuseParams")}
        </Button>
        <IconAction label={t("tasks.actions.copyPrompt")} icon={Copy} onClick={() => void handleCopyPrompt()} />
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="ml-auto text-muted-foreground hover:bg-destructive-soft hover:text-destructive"
          onClick={() => tasks.forEach((task) => onRemove(task.id))}
        >
          <Trash2 aria-hidden="true" />
          {t("tasks.group.deleteAll")}
        </Button>
      </div>
    </article>
  );
});
