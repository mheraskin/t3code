import type { ThreadGroup } from "@t3tools/contracts/orchestrationV2";

export const THREAD_GROUP_SUBGROUP_SEPARATOR = " / ";

export interface ParsedThreadGroupName {
  readonly parentName: string;
  readonly parentKey: string;
  readonly subName: string | null;
}

/**
 * Splits `"Parent / Subgroup"` into its parent and subgroup names.
 * Requires whitespace on both sides of `/` so repository names like `"org/repo"` stay top-level.
 */
export function parseThreadGroupName(name: string): ParsedThreadGroupName {
  const match = /\s+\/\s+/.exec(name);
  if (!match || match.index === 0) {
    const trimmed = name.trim();
    return { parentName: trimmed, parentKey: trimmed.toLowerCase(), subName: null };
  }
  const parentName = name.slice(0, match.index).trim();
  const subName = name.slice(match.index + match[0].length).trim();
  if (!parentName || !subName) {
    const trimmed = name.trim();
    return { parentName: trimmed, parentKey: trimmed.toLowerCase(), subName: null };
  }
  return { parentName, parentKey: parentName.toLowerCase(), subName };
}

export function formatSubgroupName(parentName: string, subName: string): string {
  return `${parentName.trim()}${THREAD_GROUP_SUBGROUP_SEPARATOR}${subName.trim()}`;
}

export function renameSubgroupParent(
  group: ThreadGroup,
  oldParentKey: string,
  newParentName: string,
): ThreadGroup | null {
  const parsed = parseThreadGroupName(group.name);
  if (parsed.subName === null || parsed.parentKey !== oldParentKey) return null;
  const nextName = formatSubgroupName(newParentName, parsed.subName).slice(0, 80).trim();
  if (nextName === group.name) return null;
  return { ...group, name: nextName };
}

type GroupedThread = { readonly group?: ThreadGroup | null | undefined };

/**
 * Keeps subgroups (`"Parent / Child"`) adjacent to their parent group (`"Parent"`),
 * with direct parent threads first followed by each subgroup's contiguous members.
 * Fast-paths to the original array when no subgroups exist.
 */
export function orderThreadsWithSubgroups<T extends GroupedThread>(
  threads: readonly T[],
): readonly T[] {
  let hasSubgroup = false;
  for (const thread of threads) {
    if (thread.group && parseThreadGroupName(thread.group.name).subName !== null) {
      hasSubgroup = true;
      break;
    }
  }
  if (!hasSubgroup) return threads;

  const families = new Map<string, { direct: T[]; subgroups: Map<string, T[]> }>();
  for (const thread of threads) {
    if (!thread.group) continue;
    const parsed = parseThreadGroupName(thread.group.name);
    let family = families.get(parsed.parentKey);
    if (!family) {
      family = { direct: [], subgroups: new Map() };
      families.set(parsed.parentKey, family);
    }
    if (parsed.subName === null) {
      family.direct.push(thread);
    } else {
      const existing = family.subgroups.get(thread.group.id);
      if (existing) existing.push(thread);
      else family.subgroups.set(thread.group.id, [thread]);
    }
  }

  const emitted = new Set<string>();
  const result: T[] = [];
  for (const thread of threads) {
    if (!thread.group) {
      result.push(thread);
      continue;
    }
    const { parentKey } = parseThreadGroupName(thread.group.name);
    if (emitted.has(parentKey)) continue;
    emitted.add(parentKey);
    const family = families.get(parentKey);
    if (!family) continue;
    result.push(...family.direct);
    for (const members of family.subgroups.values()) {
      result.push(...members);
    }
  }
  return result;
}
