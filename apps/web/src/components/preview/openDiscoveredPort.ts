import type { ScopedThreadRef } from "@t3tools/contracts/environment";
import type { DiscoveredLocalServer } from "@t3tools/contracts/preview";
import {
  mapAtomCommandResult,
  type AtomCommandResult,
} from "@t3tools/client-runtime/state/runtime";

import { resolveDiscoveredServerUrl } from "~/browser/browserTargetResolver";
import type { BrowserSettingsReadError, OpenPreviewMutation } from "~/browser/openFileInPreview";
import { resolvePreviewGatewayUrl, type OpenPreviewGateway } from "~/browser/previewGateway";
import { recordVisitForThread } from "~/browserHistoryStore";
import { startPanelOpen, useRightPanelStore } from "~/rightPanelStore";
import { openPreviewSession } from "./openPreviewSession";
import { previewRuntimeFor } from "~/browser/previewRuntime";

export async function openDiscoveredPort<E, GE>(input: {
  readonly threadRef: ScopedThreadRef;
  readonly port: DiscoveredLocalServer;
  readonly openPreview: OpenPreviewMutation<E>;
  readonly openGateway: OpenPreviewGateway<GE>;
}): Promise<AtomCommandResult<void, E | BrowserSettingsReadError>> {
  const environmentId = input.threadRef.environmentId;
  const openPanel = startPanelOpen();
  const resolvedUrl =
    previewRuntimeFor(environmentId) === "server"
      ? input.port.url
      : ((await resolvePreviewGatewayUrl(environmentId, input.port.url, input.openGateway)) ??
        resolveDiscoveredServerUrl(environmentId, input.port.url));
  const result = await openPreviewSession({
    openPreview: input.openPreview,
    threadRef: input.threadRef,
    url: resolvedUrl,
  });
  return mapAtomCommandResult(result, (snapshot) => {
    recordVisitForThread(input.threadRef, input.port.url);
    openPanel(() => useRightPanelStore.getState().openBrowser(input.threadRef, snapshot.tabId));
  });
}
