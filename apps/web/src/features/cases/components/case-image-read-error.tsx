"use client"

import { useQueryClient } from "@tanstack/react-query"
import { FileImage, RefreshCw } from "lucide-react"
import { useTranslations } from "next-intl"
import { useEffect, useState } from "react"

import { Button } from "@/components/ui/button"

import { imagePlanQueryOptions } from "../lib/image-plan-query-options"
import { hasWorkspaceChanges } from "../lib/workspace-plan-draft"
import type { CaseImage } from "../types/case-image"

/** As in the reference, a radiograph whose plan cannot be read is closed.
 * Its unsaved changes stay in memory and return to the board when it opens again. */
function CaseImageReadError({ image, onReady }: { image: Pick<CaseImage, "caseId" | "id">; onReady: () => void }) {
  const t = useTranslations("cases.workspace"), client = useQueryClient()
  const [reading, setReading] = useState(false)
  const pending = hasWorkspaceChanges(client, image.caseId, image.id)
  useEffect(() => {
    if (!pending) return
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = "" }
    window.addEventListener("beforeunload", warn)
    return () => window.removeEventListener("beforeunload", warn)
  }, [pending])

  async function retry() {
    setReading(true)
    try {
      await client.fetchQuery(imagePlanQueryOptions(client, { caseId: image.caseId, imageId: image.id }))
      onReady()
    } catch { setReading(false) }
  }

  return <section className="order-2 flex min-h-[28rem] items-center justify-center overflow-hidden rounded-[var(--radius-token-md)] border border-border bg-[var(--case-viewer-shell)] px-6 text-center text-white lg:col-start-2 lg:row-start-1 lg:min-h-0 lg:order-none">
    <div className="max-w-xs" role="alert">
      <FileImage aria-hidden="true" className="mx-auto size-9 text-white/40" />
      <h2 className="mt-4 text-base font-semibold">{t("planReadError.title")}</h2>
      <p className="mt-2 text-[13px] leading-5 text-white/60">{t(pending ? "planReadError.pending" : "planReadError.description")}</p>
      <Button className="mt-4" disabled={reading} loading={reading} onClick={() => void retry()} size="sm" type="button" variant="secondary"><RefreshCw aria-hidden="true" />{t("retry")}</Button>
    </div>
  </section>
}

export { CaseImageReadError }
