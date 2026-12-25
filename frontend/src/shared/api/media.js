import { apiClient } from './client.js'
import { createMediaClient } from './media-request.js'
import { handleUnauthorized } from './auth-bridge.js'
export { IMAGE_TYPES, MAX_IMAGE_BYTES } from './media-request.js'
const mediaClient = () => createMediaClient(apiClient, import.meta.env.VITE_API_BASE_URL || '/', { onUnauthorized: handleUnauthorized })
export function uploadImage(path, file, options) { return mediaClient().uploadImage(path, file, options) }
export function uploadImagesBatch(recordId, files, options) { return mediaClient().uploadImagesBatch(recordId, files, options) }
export function uploadAvatar(file, options) { return mediaClient().uploadAvatar(file, options) }
export function fetchImage(path, options) { return mediaClient().fetchImage(path, options) }
