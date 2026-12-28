import {
  appendReportCode,
  buildTransformFileUrl,
  isExternalTransformFile,
  TransformFileAudience,
  TransformFileModel,
} from '@common/transform-file';

export type DescriptiveFileOwner = TransformFileModel.BI_DESCRIPTIVE_REPORT | TransformFileModel.BI_DESCRIPTIVE_HISTORY_REPORT;

// PowerBI / Superset links open directly; uploaded files go through the guarded transform-file route
export function buildDescriptiveFileUrl(params: {
  id: number;
  model: DescriptiveFileOwner;
  fileUrl: string;
  type: string;
  code?: string | null;
  audience: TransformFileAudience;
}): string {
  if (isExternalTransformFile(params.type)) return appendReportCode(params.fileUrl, params.code);
  return buildTransformFileUrl({
    id: params.id,
    model: params.model,
    audience: params.audience,
    reportCode: params.code,
  });
}
