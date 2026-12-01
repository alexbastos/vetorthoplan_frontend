import type { QueryClient } from "@tanstack/react-query"

import type { ImagePlan } from "../schemas/image-plan.schema"
import type { SaveViewerStateInput } from "../schemas/image-plan-command.schema"
import { editorHasChanges, type CalibrationEditor } from "./calibration-editor"
import { distanceEditorHasChanges, type DistanceEditor } from "./distance-editor"
import { angleEditorHasChanges, type AngleEditor } from "./angle-editor"
import { circleEditorHasChanges, type CircleEditor } from "./circle-editor"
import { landmarksEditorHasChanges, type LandmarksEditor } from "./landmarks-editor"
import { tploDraftHasChanges, type TploDraft } from "./tplo-draft"
import { qualityHasChanges, type ImageQualityDraft } from "./image-quality-draft"

function clinicalSnapshot(document: ImagePlan["document"]) {
  const { viewer_state: _viewerState, ...clinical } = document
  const ordered = (value: unknown): unknown => Array.isArray(value) ? value.map(ordered)
    : value && typeof value === "object" ? Object.fromEntries(Object.entries(value).sort(([a], [b]) => a.localeCompare(b)).map(([key, item]) => [key, ordered(item)])) : value
  return JSON.stringify(ordered(clinical))
}

function acknowledgeVisualCleanEditors(client: QueryClient, caseId: string, imageId: string,
  before: ImagePlan | undefined, after: ImagePlan, command: SaveViewerStateInput) {
  if (!before || before.revision !== command.baseRevision || after.revision !== command.baseRevision + 1
    || clinicalSnapshot(before.document) !== clinicalSnapshot(after.document)) return
  const refresh = (family: string, dirty: (value: Record<string, unknown>) => boolean) => {
    const key = ["cases", `image-${family}-draft`, caseId, imageId] as const
    const draft = client.getQueryData<Record<string, unknown> | null>(key)
    if (!draft || draft.baseRevision !== before.revision) return
    try {
      if (!dirty(draft)) client.setQueryData(key, { ...draft, baseRevision: after.revision })
    } catch {}
  }
  refresh("calibration", draft => editorHasChanges(draft as CalibrationEditor, before))
  refresh("distance", draft => distanceEditorHasChanges(draft as DistanceEditor, before))
  refresh("angle", draft => angleEditorHasChanges(draft as AngleEditor, before))
  refresh("circle", draft => circleEditorHasChanges(draft as CircleEditor, before))
  refresh("landmarks", draft => landmarksEditorHasChanges(draft as LandmarksEditor, before))
  refresh("tplo", draft => tploDraftHasChanges(draft as TploDraft, before))
  refresh("quality", draft => qualityHasChanges(draft as ImageQualityDraft, before))
}

export { acknowledgeVisualCleanEditors, clinicalSnapshot }
