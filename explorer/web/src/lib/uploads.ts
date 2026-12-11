// Photos the person adds stay in this tab's memory; the URL only carries a short id (?img=ab12cd).

type Upload = { blob: Blob; url: string }
const store = new Map<string, Upload>()

export function addUpload(blob: Blob): string {
  const id = Math.random().toString(36).slice(2, 10)
  store.set(id, { blob, url: URL.createObjectURL(blob) })
  return id
}

export const getUpload = (id?: string): Upload | undefined => (id ? store.get(id) : undefined)

/** CLIP sees 224 px, so photos are shrunk to 512 px before sending: quicker, and HEIC from an iPhone becomes JPEG
 *  when the browser can decode it. If it can't, the original goes to the server, which tries itself. */
export async function shrink(file: Blob): Promise<Blob> {
  try {
    const bitmap = await createImageBitmap(file)
    const scale = Math.min(1, 512 / Math.max(bitmap.width, bitmap.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.round(bitmap.width * scale)
    canvas.height = Math.round(bitmap.height * scale)
    canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height)
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.9))
    return blob ?? file
  } catch {
    return file
  }
}
