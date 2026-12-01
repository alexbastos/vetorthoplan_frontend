function viewerJpegFilename(name: string) {
  const stem = name.replace(/\.[^.]+$/, "").replace(/[<>:"/\\|?*\u0000-\u001f]/g, "_").trim().replace(/[. ]+$/, "")
  return `${stem.slice(0, 180) || "radiografia"}.jpg`
}

function createViewerJpeg(source: HTMLCanvasElement, background: string): Promise<Blob> {
  return new Promise((resolve, reject) => {
    if (source.width <= 0 || source.height <= 0) { reject(new Error("VIEWER_IMAGE_UNAVAILABLE")); return }
    const canvas = source.ownerDocument.createElement("canvas")
    canvas.width = source.width; canvas.height = source.height
    try {
      const context = canvas.getContext("2d")
      if (!context) throw new Error("VIEWER_IMAGE_CONTEXT_UNAVAILABLE")
      context.fillStyle = background
      context.fillRect(0, 0, canvas.width, canvas.height)
      context.drawImage(source, 0, 0)
      canvas.toBlob(blob => {
        canvas.width = 0; canvas.height = 0
        if (blob?.type === "image/jpeg") resolve(blob)
        else reject(new Error("VIEWER_IMAGE_ENCODING_FAILED"))
      }, "image/jpeg", 0.95)
    } catch (error) {
      canvas.width = 0; canvas.height = 0
      reject(error)
    }
  })
}

function saveViewerJpeg(blob: Blob, name: string, document: Document) {
  const urlApi = document.defaultView!.URL
  const url = urlApi.createObjectURL(blob), link = document.createElement("a")
  link.href = url; link.download = viewerJpegFilename(name)
  try {
    document.body.append(link)
    link.click()
  } catch (error) {
    urlApi.revokeObjectURL(url)
    throw error
  } finally { link.remove() }
  document.defaultView!.setTimeout(() => urlApi.revokeObjectURL(url), 1000)
}

export { createViewerJpeg, saveViewerJpeg, viewerJpegFilename }
