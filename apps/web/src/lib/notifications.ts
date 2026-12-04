import { toast as sonnerToast, type ExternalToast } from "sonner"

type NotificationOptions = Omit<ExternalToast, "description" | "icon" | "action" | "cancel" | "closeButton" | "onDismiss" | "onAutoClose"> & {
  description: string
}

// Notifications carry information. Editor commands belong to editor controls,
// including for untyped callers and stale options from an earlier render.
function informativeOptions(options: NotificationOptions): ExternalToast {
  return { ...options, action: undefined, cancel: undefined, closeButton: false, onDismiss: undefined, onAutoClose: undefined }
}

type Notification = (title: string, options: NotificationOptions) => string | number

// Each notification has a status icon, a short title and a required description.
// Read Sonner methods when called so updates and dismissals share its one store.
const toast: Record<"success" | "error" | "warning" | "info" | "loading", Notification> & {
  dismiss: typeof sonnerToast.dismiss
} = {
  success: (title, options) => sonnerToast.success(title, informativeOptions(options)),
  error: (title, options) => sonnerToast.error(title, informativeOptions(options)),
  warning: (title, options) => sonnerToast.warning(title, informativeOptions(options)),
  info: (title, options) => sonnerToast.info(title, informativeOptions(options)),
  loading: (title, options) => sonnerToast.loading(title, informativeOptions(options)),
  dismiss: id => sonnerToast.dismiss(id),
}

export { toast }
export type { NotificationOptions }
