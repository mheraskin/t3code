import { useAtomValue } from "@effect/atom-react";
import { randomUUID } from "../lib/utils";
import { thrownErrorMessage } from "@t3tools/client-runtime/errors";
import type { EnvironmentThreadShell } from "@t3tools/client-runtime/state/models";
import { squashAtomCommandFailure } from "@t3tools/client-runtime/state/runtime";
import { threadGroupName } from "@t3tools/client-runtime/state/thread-groups";
import { filterVisibleThreadListThreads } from "@t3tools/client-runtime/state/thread-list";
import type { ThreadGroup } from "@t3tools/contracts";
import { Atom } from "effect/reactivity";
import { T, useGT, useMessages } from "gt-react";
import { ListTreeIcon } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import { create } from "zustand";

import { appAtomRegistry } from "../rpc/atomRegistry";
import { readEnvironmentThreadGroupsEnabled, readThreadShells } from "../state/entities";
import { environmentThreadShells, threadEnvironment } from "../state/threads";
import { useOrchestrationCommand } from "../state/use-orchestration-command";
import { textDirection } from "../textDirection";
import { Button } from "./ui/button";
import { DialogWindow } from "./DialogWindow";
import {
  Dialog,
  DialogPopup,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogPanel,
  DialogFooter,
} from "./ui/dialog";
import { Input } from "./ui/input";
import { toastManager } from "./ui/toast";
import { ThreadGroupIcon } from "./ProjectFavicon";
import {
  formatSubgroupName,
  parseThreadGroupName,
  renameSubgroupParent,
} from "./sidebar/threadGroupHierarchy";

// The full Lucide set loads only when a group is edited.
const GroupIconEditor = lazy(() => import("./ThreadGroupIconEditor"));

type Thread = EnvironmentThreadShell;
type Request =
  | { kind: "add"; threads: readonly Thread[] }
  | { kind: "rename" | "dissolve"; threads: readonly Thread[]; group: ThreadGroup }
  | {
      kind: "new-subgroup";
      parentName: string;
      parentIcon?: ThreadGroup["icon"];
      onCreate: (group: ThreadGroup) => void;
    };

const useRequest = create<{ request: (Request & { key: string }) | null }>(() => ({
  request: null,
}));
export function openThreadGroupDialog(request: Request) {
  useRequest.setState({ request: { ...request, key: randomUUID() } });
}

export function ThreadGroupDialogHost() {
  const request = useRequest((s) => s.request);
  if (!request) return null;
  const close = () => {
    if (useRequest.getState().request === request) useRequest.setState({ request: null });
  };
  return (
    <DialogWindow key={request.key} onWindowClosed={close}>
      <ThreadGroupDialog request={request} close={close} />
    </DialogWindow>
  );
}

type GroupChange = { readonly thread: Thread; readonly group: ThreadGroup | null };

/** The changes that take each grouped thread out of its group. */
export function ungrouped(threads: readonly Thread[]): GroupChange[] {
  return threads.flatMap((thread) => (thread.group ? [{ thread, group: null }] : []));
}

/**
 * The groups a menu offers for `threads`, by name: each unsettled group that does not hold all
 * of them.
 * Null when a thread's machine has Thread groups off, so the menu has no group items.
 */
export function joinableGroups(threads: readonly Thread[]): ThreadGroup[] | null {
  if (!threads.every((thread) => readEnvironmentThreadGroupsEnabled(thread.environmentId)))
    return null;
  return appAtomRegistry
    .get(environmentThreadShells.listedThreadGroupsAtom)
    .filter((group) => threads.some((thread) => thread.group?.id !== group.id));
}

/**
 * Moves threads into or out of groups, each on its own environment. A thread that changed group
 * since the caller read it keeps its newer group. Returns the changes that failed.
 */
export function useSetThreadGroups() {
  const gt = useGT();
  const m = useMessages();
  const setGroup = useOrchestrationCommand(threadEnvironment.setGroup, { reportFailure: false });
  return async (changes: readonly GroupChange[]): Promise<readonly GroupChange[]> => {
    const results = await Promise.all(
      changes.map(({ thread, group }) =>
        setGroup({
          environmentId: thread.environmentId,
          input: { threadId: thread.id, group, expectedGroup: thread.group ?? null },
        }),
      ),
    );
    const failed = results.find((result) => result._tag === "Failure");
    if (failed) {
      toastManager.add({
        type: "error",
        title: gt`Some threads could not be updated`,
        description:
          thrownErrorMessage(squashAtomCommandFailure(failed), m) ??
          gt`Check the connection and try again.`,
      });
    }
    return changes.filter((_, index) => results[index]?._tag === "Failure");
  };
}

const EMPTY_THREAD_GROUPS_ATOM = Atom.make<ReadonlyArray<ThreadGroup>>(Object.freeze([]));
const ZERO_MEMBER_COUNT_ATOM = Atom.make(0);

const visibleThreadsAtom = Atom.make((get) =>
  filterVisibleThreadListThreads(get(environmentThreadShells.threadShellsAtom), {
    delegatedUnderParent: get(environmentThreadShells.delegatedUnderParentAtom),
  }),
);

const visibleGroupMemberCountAtom = Atom.family((groupId: string) =>
  Atom.make(
    (get) => get(visibleThreadsAtom).filter((thread) => thread.group?.id === groupId).length,
  ),
);

function ThreadGroupDialog({ request, close }: { request: Request; close: () => void }) {
  const gt = useGT();
  const groups = useAtomValue(
    request.kind === "add" || request.kind === "new-subgroup"
      ? environmentThreadShells.listedThreadGroupsAtom
      : EMPTY_THREAD_GROUPS_ATOM,
  );
  const memberCount = useAtomValue(
    request.kind === "rename" && !request.group.id.startsWith("vparent:")
      ? visibleGroupMemberCountAtom(request.group.id)
      : ZERO_MEMBER_COUNT_ATOM,
  );
  const [name, setName] = useState(request.kind === "rename" ? request.group.name : "");
  // The heading may miss the icon when a filter hides the member that holds it.
  const [icon, setIcon] = useState<ThreadGroup["icon"] | null>(() =>
    request.kind === "rename"
      ? (request.group.icon ??
        readThreadShells().find(
          (thread) => thread.group?.id === request.group.id && thread.group.icon,
        )?.group?.icon)
      : undefined,
  );
  const [busy, setBusy] = useState(false);
  // After a partial failure, retry only the threads that did not move: the moved ones no longer
  // match their snapshot group, so resending them would fail the server's membership check.
  const [pendingThreads, setPendingThreads] = useState(
    request.kind === "add" ? request.threads : [],
  );
  const setGroups = useSetThreadGroups();
  const removing = request.kind === "dissolve";
  const creatingSubgroup = request.kind === "new-subgroup";
  const groupName = threadGroupName(name);
  const fullSubgroupName =
    creatingSubgroup && groupName !== null
      ? threadGroupName(formatSubgroupName(request.parentName, groupName))
      : null;
  // Match only offered groups so typing a name cannot silently reopen a settled group.
  const namedGroup =
    request.kind === "add"
      ? groups.find((g) => g.name.toLowerCase() === groupName?.toLowerCase())
      : creatingSubgroup
        ? groups.find((g) => g.name.toLowerCase() === fullSubgroupName?.toLowerCase())
        : undefined;

  const apply = async (target: ThreadGroup | null) => {
    setBusy(true);
    const allShells = readThreadShells();
    let changes: GroupChange[];
    if (request.kind === "add") {
      changes = pendingThreads.map((thread) => ({ thread, group: target }));
    } else if (request.kind === "rename" || request.kind === "dissolve") {
      const isVirtualParent = request.group.id.startsWith("vparent:");
      const parsedOld = parseThreadGroupName(request.group.name);
      if (isVirtualParent) {
        const subgroupThreads = allShells.filter(
          (thread) =>
            thread.group != null &&
            parseThreadGroupName(thread.group.name).parentKey === parsedOld.parentKey &&
            parseThreadGroupName(thread.group.name).subName !== null,
        );
        if (target === null) {
          changes = subgroupThreads.map((thread) => ({ thread, group: null }));
        } else {
          const parsedNew = parseThreadGroupName(target.name);
          changes = subgroupThreads.flatMap((thread) => {
            const renamed = renameSubgroupParent(
              thread.group!,
              parsedOld.parentKey,
              parsedNew.parentName,
            );
            return renamed ? [{ thread, group: renamed }] : [];
          });
        }
      } else {
        const directThreads = allShells.filter((thread) => thread.group?.id === request.group.id);
        changes = directThreads.map((thread) => ({ thread, group: target }));
        // Renaming a top-level parent group also keeps its `"Parent / Sub"` subgroups attached.
        if (request.kind === "rename" && target !== null && parsedOld.subName === null) {
          const parsedNew = parseThreadGroupName(target.name);
          if (parsedNew.subName === null && parsedNew.parentKey !== parsedOld.parentKey) {
            for (const thread of allShells) {
              if (!thread.group || thread.group.id === request.group.id) continue;
              const renamed = renameSubgroupParent(
                thread.group,
                parsedOld.parentKey,
                parsedNew.parentName,
              );
              if (renamed) changes.push({ thread, group: renamed });
            }
          }
        }
      }
    } else {
      changes = [];
    }
    const failed = await setGroups(changes);
    if (failed.length === 0) {
      close();
      return;
    }
    setPendingThreads(failed.map((change) => change.thread));
    setBusy(false);
  };

  const title =
    request.kind === "rename"
      ? gt`Edit group`
      : removing
        ? gt`Ungroup threads`
        : creatingSubgroup
          ? gt`New subgroup`
          : gt`Add to group`;
  const submit = () => {
    if (busy) return;
    if (creatingSubgroup) {
      if (fullSubgroupName === null) return;
      const targetGroup =
        namedGroup ??
        ({
          id: randomUUID(),
          name: fullSubgroupName,
          ...(request.parentIcon ? { icon: request.parentIcon } : {}),
        } satisfies ThreadGroup);
      close();
      request.onCreate(targetGroup);
      return;
    }
    if (removing) return void apply(null);
    if (groupName === null || icon === null) return;
    void apply(
      request.kind === "rename"
        ? { id: request.group.id, name: groupName, ...(icon ? { icon } : {}) }
        : (namedGroup ?? { id: randomUUID(), name: groupName }),
    );
  };
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) close();
      }}
    >
      <DialogPopup className={request.kind === "rename" ? "sm:w-[34rem]" : "sm:max-w-md"}>
        <form
          className="flex min-h-0 flex-col"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <DialogHeader>
            <DialogTitle>
              <span className="flex items-center gap-2">
                <ListTreeIcon className="size-4" />
                {title}
              </span>
            </DialogTitle>
            {removing ? (
              <DialogDescription>
                <T>Threads stay in their current lists.</T>
              </DialogDescription>
            ) : request.kind === "rename" ? (
              <DialogDescription>
                <T>Change the group's name, icon, and color.</T>
              </DialogDescription>
            ) : creatingSubgroup ? (
              <DialogDescription>
                {gt`Starts a new thread inside "${{ parent: request.parentName }} / …"`}
              </DialogDescription>
            ) : null}
          </DialogHeader>
          <DialogPanel>
            {request.kind === "rename" ? (
              <Suspense fallback={<div className="h-[34rem]" />}>
                <GroupIconEditor
                  name={name}
                  onNameChange={setName}
                  fallbackName={request.group.name}
                  icon={icon}
                  onIconChange={setIcon}
                  count={memberCount || request.threads.length}
                />
              </Suspense>
            ) : removing ? null : (
              <Input
                aria-label={creatingSubgroup ? gt`Subgroup name` : gt`Group name`}
                dir="auto"
                autoFocus
                placeholder={
                  creatingSubgroup
                    ? gt`Subgroup name (e.g. Workers)`
                    : gt`Group name (or "Parent / Subgroup")`
                }
                value={name}
                maxLength={creatingSubgroup ? Math.max(1, 77 - request.parentName.length) : 80}
                onChange={(event) => setName(event.target.value)}
              />
            )}
            {request.kind === "add" && groups.length > 0 ? (
              <div className="mt-3 flex flex-col">
                {groups
                  .filter(
                    (g) =>
                      request.threads.some((t) => t.group?.id !== g.id) &&
                      g.name.toLowerCase().includes((groupName ?? "").toLowerCase()),
                  )
                  .map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      disabled={busy}
                      onClick={() => void apply(g)}
                      className="flex h-9 cursor-pointer items-center gap-2 rounded-md px-2 text-left text-sm hover:bg-accent"
                    >
                      <ThreadGroupIcon
                        icon={g.icon}
                        className="size-4 shrink-0 text-muted-foreground"
                      />
                      <span className="truncate" dir={textDirection(g.name)}>
                        {g.name}
                      </span>
                    </button>
                  ))}
              </div>
            ) : null}
          </DialogPanel>
          <DialogFooter>
            <Button type="button" variant="outline" disabled={busy} onClick={close}>
              <T>Cancel</T>
            </Button>
            <Button
              type="submit"
              disabled={
                busy ||
                (creatingSubgroup
                  ? fullSubgroupName === null
                  : !removing && (groupName === null || icon === null))
              }
            >
              {removing
                ? title
                : request.kind === "rename"
                  ? gt`Save`
                  : creatingSubgroup
                    ? gt`Start thread in subgroup`
                    : namedGroup
                      ? gt`Add to group`
                      : gt`Create group`}
            </Button>
          </DialogFooter>
        </form>
      </DialogPopup>
    </Dialog>
  );
}
