"use client"

import { useEffect, useId, useRef } from "react"

import { toast } from "@/lib/notifications"

type ViewerNotice = {
  kind: "info" | "warning" | "error" | "loading"
  title: string
  description: string
  persistent?: boolean
}

/** One informational notification per mounted image/controller. */
function useViewerNotification(owner: object | string, notice: ViewerNotice | null) {
  const id = useId()
  const shown = useRef(false)
  const kind = notice?.kind, title = notice?.title, description = notice?.description
  const persistent = notice?.persistent !== false

  useEffect(() => {
    return () => {
      if (shown.current) { toast.dismiss(id); shown.current = false }
    }
  }, [id, owner])

  useEffect(() => {
    if (!kind || !title || !description) {
      if (shown.current) { toast.dismiss(id); shown.current = false }
      return
    }
    shown.current = true
    toast[kind](title, {
      id, description, duration: persistent ? Infinity : undefined, dismissible: !persistent,
    })
  }, [id, owner, kind, title, description, persistent])
}

export { useViewerNotification }
export type { ViewerNotice }
