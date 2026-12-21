import {
  DndContext,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  horizontalListSortingStrategy,
  useSortable,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { groupIconFallbacks } from "@t3tools/client-runtime/state/project-grouping";
import type { ProjectIconColor } from "@t3tools/contracts";
import { T, useGT } from "gt-react";
import { FolderPlusIcon, LayersIcon, PlusIcon, SettingsIcon, XIcon } from "lucide-react";
import { memo, useEffect, useRef, useState, type CSSProperties } from "react";

import { deriveProjectIdentity } from "../../projectIdentity";
import type { SidebarProjectSnapshot } from "../../sidebarProjectGrouping";
import { cn } from "~/lib/utils";
import { ProjectFavicon } from "../ProjectFavicon";
import { Menu, MenuItem, MenuPopup, MenuSeparator, MenuTrigger } from "../ui/menu";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

const ACTIVE_RING_BY_COLOR: Record<ProjectIconColor, string> = {
  gray: "ring-zinc-400/90 light:ring-zinc-600/80",
  red: "ring-rose-400/90 light:ring-rose-500/85",
  orange: "ring-orange-400/90 light:ring-orange-500/85",
  amber: "ring-amber-400/90 light:ring-amber-500/85",
  yellow: "ring-yellow-400/90 light:ring-yellow-500/85",
  lime: "ring-lime-400/90 light:ring-lime-500/85",
  green: "ring-green-400/90 light:ring-green-500/85",
  emerald: "ring-emerald-400/90 light:ring-emerald-500/85",
  teal: "ring-teal-400/90 light:ring-teal-500/85",
  cyan: "ring-cyan-400/90 light:ring-cyan-500/85",
  sky: "ring-sky-400/90 light:ring-sky-500/85",
  blue: "ring-blue-400/90 light:ring-blue-500/85",
  indigo: "ring-indigo-400/90 light:ring-indigo-500/85",
  violet: "ring-violet-400/90 light:ring-violet-500/85",
  purple: "ring-purple-400/90 light:ring-purple-500/85",
  fuchsia: "ring-fuchsia-400/90 light:ring-fuchsia-500/85",
  pink: "ring-pink-400/90 light:ring-pink-500/85",
  rose: "ring-rose-400/90 light:ring-rose-500/85",
};

export function orderSidebarProfiles(
  groups: readonly SidebarProjectSnapshot[],
  persistedOrder: readonly string[],
): readonly SidebarProjectSnapshot[] {
  if (persistedOrder.length === 0 || groups.length <= 1) return groups;
  const rank = new Map<string, number>();
  for (const [index, key] of persistedOrder.entries()) {
    if (!rank.has(key)) rank.set(key, index);
  }
  return groups.toSorted((left, right) => {
    const leftRank = rank.get(left.projectKey);
    const rightRank = rank.get(right.projectKey);
    if (leftRank !== undefined && rightRank !== undefined) return leftRank - rightRank;
    if (leftRank !== undefined) return -1;
    if (rightRank !== undefined) return 1;
    return 0;
  });
}

function resolveProfileActiveRing(project: SidebarProjectSnapshot): string {
  const override = project.projectIcon;
  const color =
    override && (override.kind === "monogram" || override.kind === "lucide")
      ? override.color
      : deriveProjectIdentity(project.displayName).color;
  return ACTIVE_RING_BY_COLOR[color] ?? ACTIVE_RING_BY_COLOR.blue;
}

function ProfileActivityDot() {
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute -top-0.5 -right-0.5 size-2 rounded-full bg-info ring-2 ring-sidebar"
    />
  );
}

const SortableProfileAvatar = memo(function SortableProfileAvatar({
  project,
  active,
  hasActivity,
  onSelect,
  onRemove,
  onOpenSettings,
}: {
  readonly project: SidebarProjectSnapshot;
  readonly active: boolean;
  readonly hasActivity: boolean;
  readonly onSelect: (projectKey: string) => void;
  readonly onRemove: (projectKey: string) => void;
  readonly onOpenSettings: (project: SidebarProjectSnapshot) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: project.projectKey,
  });
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const [contextMenuOpen, setContextMenuOpen] = useState(false);
  const activeRing = resolveProfileActiveRing(project);

  // oxlint-disable-next-line t3code/no-unreasoned-state-sync -- keeps the keyboard-selected profile visible in a horizontally overflowing strip
  useEffect(() => {
    if (!active) return;
    buttonRef.current?.scrollIntoView({
      block: "nearest",
      inline: "nearest",
      behavior: "smooth",
    });
  }, [active]);

  const style: CSSProperties = {
    transform: CSS.Translate.toString(transform),
    transition,
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={cn("relative shrink-0", isDragging && "z-20")}
      {...attributes}
      {...listeners}
    >
      <SharedTooltipTrigger
        render={
          <button
            ref={buttonRef}
            type="button"
            aria-label={project.displayName}
            aria-pressed={active}
            data-profile-key={project.projectKey}
            data-profile-active={active ? "true" : undefined}
            onClick={() => onSelect(project.projectKey)}
            onContextMenu={(event) => {
              event.preventDefault();
              setContextMenuOpen(true);
            }}
            className={cn(
              "relative inline-flex size-7 shrink-0 cursor-pointer select-none items-center justify-center rounded-md transition-all duration-150 outline-hidden hover:bg-sidebar-row-hover focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
              active
                ? cn("bg-sidebar-row-hover ring-2 ring-inset", activeRing)
                : "opacity-80 hover:opacity-100",
              isDragging && "scale-105 cursor-grabbing opacity-100 shadow-md",
            )}
          >
            <ProjectFavicon
              project={project}
              fallbackProjects={groupIconFallbacks(project.memberProjects, project)}
              monogramTitle={project.displayName}
              className="size-4.5 shrink-0"
            />
            {hasActivity && !active ? <ProfileActivityDot /> : null}
          </button>
        }
        label={project.displayName}
      />
      <Menu open={contextMenuOpen} onOpenChange={setContextMenuOpen}>
        <MenuPopup anchor={buttonRef} side="top" align="start">
          <MenuItem onClick={() => onOpenSettings(project)}>
            <SettingsIcon />
            <T>Project settings</T>
          </MenuItem>
          <MenuSeparator />
          <MenuItem onClick={() => onRemove(project.projectKey)}>
            <XIcon />
            <T>Remove from profiles</T>
          </MenuItem>
        </MenuPopup>
      </Menu>
    </div>
  );
});

export interface SidebarProfilesBarProps {
  readonly profiles: readonly SidebarProjectSnapshot[];
  readonly hiddenProfiles: readonly SidebarProjectSnapshot[];
  /** Null when viewing "All projects", or the single scoped project key. */
  readonly activeProfileKey: string | null;
  readonly isAllActive: boolean;
  readonly allHasActivity: boolean;
  readonly activityProjectKeys: ReadonlySet<string>;
  readonly onSelectProfile: (projectKey: string | null) => void;
  readonly onReorderProfiles: (orderedProjectKeys: readonly string[]) => void;
  readonly onRemoveProfile: (projectKey: string) => void;
  readonly onAddExistingProfile: (projectKey: string) => void;
  readonly onOpenProjectSettings: (project: SidebarProjectSnapshot) => void;
  readonly onAddProject: () => void;
}

export const SidebarProfilesBar = memo(function SidebarProfilesBar({
  profiles,
  hiddenProfiles,
  activeProfileKey,
  isAllActive,
  allHasActivity,
  activityProjectKeys,
  onSelectProfile,
  onReorderProfiles,
  onRemoveProfile,
  onAddExistingProfile,
  onOpenProjectSettings,
  onAddProject,
}: SidebarProfilesBarProps) {
  const gt = useGT();
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 4 },
    }),
  );

  if (profiles.length === 0 && hiddenProfiles.length === 0) return null;

  const profileKeys = profiles.map((profile) => profile.projectKey);

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const fromIndex = profileKeys.indexOf(String(active.id));
    const toIndex = profileKeys.indexOf(String(over.id));
    if (fromIndex === -1 || toIndex === -1) return;
    onReorderProfiles(arrayMove(profileKeys, fromIndex, toIndex));
  };

  return (
    <div
      role="toolbar"
      aria-label={gt`Project profiles`}
      data-testid="sidebar-profiles-bar"
      className="flex items-center gap-1 px-1 pb-1"
    >
      <SharedTooltipTrigger
        render={
          <button
            type="button"
            aria-label={gt`All projects`}
            aria-pressed={isAllActive}
            data-profile-key="all"
            data-profile-active={isAllActive ? "true" : undefined}
            onClick={() => onSelectProfile(null)}
            className={cn(
              "relative inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md transition-all duration-150 outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
              isAllActive
                ? "bg-sidebar-row-hover text-sidebar-foreground ring-2 ring-inset ring-sidebar-foreground/35"
                : "text-sidebar-muted-foreground hover:bg-sidebar-row-hover hover:text-sidebar-foreground",
            )}
          >
            <LayersIcon className="size-4" aria-hidden />
            {allHasActivity && !isAllActive ? <ProfileActivityDot /> : null}
          </button>
        }
        label={gt`All projects`}
      />
      <div className="sidebar-profiles-scroll flex min-w-0 flex-1 items-center gap-1 overflow-x-auto py-0.5 pl-0.5">
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={profileKeys} strategy={horizontalListSortingStrategy}>
            {profiles.map((profile) => (
              <SortableProfileAvatar
                key={profile.projectKey}
                project={profile}
                active={activeProfileKey === profile.projectKey}
                hasActivity={activityProjectKeys.has(profile.projectKey)}
                onSelect={onSelectProfile}
                onRemove={onRemoveProfile}
                onOpenSettings={onOpenProjectSettings}
              />
            ))}
          </SortableContext>
        </DndContext>
      </div>
      <Menu>
        <SharedTooltipTrigger
          render={
            <MenuTrigger
              render={
                <button
                  type="button"
                  aria-label={gt`Add profile`}
                  className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-md text-sidebar-muted-foreground transition-colors hover:bg-sidebar-row-hover hover:text-sidebar-foreground outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                />
              }
            >
              <PlusIcon className="size-4" aria-hidden />
            </MenuTrigger>
          }
          label={gt`Add profile`}
        />
        <MenuPopup side="top" align="end">
          {hiddenProfiles.length > 0 ? (
            <>
              {hiddenProfiles.map((project) => (
                <MenuItem
                  key={project.projectKey}
                  onClick={() => onAddExistingProfile(project.projectKey)}
                >
                  <ProjectFavicon
                    project={project}
                    fallbackProjects={groupIconFallbacks(project.memberProjects, project)}
                    monogramTitle={project.displayName}
                    className="size-4 shrink-0"
                  />
                  <span className="truncate">{project.displayName}</span>
                </MenuItem>
              ))}
              <MenuSeparator />
            </>
          ) : null}
          <MenuItem onClick={onAddProject}>
            <FolderPlusIcon />
            <T>Add new project…</T>
          </MenuItem>
        </MenuPopup>
      </Menu>
    </div>
  );
});

export interface ProfileSwitchIndicator {
  readonly seq: number;
  readonly project: SidebarProjectSnapshot | null;
}

export function SidebarProfileSwitchPill({
  indicator,
}: {
  readonly indicator: ProfileSwitchIndicator | null;
}) {
  const gt = useGT();
  if (!indicator) return null;
  return (
    <div
      key={indicator.seq}
      aria-live="polite"
      className="sidebar-profile-pill pointer-events-none sticky top-2 z-30 -mb-9 flex justify-center"
    >
      <div className="inline-flex max-w-[calc(100%-1.5rem)] items-center gap-2 rounded-full border border-border/70 bg-popover/90 px-2.5 py-1 text-xs font-medium text-popover-foreground shadow-lg backdrop-blur-md">
        {indicator.project ? (
          <ProjectFavicon
            project={indicator.project}
            fallbackProjects={groupIconFallbacks(
              indicator.project.memberProjects,
              indicator.project,
            )}
            monogramTitle={indicator.project.displayName}
            className="size-4 shrink-0"
          />
        ) : (
          <span
            aria-hidden
            className="inline-flex size-4 shrink-0 items-center justify-center rounded-sm bg-sidebar-row-hover text-sidebar-foreground"
          >
            <LayersIcon className="size-3" />
          </span>
        )}
        <span className="truncate">
          {indicator.project ? indicator.project.displayName : gt`All projects`}
        </span>
      </div>
    </div>
  );
}
