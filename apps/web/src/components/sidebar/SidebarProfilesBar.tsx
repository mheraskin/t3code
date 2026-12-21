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
import type { ProjectIconColor } from "@t3tools/contracts";
import { useGT } from "gt-react";
import { LayersIcon, PlusIcon } from "lucide-react";
import { memo, useEffect, useRef, type CSSProperties } from "react";

import { deriveProjectIdentity } from "../../projectIdentity";
import type { SidebarProjectSnapshot } from "../../sidebarProjectGrouping";
import { cn } from "~/lib/utils";
import { SharedTooltipTrigger } from "../ui/shared-tooltip";

interface ProfileTone {
  readonly bg: string;
  readonly text: string;
  readonly ring: string;
}

const PROFILE_TONE_BY_COLOR: Record<ProjectIconColor, ProfileTone> = {
  gray: {
    bg: "bg-zinc-500/20 hover:bg-zinc-500/30",
    text: "text-zinc-300 light:text-zinc-700",
    ring: "ring-zinc-400/90 light:ring-zinc-600/80",
  },
  red: {
    bg: "bg-rose-500/20 hover:bg-rose-500/30",
    text: "text-rose-400 light:text-rose-600",
    ring: "ring-rose-400/90 light:ring-rose-500/85",
  },
  orange: {
    bg: "bg-orange-500/20 hover:bg-orange-500/30",
    text: "text-orange-400 light:text-orange-600",
    ring: "ring-orange-400/90 light:ring-orange-500/85",
  },
  amber: {
    bg: "bg-amber-500/20 hover:bg-amber-500/30",
    text: "text-amber-400 light:text-amber-600",
    ring: "ring-amber-400/90 light:ring-amber-500/85",
  },
  yellow: {
    bg: "bg-yellow-500/20 hover:bg-yellow-500/30",
    text: "text-yellow-400 light:text-yellow-600",
    ring: "ring-yellow-400/90 light:ring-yellow-500/85",
  },
  lime: {
    bg: "bg-lime-500/20 hover:bg-lime-500/30",
    text: "text-lime-400 light:text-lime-600",
    ring: "ring-lime-400/90 light:ring-lime-500/85",
  },
  green: {
    bg: "bg-green-500/20 hover:bg-green-500/30",
    text: "text-green-400 light:text-green-600",
    ring: "ring-green-400/90 light:ring-green-500/85",
  },
  emerald: {
    bg: "bg-emerald-500/20 hover:bg-emerald-500/30",
    text: "text-emerald-400 light:text-emerald-600",
    ring: "ring-emerald-400/90 light:ring-emerald-500/85",
  },
  teal: {
    bg: "bg-teal-500/20 hover:bg-teal-500/30",
    text: "text-teal-400 light:text-teal-600",
    ring: "ring-teal-400/90 light:ring-teal-500/85",
  },
  cyan: {
    bg: "bg-cyan-500/20 hover:bg-cyan-500/30",
    text: "text-cyan-400 light:text-cyan-600",
    ring: "ring-cyan-400/90 light:ring-cyan-500/85",
  },
  sky: {
    bg: "bg-sky-500/20 hover:bg-sky-500/30",
    text: "text-sky-400 light:text-sky-600",
    ring: "ring-sky-400/90 light:ring-sky-500/85",
  },
  blue: {
    bg: "bg-blue-500/20 hover:bg-blue-500/30",
    text: "text-blue-400 light:text-blue-600",
    ring: "ring-blue-400/90 light:ring-blue-500/85",
  },
  indigo: {
    bg: "bg-indigo-500/20 hover:bg-indigo-500/30",
    text: "text-indigo-400 light:text-indigo-600",
    ring: "ring-indigo-400/90 light:ring-indigo-500/85",
  },
  violet: {
    bg: "bg-violet-500/20 hover:bg-violet-500/30",
    text: "text-violet-400 light:text-violet-600",
    ring: "ring-violet-400/90 light:ring-violet-500/85",
  },
  purple: {
    bg: "bg-purple-500/20 hover:bg-purple-500/30",
    text: "text-purple-400 light:text-purple-600",
    ring: "ring-purple-400/90 light:ring-purple-500/85",
  },
  fuchsia: {
    bg: "bg-fuchsia-500/20 hover:bg-fuchsia-500/30",
    text: "text-fuchsia-400 light:text-fuchsia-600",
    ring: "ring-fuchsia-400/90 light:ring-fuchsia-500/85",
  },
  pink: {
    bg: "bg-pink-500/20 hover:bg-pink-500/30",
    text: "text-pink-400 light:text-pink-600",
    ring: "ring-pink-400/90 light:ring-pink-500/85",
  },
  rose: {
    bg: "bg-rose-500/20 hover:bg-rose-500/30",
    text: "text-rose-400 light:text-rose-600",
    ring: "ring-rose-400/90 light:ring-rose-500/85",
  },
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

function resolveProfilePresentation(project: SidebarProjectSnapshot): {
  readonly glyph: string;
  readonly isEmoji: boolean;
  readonly tone: ProfileTone;
} {
  const derived = deriveProjectIdentity(project.displayName);
  const override = project.projectIcon;
  const color =
    override && (override.kind === "monogram" || override.kind === "lucide")
      ? override.color
      : derived.color;
  const tone = PROFILE_TONE_BY_COLOR[color] ?? PROFILE_TONE_BY_COLOR.blue;
  if (override?.kind === "emoji") {
    return { glyph: override.emoji, isEmoji: true, tone };
  }
  const label = override?.kind === "monogram" ? override.text : derived.monogram;
  // Keep single-letter circular badges crisp like the profile switcher design.
  const glyph = [...label][0]?.toUpperCase() ?? "P";
  return { glyph, isEmoji: false, tone };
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
}: {
  readonly project: SidebarProjectSnapshot;
  readonly active: boolean;
  readonly hasActivity: boolean;
  readonly onSelect: (projectKey: string) => void;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: project.projectKey,
  });
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const { glyph, isEmoji, tone } = resolveProfilePresentation(project);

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
            className={cn(
              "relative inline-flex size-7 shrink-0 cursor-pointer select-none items-center justify-center rounded-full font-semibold transition-all duration-150 outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
              isEmoji ? "text-xs leading-none" : "text-2xs leading-none tracking-tight",
              tone.bg,
              tone.text,
              active ? cn("ring-2 ring-inset", tone.ring) : "opacity-80 hover:opacity-100",
              isDragging && "scale-105 cursor-grabbing opacity-100 shadow-md",
            )}
          >
            <span aria-hidden>{glyph}</span>
            {hasActivity && !active ? <ProfileActivityDot /> : null}
          </button>
        }
        label={project.displayName}
      />
    </div>
  );
});

export interface SidebarProfilesBarProps {
  readonly profiles: readonly SidebarProjectSnapshot[];
  /** Null when viewing "All projects", or the single scoped project key. */
  readonly activeProfileKey: string | null;
  readonly isAllActive: boolean;
  readonly allHasActivity: boolean;
  readonly activityProjectKeys: ReadonlySet<string>;
  readonly onSelectProfile: (projectKey: string | null) => void;
  readonly onReorderProfiles: (orderedProjectKeys: readonly string[]) => void;
  readonly onAddProject: () => void;
}

export const SidebarProfilesBar = memo(function SidebarProfilesBar({
  profiles,
  activeProfileKey,
  isAllActive,
  allHasActivity,
  activityProjectKeys,
  onSelectProfile,
  onReorderProfiles,
  onAddProject,
}: SidebarProfilesBarProps) {
  const gt = useGT();
  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 4 },
    }),
  );

  if (profiles.length === 0) return null;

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
      className="flex items-center gap-1.5 px-1 pb-1"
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
              "relative inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full transition-all duration-150 outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring",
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
      <div className="sidebar-profiles-scroll flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-0.5 pl-0.5">
        <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
          <SortableContext items={profileKeys} strategy={horizontalListSortingStrategy}>
            {profiles.map((profile) => (
              <SortableProfileAvatar
                key={profile.projectKey}
                project={profile}
                active={activeProfileKey === profile.projectKey}
                hasActivity={activityProjectKeys.has(profile.projectKey)}
                onSelect={onSelectProfile}
              />
            ))}
          </SortableContext>
        </DndContext>
      </div>
      <SharedTooltipTrigger
        render={
          <button
            type="button"
            aria-label={gt`Add project`}
            onClick={onAddProject}
            className="inline-flex size-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-sidebar-muted-foreground transition-colors hover:bg-sidebar-row-hover hover:text-sidebar-foreground outline-hidden focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
          >
            <PlusIcon className="size-4" aria-hidden />
          </button>
        }
        label={gt`Add project`}
      />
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
  const presentation = indicator.project ? resolveProfilePresentation(indicator.project) : null;
  return (
    <div
      key={indicator.seq}
      aria-live="polite"
      className="sidebar-profile-pill pointer-events-none sticky top-2 z-30 -mb-9 flex justify-center"
    >
      <div className="inline-flex max-w-[calc(100%-1.5rem)] items-center gap-2 rounded-full border border-border/70 bg-popover/90 px-2.5 py-1 text-xs font-medium text-popover-foreground shadow-lg backdrop-blur-md">
        {presentation ? (
          <span
            aria-hidden
            className={cn(
              "inline-flex size-5 shrink-0 items-center justify-center rounded-full font-semibold",
              presentation.isEmoji ? "text-2xs" : "text-3xs",
              presentation.tone.bg,
              presentation.tone.text,
            )}
          >
            {presentation.glyph}
          </span>
        ) : (
          <span
            aria-hidden
            className="inline-flex size-5 shrink-0 items-center justify-center rounded-full bg-sidebar-row-hover text-sidebar-foreground"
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
