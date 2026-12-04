import type { CaseImage } from "../types/case-image"

function isListedCaseImage(image: Pick<CaseImage, "status" | "completedAt">): boolean {
  // Creating an upload session does not mean a radiograph was received.
  return image.status !== "PENDING_UPLOAD" && (image.status !== "CANCELLED" || image.completedAt !== null)
}

function canPreviewCaseImage(image: Pick<CaseImage, "status" | "previewAvailable"> | undefined): boolean {
  return image?.status === "READY" && image.previewAvailable
}

function isTerminalCaseImageStatus(status: string | undefined): boolean {
  return status === "READY" || status === "REJECTED" || status === "FAILED" || status === "CANCELLED"
}

function caseImageViewerMessage(image: Pick<CaseImage, "status"> | undefined, jobStatus?: string, retryAcknowledged = false) {
  if (!image) return "draftEmpty"
  if (image.status === "READY") return "previewUnavailable"
  if (image.status === "CANCELLED") return "cancelledImage"
  if (image.status === "FAILED" && !retryAcknowledged) return "ingestionFailed"
  if (image.status === "REJECTED") return "rejectedImage"
  if (jobStatus === "FAILED") return "ingestionFailed"
  if (image.status === "PENDING_UPLOAD") return "pendingUploadImage"
  return "ingestionPending"
}

export { isListedCaseImage, canPreviewCaseImage, caseImageViewerMessage, isTerminalCaseImageStatus }
