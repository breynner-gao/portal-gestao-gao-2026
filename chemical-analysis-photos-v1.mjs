const extensions = {'image/jpeg':'jpg','image/png':'png','image/webp':'webp'};
export const analysisPhotoLimit = 8;
export const analysisPhotoBytes = 10 * 1024 * 1024;

export function validateAnalysisPhotos(files, currentCount) {
  if (currentCount + files.length > analysisPhotoLimit) throw Error('A coleta aceita até oito fotos.');
  for (const file of files) {
    if (!Object.hasOwn(extensions,file.type) || file.size < 1 || file.size > analysisPhotoBytes) {
      throw Error('Use fotos JPG, PNG ou WebP com até 10 MB.');
    }
  }
}

export async function persistAnalysisPhotos({files,org,sample,upload,attach}) {
  for (const item of files) {
    if (item.attached) continue;
    item.path ||= org+'/'+sample+'/'+item.id+'.'+extensions[item.file.type];
    if (!item.uploaded) {
      try {
        await upload(item.path,item.file);
      } catch (error) {
        if (!/already exists|duplicate|resource already/i.test(error.message)) throw error;
      }
      item.uploaded=true;
    }
    await attach({p_sample:sample,p_id:item.id,p_name:item.file.name,p_path:item.path});
    item.attached=true;
  }
}
