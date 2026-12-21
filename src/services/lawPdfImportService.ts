import * as pdfjsLib from 'pdfjs-dist';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

export async function extractLawPdfText(
  file: File,
  onProgress?: (progress: number, message: string) => void
): Promise<string> {
  if (file.type !== 'application/pdf') {
    throw new Error('Selecione um arquivo PDF válido.');
  }

  if (file.size > 20 * 1024 * 1024) {
    throw new Error('O PDF ultrapassa o limite de 20 MB.');
  }

  onProgress?.(5, 'Abrindo PDF...');

  const pdf = await pdfjsLib.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
  }).promise;

  const pages: string[] = [];
  const emptyPages: number[] = [];

  for (let pageNumber = 1; pageNumber <= pdf.numPages; pageNumber += 1) {
    const page = await pdf.getPage(pageNumber);
    const content = await page.getTextContent();

    let pageText = '';
    let previousY: number | undefined;
    let previousEOL = false;
    // LAW_PDF_LINES_V2

    for (const item of content.items) {
      if (!('str' in item) || typeof item.str !== 'string') {
        continue;
      }

      const transform = 'transform' in item ? item.transform : undefined;
      const currentY =
        Array.isArray(transform) && typeof transform[5] === 'number'
          ? transform[5]
          : undefined;

      let separator = '';

      if (pageText.length > 0) {
        separator =
          currentY !== undefined &&
          previousY !== undefined &&
          Math.abs(currentY - previousY) > 2
            ? '\n'
            : ' ';
      }

      if (previousEOL && pageText.length > 0) {
        separator = '\n';
      }

      pageText += separator + item.str;

      previousEOL =
        'hasEOL' in item && item.hasEOL === true;

      if (currentY !== undefined) {
        previousY = currentY;
      }
    }

    const cleanedPage = pageText
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/\n{3,}/g, '\n\n')
      .trim();

    if (cleanedPage) {
      pages.push(cleanedPage);
    } else {
      emptyPages.push(pageNumber);
    }

    onProgress?.(
      5 + Math.round((pageNumber / pdf.numPages) * 90),
      `Lendo página ${pageNumber} de ${pdf.numPages}...`
    );
  }

  if (pages.length === 0) {
    throw new Error(
      'Não foi encontrado texto selecionável. Este PDF pode ser digitalizado como imagem e precisar de OCR.'
    );
  }

  onProgress?.(100, 'Extração concluída.');

  if (emptyPages.length > 0) {
    throw new Error(
      `Extração incompleta: ${pages.length}/${pdf.numPages} páginas com texto. ` +
      `Páginas sem texto: ${emptyPages.join(', ')}. ` +
      'Confira o documento antes de importar.'
    );
  }

  console.info(
    `[Lei seca] ${pages.length}/${pdf.numPages} páginas extraídas.`
  );

  return pages.join('\n\n');
}
