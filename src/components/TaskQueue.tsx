import { memo, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { ChevronDown, Download, GitCompareArrows, ImagePlus, Loader2, Search, Star, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import type { ImageTask } from "../types";
import { groupTasks } from "../lib/taskGroups";
import { describeTaskDiff } from "../lib/taskDiff";
import { formatCostUsd } from "../lib/pricing";
import { downloadLibraryZip } from "../lib/libraryExport";
import { STORAGE_KEYS } from "../lib/storage";
import { useImageTags } from "../hooks/useImageTags";
import { useLocalStorage } from "../hooks/useLocalStorage";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { cn } from "@/lib/utils";
import { TaskCard } from "./TaskCard";
import { TaskGroupCard } from "./TaskGroupCard";
import { Notice } from "./Notice";
import { CostSummary } from "./CostSummary";
import { Chip } from "./Chip";
import { TagMenu } from "./TagMenu";
import { CompareDialog, type CompareImage } from "./CompareDialog";
import { TaskActionsContext, type TaskActions } from "./taskActions";

const MAX_RENDERED_TASKS = 200;
const NOTE_LIMIT = 500;
const GROUP_BY_DAY_KEY = `${STORAGE_KEYS.tasks}:group-by-day`;

type StatusFilter = "all" | "success" | "failed" | "active";
const STATUS_FILTERS: StatusFilter[] = ["all", "success", "failed", "active"];

/** Actions App owns; the queue adds preview, notes and selection itself. */
export type QueueActions = Omit<TaskActions, "preview" | "editNote" | "toggleSelect">;

interface TaskQueueProps {
  tasks: ImageTask[];
  actions: QueueActions;
  onPreview: (imageUrl: string, gallery: string[], ids: string[]) => void;
  onPatchTask: (id: string, patch: Pick<ImageTask, "starred" | "note">) => void;
}

function matchesStatus(task: ImageTask, filter: StatusFilter) {
  if (filter === "success") return task.status === "success";
  if (filter === "failed") return task.status === "error" || task.status === "cancelled";
  if (filter === "active") return task.status === "pending" || task.status === "running";
  return true;
}

function sumCost(tasks: ImageTask[]) {
  return tasks.reduce((sum, task) => sum + (task.estimatedCostUsd ?? 0), 0);
}

function dayKey(timestamp: number) {
  return new Date(timestamp).toDateString();
}

export const TaskQueue = memo(function TaskQueue({ tasks, actions, onPreview, onPatchTask }: TaskQueueProps) {
  const { t } = useTranslation();
  const { tagsById, allTags, toggleTag } = useImageTags();
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [starredOnly, setStarredOnly] = useState(false);
  const [modelFilter, setModelFilter] = useState("all");
  const [groupByDay, setGroupByDay] = useLocalStorage<boolean>(GROUP_BY_DAY_KEY, false);
  const [collapsedDays, setCollapsedDays] = useState<ReadonlySet<string>>(new Set());
  const [rawSelected, setSelected] = useState<ReadonlySet<string>>(new Set());
  const [noteTask, setNoteTask] = useState<ImageTask | null>(null);
  const [noteDraft, setNoteDraft] = useState("");
  const [compareImages, setCompareImages] = useState<[CompareImage, CompareImage] | null>(null);
  const [isZipping, setIsZipping] = useState(false);

  const taskById = useMemo(() => new Map(tasks.map((task) => [task.id, task])), [tasks]);
  const models = useMemo(() => [...new Set(tasks.map((task) => task.model))].sort(), [tasks]);
  const filtering = Boolean(query.trim()) || statusFilter !== "all" || starredOnly || modelFilter !== "all";

  const { stats, groups, visibleCount, hiddenCount } = useMemo(() => {
    const counts = { pending: 0, running: 0, success: 0, error: 0 };
    for (const task of tasks) {
      if (task.status in counts) {
        counts[task.status as keyof typeof counts] += 1;
      }
    }

    const needle = query.trim().toLowerCase();
    const filtered = tasks.filter(
      (task) =>
        matchesStatus(task, statusFilter) &&
        (!starredOnly || task.starred) &&
        (modelFilter === "all" || task.model === modelFilter) &&
        (!needle || `${task.prompt}\n${task.note ?? ""}\n${task.model}`.toLowerCase().includes(needle)),
    );
    const { groups, hiddenCount } = groupTasks(filtered, MAX_RENDERED_TASKS);

    return { stats: counts, groups, visibleCount: filtered.length - hiddenCount, hiddenCount };
  }, [tasks, query, statusFilter, starredOnly, modelFilter]);

  const visibleTasks = useMemo(() => groups.flat(), [groups]);

  // Selection survives filtering but drops tasks that were deleted.
  const selected = useMemo(() => new Set([...rawSelected].filter((id) => taskById.has(id))), [rawSelected, taskById]);
  const selectedTasks = useMemo(() => [...selected].map((id) => taskById.get(id) as ImageTask), [selected, taskById]);
  const selecting = selected.size > 0;

  const orderedIdsRef = useRef<string[]>([]);
  orderedIdsRef.current = visibleTasks.map((task) => task.id);
  const lastClickedRef = useRef<string | null>(null);

  const toggleSelect = useCallback((id: string, range: boolean) => {
    setSelected((current) => {
      const next = new Set(current);
      const ids = orderedIdsRef.current;
      const from = lastClickedRef.current ? ids.indexOf(lastClickedRef.current) : -1;
      const to = ids.indexOf(id);
      if (range && from >= 0 && to >= 0) {
        for (const rangeId of ids.slice(Math.min(from, to), Math.max(from, to) + 1)) next.add(rangeId);
      } else if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
    lastClickedRef.current = id;
  }, []);

  const clearSelection = useCallback(() => setSelected(new Set()), []);

  useEffect(() => {
    if (!selecting) return;
    function onKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape" && !document.querySelector("[role=dialog]")) clearSelection();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [selecting, clearSelection]);

  const handlePreview = useCallback(
    (imageUrl: string) => {
      const withImages = visibleTasks.filter((task) => task.mode !== "vision" && task.imageUrl);
      onPreview(
        imageUrl,
        withImages.map((task) => task.imageUrl as string),
        withImages.map((task) => task.id),
      );
    },
    [onPreview, visibleTasks],
  );

  const editNote = useCallback((task: ImageTask) => {
    setNoteTask(task);
    setNoteDraft(task.note ?? "");
  }, []);

  const contextValue = useMemo<TaskActions>(
    () => ({ ...actions, preview: handlePreview, editNote, toggleSelect }),
    [actions, handlePreview, editNote, toggleSelect],
  );

  const diffOf = useCallback(
    (task: ImageTask) => {
      const parent = task.parentId ? taskById.get(task.parentId) : undefined;
      return parent ? describeTaskDiff(parent, task) : undefined;
    },
    [taskById],
  );

  const sections = useMemo(() => {
    if (!groupByDay) return [{ key: "all", label: "", groups, cost: 0 }];
    const today = dayKey(Date.now());
    const yesterday = dayKey(Date.now() - 86_400_000);
    const byDay = new Map<string, ImageTask[][]>();
    for (const group of groups) {
      const key = dayKey(Math.max(...group.map((task) => task.createdAt)));
      byDay.set(key, [...(byDay.get(key) ?? []), group]);
    }
    return [...byDay].map(([key, dayGroups]) => ({
      key,
      label: key === today ? t("tasks.days.today") : key === yesterday ? t("tasks.days.yesterday") : new Date(key).toLocaleDateString(),
      groups: dayGroups,
      cost: sumCost(dayGroups.flat()),
    }));
  }, [groupByDay, groups, t]);

  const selectedWithImages = selectedTasks.filter((task) => task.mode !== "vision" && task.imageUrl);
  const allSelectedStarred = selectedTasks.length > 0 && selectedTasks.every((task) => task.starred);
  const appliedTags = useMemo(
    () => new Set(allTags.filter((tag) => selectedTasks.length > 0 && selectedTasks.every((task) => tagsById[task.id]?.includes(tag)))),
    [allTags, selectedTasks, tagsById],
  );

  async function downloadSelected() {
    setIsZipping(true);
    try {
      const items = await Promise.all(
        selectedWithImages.map(async (task) => {
          const blob = await (await fetch(task.imageUrl as string)).blob();
          return { id: task.id, blob, mimeType: blob.type || task.imageMimeType || "image/png", prompt: task.prompt };
        }),
      );
      await downloadLibraryZip(items, undefined);
      toast.success(t("tasks.select.zipped", { count: items.length }));
    } catch {
      toast.error(t("tasks.select.zipFailed"));
    } finally {
      setIsZipping(false);
    }
  }

  function compareSelected() {
    const [a, b] = selectedWithImages;
    const toImage = (task: ImageTask): CompareImage => ({
      url: task.imageUrl as string,
      caption: `${task.model} · ${task.size}`,
      alt: task.prompt,
    });
    setCompareImages([toImage(a), toImage(b)]);
  }

  function saveNote() {
    if (!noteTask) return;
    onPatchTask(noteTask.id, { note: noteDraft.trim().slice(0, NOTE_LIMIT) || undefined });
    setNoteTask(null);
  }

  function renderGroup(group: ImageTask[]) {
    return group.length > 1 ? (
      <div key={group[0].id} className="col-span-full">
        <TaskGroupCard tasks={group} selectedIds={selected} selecting={selecting} diff={diffOf(group[0])} />
      </div>
    ) : (
      <TaskCard key={group[0].id} task={group[0]} selected={selected.has(group[0].id)} selecting={selecting} diff={diffOf(group[0])} />
    );
  }

  return (
    <TaskActionsContext.Provider value={contextValue}>
      <section aria-labelledby="task-queue-heading" className="space-y-4">
        <h2 id="task-queue-heading" className="sr-only">
          {t("tasks.title")}
        </h2>

        {tasks.length > 0 ? (
          <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 text-xs tabular-nums text-muted-foreground">
            <p>{t("tasks.stats", stats)}</p>
            <p className="font-mono">{t("tasks.total", { count: tasks.length })}</p>
          </div>
        ) : null}

        <CostSummary tasks={tasks} />

        {tasks.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-48 flex-1">
              <Search aria-hidden="true" className="pointer-events-none absolute left-2.5 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="search"
                value={query}
                placeholder={t("tasks.filters.search")}
                aria-label={t("tasks.filters.search")}
                className="h-8 pl-8"
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label={t("tasks.filters.status")}>
              {STATUS_FILTERS.map((filter) => (
                <Chip key={filter} active={statusFilter === filter} onClick={() => setStatusFilter(filter)}>
                  {t(`tasks.filters.${filter}`)}
                </Chip>
              ))}
              <Chip active={starredOnly} onClick={() => setStarredOnly((value) => !value)}>
                <Star aria-hidden="true" className={cn("size-3", starredOnly && "fill-current")} />
                {t("tasks.filters.starred")}
              </Chip>
            </div>
            {models.length > 1 ? (
              <Select value={modelFilter} onValueChange={setModelFilter}>
                <SelectTrigger className="h-8 w-auto min-w-36 font-mono text-xs" aria-label={t("tasks.filters.model")}>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">{t("tasks.filters.allModels")}</SelectItem>
                  {models.map((model) => (
                    <SelectItem key={model} value={model} className="font-mono text-xs">
                      {model}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : null}
            <Chip active={groupByDay} onClick={() => setGroupByDay((value) => !value)}>
              {t("tasks.filters.groupByDay")}
            </Chip>
          </div>
        ) : null}

        {selecting ? (
          <div
            role="toolbar"
            aria-label={t("tasks.select.toolbar")}
            className="sticky top-2 z-20 flex flex-wrap items-center gap-2 rounded-lg border bg-background/95 p-2 shadow-sm backdrop-blur"
          >
            <span className="px-1 text-sm font-medium tabular-nums">{t("tasks.select.count", { count: selected.size })}</span>
            <span className="font-mono text-xs tabular-nums text-muted-foreground">{formatCostUsd(sumCost(selectedTasks))}</span>
            <div className="ml-auto flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8"
                onClick={() => setSelected(new Set(visibleTasks.map((task) => task.id)))}
              >
                {t("tasks.select.all")}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8"
                onClick={() => selectedTasks.forEach((task) => onPatchTask(task.id, { starred: !allSelectedStarred }))}
              >
                <Star aria-hidden="true" />
                {t(allSelectedStarred ? "tasks.actions.unstar" : "tasks.actions.star")}
              </Button>
              <TagMenu
                allTags={allTags}
                appliedTags={appliedTags}
                disabled={false}
                onToggle={(tag) => toggleTag([...selected], tag)}
              />
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8"
                disabled={selectedWithImages.length !== 2}
                title={t("tasks.select.compareHint")}
                onClick={compareSelected}
              >
                <GitCompareArrows aria-hidden="true" />
                {t("tasks.select.compare")}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8"
                disabled={!selectedWithImages.length || isZipping}
                onClick={() => void downloadSelected()}
              >
                {isZipping ? <Loader2 aria-hidden="true" className="animate-spin" /> : <Download aria-hidden="true" />}
                {t("tasks.select.download", { count: selectedWithImages.length })}
              </Button>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button type="button" variant="outline" size="sm" className="h-8 text-destructive hover:bg-destructive-soft hover:text-destructive">
                    <Trash2 aria-hidden="true" />
                    {t("tasks.actions.delete")}
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>{t("tasks.select.deleteTitle", { count: selected.size })}</AlertDialogTitle>
                    <AlertDialogDescription>{t("tasks.select.deleteBody")}</AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>{t("app.cancel")}</AlertDialogCancel>
                    <AlertDialogAction
                      onClick={() => {
                        selected.forEach((id) => actions.remove(id));
                        clearSelection();
                      }}
                    >
                      {t("tasks.actions.delete")}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
              <Button type="button" variant="ghost" size="icon" className="size-8" aria-label={t("tasks.select.clear")} onClick={clearSelection}>
                <X aria-hidden="true" />
              </Button>
            </div>
          </div>
        ) : null}

        {hiddenCount > 0 ? (
          <Notice>{t("tasks.showingRecent", { shown: visibleCount, hidden: hiddenCount })}</Notice>
        ) : null}

        {groups.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed px-6 py-20 text-center">
            <span className="grid size-11 place-items-center rounded-lg border bg-card text-muted-foreground">
              {filtering ? <Search aria-hidden="true" className="size-5" /> : <ImagePlus aria-hidden="true" className="size-5" />}
            </span>
            <p className="max-w-xs text-sm leading-6 text-muted-foreground">{t(filtering ? "tasks.filters.noMatches" : "tasks.empty")}</p>
          </div>
        ) : (
          sections.map((section) => {
            const collapsed = collapsedDays.has(section.key);
            return (
              <div key={section.key} className="space-y-3">
                {section.label ? (
                  <button
                    type="button"
                    aria-expanded={!collapsed}
                    className="flex w-full items-center gap-2 rounded-md py-1 text-left text-sm font-medium focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    onClick={() =>
                      setCollapsedDays((current) => {
                        const next = new Set(current);
                        if (next.has(section.key)) next.delete(section.key);
                        else next.add(section.key);
                        return next;
                      })
                    }
                  >
                    <ChevronDown aria-hidden="true" className={cn("size-4 transition-transform", collapsed && "-rotate-90")} />
                    {section.label}
                    <span className="font-mono text-xs font-normal tabular-nums text-muted-foreground">
                      {t("tasks.total", { count: section.groups.flat().length })} · {formatCostUsd(section.cost)}
                    </span>
                  </button>
                ) : null}
                {collapsed ? null : (
                  <div className="grid items-start gap-4 sm:grid-cols-2 2xl:grid-cols-3">{section.groups.map(renderGroup)}</div>
                )}
              </div>
            );
          })
        )}

        <Dialog open={noteTask !== null} onOpenChange={(open) => !open && setNoteTask(null)}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{t("tasks.note.title")}</DialogTitle>
              <DialogDescription className="line-clamp-2">{noteTask?.prompt}</DialogDescription>
            </DialogHeader>
            <form
              className="grid gap-3"
              onSubmit={(event) => {
                event.preventDefault();
                saveNote();
              }}
            >
              <Textarea
                autoFocus
                rows={4}
                value={noteDraft}
                maxLength={NOTE_LIMIT}
                placeholder={t("tasks.note.placeholder")}
                aria-label={t("tasks.note.title")}
                onChange={(event) => setNoteDraft(event.target.value)}
              />
              <DialogFooter>
                <Button type="button" variant="outline" onClick={() => setNoteTask(null)}>
                  {t("app.cancel")}
                </Button>
                <Button type="submit">{t("tasks.note.save")}</Button>
              </DialogFooter>
            </form>
          </DialogContent>
        </Dialog>

        <CompareDialog images={compareImages} onClose={() => setCompareImages(null)} />
      </section>
    </TaskActionsContext.Provider>
  );
});
