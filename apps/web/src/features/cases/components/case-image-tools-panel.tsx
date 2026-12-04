"use client"

import { AngleIcon } from "@phosphor-icons/react/dist/csr/Angle"
import { ArrowClockwiseIcon } from "@phosphor-icons/react/dist/csr/ArrowClockwise"
import { CircleIcon } from "@phosphor-icons/react/dist/csr/Circle"
import { CrosshairIcon } from "@phosphor-icons/react/dist/csr/Crosshair"
import { RulerIcon } from "@phosphor-icons/react/dist/csr/Ruler"
import { ScissorsIcon } from "@phosphor-icons/react/dist/csr/Scissors"
import { useTranslations } from "next-intl"
import { Tooltip } from "radix-ui"
import { useId } from "react"

import { CasePanelChoice } from "./case-panel-choice"

function CaseImageToolsPanel({ openDisabled, onOpen, readError, canRetryRead, onRetryRead, loading, distanceActive, angleActive = false, angleEntry, savedCircleEntry, landmarksEntry, landmarksActive = false, tploActive = false, tploEntry }: {
  openDisabled: boolean; onOpen: () => void
  readError: boolean; canRetryRead: boolean; onRetryRead: () => void; loading: boolean; distanceActive: boolean; angleActive?: boolean
  angleEntry?: { disabled: boolean; onOpen: () => void }
  savedCircleEntry?: { disabled: boolean; active: boolean; onOpen: () => void }
  landmarksEntry?: { disabled: boolean; onOpen: () => void }
  landmarksActive?: boolean
  tploActive?: boolean; tploEntry?: { disabled: boolean; onOpen: () => void }
}) {
  const t = useTranslations("cases.workspace.tools")
  const tDistance = useTranslations("cases.workspace.distance")
  const tLandmarks = useTranslations("cases.workspace.landmarks")
  const tTplo = useTranslations("cases.workspace.tplo")
  const id = useId()
  return <section aria-labelledby={`${id}-measurements`} className="space-y-3">
    <h3 className="px-2 text-[10px] font-medium tracking-wide text-muted-foreground uppercase" id={`${id}-measurements`}>{t("measurements")}</h3>
    <div className="flex flex-col gap-0.5" role="group" aria-labelledby={`${id}-measurements`}>
      <Tooltip.Provider delayDuration={200}><Tooltip.Root><Tooltip.Trigger asChild>
      <CasePanelChoice layout="row" aria-describedby={readError ? id : undefined} aria-disabled={readError ? !canRetryRead : undefined} active={distanceActive}
        className={readError ? "text-destructive enabled:hover:text-destructive" : undefined} label={readError ? tDistance("readAgain") : t("catalog.linearMeasure")}
        data-distance-tool disabled={!readError && openDisabled && !distanceActive}
        onClick={() => { if (readError) { if (canRetryRead) onRetryRead() } else if (!openDisabled) onOpen() }}>
        {readError ? <ArrowClockwiseIcon aria-hidden="true" size={16} weight="regular" /> : <RulerIcon aria-hidden="true" size={16} weight="regular" />}
      </CasePanelChoice>
      </Tooltip.Trigger>{readError ? <>
        <span className="sr-only" id={id}>{tDistance("readErrorDescription")}</span>
        <Tooltip.Portal><Tooltip.Content className="z-50 max-w-[min(18rem,calc(100vw-2rem))] rounded-[var(--radius-token-md)] border border-border bg-card px-3 py-2 text-xs leading-relaxed text-foreground shadow-[var(--shadow-elevated)]"
          collisionPadding={16} side="right" sideOffset={6}>{tDistance("readErrorDescription")}</Tooltip.Content></Tooltip.Portal>
      </> : null}</Tooltip.Root></Tooltip.Provider>
      <CasePanelChoice layout="row" active={angleActive} aria-disabled={angleEntry?.disabled ?? true} data-angle-tool label={t("catalog.angle")}
        disabled={!angleActive && (angleEntry?.disabled ?? true)}
        onClick={() => { if (angleEntry && !angleEntry.disabled) angleEntry.onOpen() }}>
        <AngleIcon aria-hidden="true" size={16} weight="regular" />
      </CasePanelChoice>
    </div>
    {savedCircleEntry ? <CasePanelChoice layout="row" label={t("savedCircles")} active={savedCircleEntry.active}
      disabled={savedCircleEntry.disabled} onClick={savedCircleEntry.onOpen}>
      <CircleIcon aria-hidden="true" size={16} weight="regular" />
    </CasePanelChoice> : null}
    <div className="space-y-2 border-t border-border pt-3">
      <h3 className="px-2 text-[10px] font-medium tracking-wide text-muted-foreground uppercase" id={`${id}-planning`}>{t("planning")}</h3>
      <div className="flex flex-col gap-0.5" role="group" aria-labelledby={`${id}-planning`}>
        <CasePanelChoice layout="row" active={landmarksActive} disabled={landmarksEntry?.disabled ?? true} aria-disabled={landmarksEntry?.disabled ?? true}
          data-landmarks-tool label={tLandmarks("entryTitle")} className="w-full"
          onClick={() => { if (landmarksEntry && !landmarksEntry.disabled) landmarksEntry.onOpen() }}><CrosshairIcon aria-hidden="true" size={16} weight="regular" /></CasePanelChoice>
        <CasePanelChoice layout="row" active={tploActive} disabled={tploEntry?.disabled ?? true} aria-disabled={tploEntry?.disabled ?? true}
          data-tplo-tool label={tTplo("title")} className="w-full"
          onClick={() => { if (tploEntry && !tploEntry.disabled) tploEntry.onOpen() }}><ScissorsIcon aria-hidden="true" size={16} weight="regular" /></CasePanelChoice>
      </div>
    </div>
    {loading ? <p aria-busy="true" className="sr-only" role="status">{tDistance("loadingSaved")}</p> : null}
  </section>
}

export { CaseImageToolsPanel }
