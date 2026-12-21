import * as pdfjsLib from 'pdfjs-dist';

// QUESTION_VISUAL_EXTRACTION_V1
pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

export interface PdfVisualRegion {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PdfVisualCrop {
  blob: Blob;
  pageNumber: number;
  region: PdfVisualRegion;
  width: number;
  height: number;
}

export async function extractPdfVisualRegion(
  file: Blob,
  pageNumber: number,
  region: PdfVisualRegion,
  scale = 2
): Promise<PdfVisualCrop> {
  const values = [
    region.x,
    region.y,
    region.width,
    region.height,
    scale,
  ];

  if (
    !values.every(Number.isFinite) ||
    region.x < 0 ||
    region.y < 0 ||
    region.width <= 0 ||
    region.height <= 0 ||
    region.x + region.width > 1 ||
    region.y + region.height > 1 ||
    scale < 1 ||
    scale > 3
  ) {
    throw new Error('Regiao visual invalida.');
  }

  if (file.size === 0 || file.size > 20 * 1024 * 1024) {
    throw new Error('PDF vazio ou superior a 20 MB.');
  }

  const task = pdfjsLib.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
  });

  try {
    const pdf = await task.promise;

    if (
      !Number.isInteger(pageNumber) ||
      pageNumber < 1 ||
      pageNumber > pdf.numPages
    ) {
      throw new Error('Pagina invalida.');
    }

    const page = await pdf.getPage(pageNumber);

    try {
      const viewport = page.getViewport({ scale });
      const pageCanvas = document.createElement('canvas');

      pageCanvas.width = Math.ceil(viewport.width);
      pageCanvas.height = Math.ceil(viewport.height);

      if (pageCanvas.width * pageCanvas.height > 20000000) {
        throw new Error('Pagina excede o limite de renderizacao.');
      }

      const context = pageCanvas.getContext('2d');

      if (!context) {
        throw new Error('Canvas indisponivel.');
      }

      await page.render({
        canvas: pageCanvas,
        canvasContext: context,
        viewport,
      }).promise;

      const x = Math.floor(region.x * pageCanvas.width);
      const y = Math.floor(region.y * pageCanvas.height);

      const width = Math.min(
        pageCanvas.width - x,
        Math.max(1, Math.ceil(region.width * pageCanvas.width))
      );

      const height = Math.min(
        pageCanvas.height - y,
        Math.max(1, Math.ceil(region.height * pageCanvas.height))
      );

      const crop = document.createElement('canvas');

      crop.width = width;
      crop.height = height;

      const cropContext = crop.getContext('2d');

      if (!cropContext) {
        throw new Error('Nao foi possivel criar o recorte.');
      }

      cropContext.fillStyle = '#ffffff';
      cropContext.fillRect(0, 0, width, height);

      cropContext.drawImage(
        pageCanvas,
        x, y, width, height,
        0, 0, width, height
      );

      const blob = await new Promise<Blob>((resolve, reject) => {
        crop.toBlob((result) => {
          if (result) {
            resolve(result);
          } else {
            reject(new Error('Falha ao gerar imagem.'));
          }
        }, 'image/png');
      });

      pageCanvas.width = 0;
      pageCanvas.height = 0;
      crop.width = 0;
      crop.height = 0;

      return {
        blob,
        pageNumber,
        region,
        width,
        height,
      };
    } finally {
      page.cleanup();
    }
  } finally {
    await task.destroy();
  }
}