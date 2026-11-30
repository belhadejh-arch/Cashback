// Netlify buffers binary requests as base64. Leave room below its 6 MB envelope.
const TARGET_BYTES = 3.5 * 1024 * 1024;

export async function prepareUploadImage(image: Blob): Promise<Blob> {
  if (image.size <= TARGET_BYTES) return image;
  const url = URL.createObjectURL(image);
  try {
    const decoded = new Image();
    await new Promise<void>((resolve, reject) => {
      decoded.onload = () => resolve();
      decoded.onerror = () => reject(new Error("IMAGE_PROCESSING_FAILED"));
      decoded.src = url;
    });
    const canvas = document.createElement("canvas");
    const context = canvas.getContext("2d");
    if (!context) throw new Error("IMAGE_PROCESSING_FAILED");
    let scale = Math.min(1, 1800 / Math.max(decoded.width, decoded.height));
    for (let attempt = 0; attempt < 6; attempt++) {
      canvas.width = Math.max(1, Math.round(decoded.width * scale));
      canvas.height = Math.max(1, Math.round(decoded.height * scale));
      context.drawImage(decoded, 0, 0, canvas.width, canvas.height);
      const compressed = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error("IMAGE_PROCESSING_FAILED")), "image/jpeg", .82),
      );
      if (compressed.size <= TARGET_BYTES) return compressed;
      scale *= .75;
    }
    throw new Error("IMAGE_TOO_LARGE");
  } finally {
    URL.revokeObjectURL(url);
  }
}
