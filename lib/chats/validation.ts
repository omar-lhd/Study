export const MAX_CHAT_ATTACHMENT_BYTES = 50 * 1024 * 1024
export const MAX_STORY_IMAGE_BYTES = 10 * 1024 * 1024

export type ChatMediaValidationError = 'fileTypeInvalid' | 'fileTooLarge'
export type StoryImageValidationError = 'imageTypeInvalid' | 'imageTooLarge'

export function normalizeMediaMimeType(mimeType: string): string {
  return mimeType.split(';', 1)[0]?.trim().toLowerCase() ?? ''
}

export function validateChatMedia(
  media: Pick<Blob, 'type' | 'size'>,
  isVoiceMessage = false,
): ChatMediaValidationError | null {
  const mimeType = normalizeMediaMimeType(media.type)
  const allowedImages = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif']
  const allowedAudio = ['audio/webm', 'audio/ogg', 'audio/mp4']
  const allowed = isVoiceMessage
    ? allowedAudio.includes(mimeType)
    : allowedImages.includes(mimeType) || mimeType === 'application/pdf' || mimeType === 'text/plain'

  if (!allowed) return 'fileTypeInvalid'
  if (media.size <= 0 || media.size > MAX_CHAT_ATTACHMENT_BYTES) return 'fileTooLarge'
  return null
}

export function validateStoryImage(
  image: Pick<Blob, 'type' | 'size'>,
): StoryImageValidationError | null {
  const mimeType = normalizeMediaMimeType(image.type)
  if (!['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'].includes(mimeType)) return 'imageTypeInvalid'
  if (image.size <= 0 || image.size > MAX_STORY_IMAGE_BYTES) return 'imageTooLarge'
  return null
}

export function formatMediaDuration(durationMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(durationMs / 1000))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = String(totalSeconds % 60).padStart(2, '0')
  return `${minutes}:${seconds}`
}
