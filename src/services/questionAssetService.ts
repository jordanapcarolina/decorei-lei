import {
  uploadQuestionAsset as uploadAsset,
  getQuestionAssetUrl,
} from './questionAssetsService';

// QUESTION_ASSET_COMPATIBILITY_V1

export { getQuestionAssetUrl };

export async function uploadQuestionAsset(
  blob: Blob
): Promise<{
  storagePath: string;
  mimeType: string;
  size: number;
}> {
  const result = await uploadAsset(
    blob,
    crypto.randomUUID()
  );

  return {
    storagePath: result.path,
    mimeType: result.contentType,
    size: result.size,
  };
}