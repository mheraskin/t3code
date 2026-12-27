/**
 * Scheduled tasks on every connected environment, above the thread list. Collapsed by
 * default and absent without tasks; a row opens its dialog over the current screen.
 */
import { useAtomValue } from "@effect/atom-react";
import { useNavigate } from "@tanstack/react-router";
import {
  CalendarClockIcon,
  MessageSquareIcon,
  MoreHorizontalIcon,
  PauseIcon,
  PencilIcon,
  PlayIcon,
  PlusIcon,
  Trash2Icon,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import * as Option from "effect/Option";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import * as Schema from "effect/Schema";
import type { EnvironmentId } from "@t3tools/contracts/baseSchemas";
import type { ScheduledTask } from "@t3tools/contracts/scheduledTask";
import type { TimestampFormat } from "@t3tools/contracts/settings";
import { T, useGT, Var, type GT } from "gt-react";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";

import { useLocalStorage } from "../../hooks/useLocalStorage";
import { useClientSettings } from "../../hooks/useSettings";
import { cn } from "../../lib/utils";
import { useScheduledTaskEditorStore } from "../../scheduledTaskEditorStore";
import { useConnectedEnvironmentIds } from "../../state/environments";
import { serverEnvironment } from "../../state/server";
import { buildThreadRouteParams } from "../../threadRoutes";
import { ScheduledRelativeLabel } from "../settings/ScheduledRelativeLabel";
import { useScheduledTaskActions } from "../settings/ScheduledTasksSettings";
import { scheduleLabel } from "../settings/scheduledTasksSettings.logic";
import { Button } from "../ui/button";
import { CollapsibleSectionHeader, SectionHeaderStatus } from "../ui/collapsible-section-header";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "../ui/menu";
import { SidebarMenuButton } from "../ui/sidebar";
import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

const SCHEDULED_SHELF_EXPANDED_KEY = "t3code:sidebar:scheduled-expanded";

const STATUS_DOT_CLASS: Record<ScheduledTask["lastRunStatus"], string> = {
  never: "bg-muted-foreground/40",
  running: "bg-sky-500",
  succeeded: "bg-emerald-500",
  failed: "bg-destructive",
};

interface EnvironmentScheduledTask {
  readonly environmentId: EnvironmentId;
  readonly task: ScheduledTask;
}

function useScheduledTasks(): readonly EnvironmentScheduledTask[] {
  const environmentIds = useConnectedEnvironmentIds();
  // The React Compiler keeps this atom while the connected environments are unchanged.
  const tasksAtom = Atom.make((get) =>
    environmentIds.flatMap((environmentId) => {
      const result = get(serverEnvironment.scheduledTasksLive({ environmentId, input: {} }));
      const tasks = Option.getOrNull(AsyncResult.value(result))?.tasks ?? [];
      return tasks.map((task) => ({ environmentId, task }));
    }),
  );
  return useAtomValue(tasksAtom);
}

export function SidebarScheduledTasks() {
  const gt = useGT();
  const tasks = useScheduledTasks();
  const openNew = useScheduledTaskEditorStore((state) => state.openNew);
  const [expanded, setExpanded] = useLocalStorage(
    SCHEDULED_SHELF_EXPANDED_KEY,
    false,
    Schema.Boolean,
  );
  if (tasks.length === 0) return null;
  const failedCount = tasks.filter(({ task }) => task.lastRunStatus === "failed").length;
  return (
    <section aria-label={gt`Scheduled tasks`} className="mx-0.5 mb-1">
      <div className="flex items-center gap-0.5">
        <CollapsibleSectionHeader
          expanded={expanded}
          onClick={() => setExpanded((value) => !value)}
          data-testid="sidebar-scheduled-shelf-toggle"
          accessory={
            <>
              {failedCount > 0 ? (
                <SectionHeaderStatus>
                  <T>
                    <Var>{failedCount}</Var> failed
                  </T>
                </SectionHeaderStatus>
              ) : null}
              <span className="shrink-0 tabular-nums">{tasks.length}</span>
            </>
          }
        >
          <T>Scheduled</T>
        </CollapsibleSectionHeader>
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                type="button"
                size="icon-xs"
                variant="ghost-muted"
                className="shrink-0"
                aria-label={gt`New scheduled task`}
                onClick={() => openNew()}
              />
            }
          >
            <PlusIcon className="size-3.5" />
          </TooltipTrigger>
          <TooltipPopup side="top">
            <T>New scheduled task</T>
          </TooltipPopup>
        </Tooltip>
      </div>
      {expanded ? <ScheduledTaskList tasks={tasks} /> : null}
    </section>
  );
}

function ScheduledTaskList({ tasks }: { tasks: readonly EnvironmentScheduledTask[] }) {
  return (
    <ul className="flex flex-col gap-px">
      {tasks.map(({ environmentId, task }) => (
        <ScheduledTaskRow
          key={`${environmentId}:${task.id}`}
          environmentId={environmentId}
          task={task}
        />
      ))}
    </ul>
  );
}

function ScheduledTaskRow({
  environmentId,
  task,
}: {
  readonly environmentId: EnvironmentId;
  readonly task: ScheduledTask;
}) {
  const gt = useGT();
  const navigate = useNavigate();
  const openEdit = useScheduledTaskEditorStore((state) => state.openEdit);
  const { busy, canOperate, act } = useScheduledTaskActions(environmentId, task);
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  const [menuOpen, setMenuOpen] = useState(false);
  const isWebhook = task.schedule.type === "webhook";
  const threadId = task.threadId;
  return (
    <li
      className="group/task flex items-center"
      onContextMenu={(event) => {
        event.preventDefault();
        setMenuOpen(true);
      }}
    >
      <SidebarMenuButton
        className="h-auto min-w-0 flex-1"
        title={task.prompt}
        onClick={() => openEdit(environmentId, task)}
      >
        <span className="relative inline-flex size-4 shrink-0 items-center justify-center">
          <CalendarClockIcon className="size-3.5 text-(--sidebar-icon-color)" />
          <span
            aria-hidden
            className={cn(
              "absolute -right-0.5 -top-0.5 size-1.5 rounded-full",
              STATUS_DOT_CLASS[task.lastRunStatus],
            )}
          />
        </span>
        <span className="min-w-0 flex-1">
          <span
            className={cn(
              "block truncate text-sm",
              task.enabled ? "text-sidebar-foreground" : "text-sidebar-muted-foreground",
            )}
          >
            {task.title}
          </span>
          <span className="block truncate text-2xs text-sidebar-muted-foreground">
            {taskStatusLabel(task, timestampFormat, gt)}
          </span>
        </span>
      </SidebarMenuButton>
      <Menu open={menuOpen} onOpenChange={setMenuOpen}>
        {/* Shown on hover and focus; always shown on touch, where there is no hover. */}
        <span
          className={cn(
            "flex shrink-0 opacity-0 transition-opacity focus-within:opacity-100 group-hover/task:opacity-100 pointer-coarse:opacity-100",
            menuOpen && "opacity-100",
          )}
        >
          <MenuTrigger
            render={
              <Button
                type="button"
                size="icon-xs"
                variant="ghost-muted"
                aria-label={gt`Actions for ${{ title: task.title }}`}
              />
            }
          >
            <MoreHorizontalIcon className="size-3.5" />
          </MenuTrigger>
        </span>
        <MenuPopup align="end">
          <MenuItem onClick={() => openEdit(environmentId, task)}>
            <PencilIcon />
            <T>Edit</T>
          </MenuItem>
          {threadId ? (
            <MenuItem
              onClick={() =>
                void navigate({
                  to: "/$environmentId/$threadId",
                  params: buildThreadRouteParams(scopeThreadRef(environmentId, threadId)),
                })
              }
            >
              <MessageSquareIcon />
              <T>Open thread</T>
            </MenuItem>
          ) : null}
          {isWebhook ? null : (
            <MenuItem disabled={busy || !canOperate} onClick={() => void act("run")}>
              <PlayIcon />
              <T>Run now</T>
            </MenuItem>
          )}
          <MenuItem disabled={busy || !canOperate} onClick={() => void act("toggle")}>
            {task.enabled ? <PauseIcon /> : <PlayIcon />}
            {task.enabled ? <T>Pause</T> : <T>Resume</T>}
          </MenuItem>
          <MenuSeparator />
          <MenuItem disabled={busy || !canOperate} onClick={() => void act("delete")}>
            <Trash2Icon />
            <T>Delete</T>
          </MenuItem>
        </MenuPopup>
      </Menu>
    </li>
  );
}

function taskStatusLabel(task: ScheduledTask, timestampFormat: TimestampFormat, gt: GT): ReactNode {
  const schedule = scheduleLabel(task.schedule, timestampFormat);
  if (!task.enabled) return gt`${{ schedule }} · paused`;
  if (task.lastRunStatus === "running") return gt`${{ schedule }} · running`;
  if (task.lastRunStatus === "failed") return gt`${{ schedule }} · last run failed`;
  if (task.schedule.type === "webhook" || task.nextRunAt === null) return schedule;
  return (
    <>
      <T>
        <Var>{schedule}</Var> · next <ScheduledRelativeLabel value={task.nextRunAt} />
      </T>
    </>
  );
}
