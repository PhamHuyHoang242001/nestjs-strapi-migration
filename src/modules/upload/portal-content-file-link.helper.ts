/** `model` values of the transform-file links for portal content (same names as the old backend). */
export enum PortalContentFileModel {
  AI_APP = 'ai_app',
  AI_USECASE = 'ai_usecase',
  WINNOVATE_IDEA = 'winnovate_idea',
}

/** Link that opens the file through the signed-in transform-file route; null when there is no file. */
export function buildPortalContentFileUrl(
  id: number,
  model: PortalContentFileModel,
  fileUrl?: string | null,
): string | null {
  return fileUrl?.trim() ? `/api/media/transform-file/${id}?model=${model}` : null;
}
