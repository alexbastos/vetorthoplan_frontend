"use client"

import { Toaster as SonnerToaster } from "sonner"
import { LoaderCircle } from "lucide-react"
import { useTranslations } from "next-intl"
import { useEffect, useState } from "react"
import { createPortal } from "react-dom"
import { NotificationStatusIcon } from "./notification-status-icon"
import styles from "./sonner.module.css"

function Toaster() {
  const t = useTranslations("common.accessibility")
  const [theme, setTheme] = useState<"dark" | "light">("light")
  const [fullscreen, setFullscreen] = useState<Element | null>(null)

  useEffect(() => {
    const syncFullscreen = () => setFullscreen(document.fullscreenElement)
    syncFullscreen()
    document.addEventListener("fullscreenchange", syncFullscreen)
    return () => document.removeEventListener("fullscreenchange", syncFullscreen)
  }, [])

  useEffect(() => {
    const root = document.documentElement
    const syncTheme = () => setTheme(root.classList.contains("dark") ? "dark" : "light")
    const observer = new MutationObserver(syncTheme)

    syncTheme()
    observer.observe(root, { attributeFilter: ["class"], attributes: true })

    return () => observer.disconnect()
  }, [])

  const toaster = (
    <SonnerToaster
      containerAriaLabel={t("notifications")}
      closeButton={false}
      duration={2800}
      gap={12}
      icons={{
        success: <NotificationStatusIcon kind="success" />,
        error: <NotificationStatusIcon kind="error" />,
        warning: <NotificationStatusIcon kind="warning" />,
        info: <NotificationStatusIcon kind="info" />,
        loading: <LoaderCircle aria-hidden="true" className={`${styles.statusIcon} ${styles.iconLoading} animate-spin motion-reduce:animate-none`} />,
      }}
      position="top-right"
      theme={theme}
      toastOptions={{
        classNames: {
          content: styles.content,
          description: styles.description,
          icon: styles.iconWrapper,
          title: styles.title,
          toast: styles.toast,
        },
      }}
    />
  )
  // The browser only displays descendants of the fullscreen element. Keep the
  // same Sonner store and styling visible in the fullscreen viewer.
  return fullscreen ? createPortal(toaster, fullscreen) : toaster
}

export { Toaster }
