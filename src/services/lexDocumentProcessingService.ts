/* LEX_F_DOCUMENT_PROCESSING_V1 */

export const MAX_PDF_PAGES = 200;
export const MAX_OCR_PAGES = 30;
export const MAX_EXTRACTED_TEXT = 240000;
export const DOCUMENT_BLOCK_SIZE = 12000;
export const MAX_DOCUMENT_BLOCKS = 20;

export type DocumentExtraction = {
  text: string;
  totalPages: number;
  pagesWithText: number;
  ocrPages: number;
  failedPages: number[];
  partial: boolean;
};

export async function extractLexPdf(
  file: File
): Promise<DocumentExtraction> {

  const pdfjs = await import('pdfjs-dist');

  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    'pdfjs-dist/build/pdf.worker.min.mjs',
    import.meta.url
  ).toString();

  const task = pdfjs.getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
  });

  let worker:
    Awaited<ReturnType<typeof import('tesseract.js')['createWorker']>>
    | undefined;

  const parts: string[] = [];
  const failedPages: number[] = [];

  let pagesWithText = 0;
  let ocrPages = 0;
  let ocrAttempts = 0;
  let chars = 0;
  let partial = false;

  try {

    const pdf = await task.promise;

    const pageLimit = Math.min(
      pdf.numPages,
      MAX_PDF_PAGES
    );

    if (pageLimit < pdf.numPages) partial = true;

    for (let number = 1; number <= pageLimit; number++) {

      if (chars >= MAX_EXTRACTED_TEXT) {
        partial = true;
        break;
      }

      let page:
        Awaited<ReturnType<typeof pdf.getPage>>
        | undefined;

      let canvas: HTMLCanvasElement | undefined;

      try {

        page = await pdf.getPage(number);

        const content = await page.getTextContent();

        let text = content.items
          .map(item =>
            'str' in item
              ? item.str + ('hasEOL' in item && item.hasEOL ? '\n' : ' ')
              : ''
          )
          .join('')
          .trim();

        let method = 'extracao textual';

        if (text.length < 40 && ocrAttempts < MAX_OCR_PAGES) {

          ocrAttempts++;

          try {

            if (!worker) {

              const {createWorker} = await import('tesseract.js');

              worker = await createWorker('por+eng');
            }

            const original = page.getViewport({scale:1});

            const scale = Math.min(
              2,
              Math.sqrt(
                8000000 / Math.max(
                  1,
                  original.width * original.height
                )
              )
            );

            const viewport = page.getViewport({scale});

            canvas = document.createElement('canvas');

            canvas.width = Math.ceil(viewport.width);
            canvas.height = Math.ceil(viewport.height);

            const context = canvas.getContext('2d');

            if (!context) {
              throw new Error('Canvas indisponivel');
            }

            await page.render({
              canvas,
              canvasContext:context,
              viewport
            }).promise;

            const result = await worker.recognize(canvas);

            const recognized = result.data.text.trim();

            if (recognized.length > text.length) {
              text = recognized;
              method = 'OCR';
              ocrPages++;
            }

          } catch {

            partial = true;
          }
        }

        if (text.length < 40) {
          failedPages.push(number);
          partial = true;
        }

        if (!text) continue;

        const block =
          '\n\n[PAGINA '+number+' - '+method+']\n'+text;

        const available = MAX_EXTRACTED_TEXT-chars;

        if (block.length > available) {
          parts.push(block.slice(0,available));
          chars += available;
          partial = true;
          break;
        }

        parts.push(block);
        chars += block.length;
        pagesWithText++;

      } catch {

        failedPages.push(number);
        partial = true;

      } finally {

        if (canvas) {
          canvas.width = 0;
          canvas.height = 0;
        }

        page?.cleanup();
      }
    }

    return {
      text:parts.join(''),
      totalPages:pdf.numPages,
      pagesWithText,
      ocrPages,
      failedPages,
      partial
    };

  } finally {

    if (worker) {
      try {
        await worker.terminate();
      } catch {
        // Limpeza local.
      }
    }

    await task.destroy();
  }
}

export function splitLexDocument(text:string):string[] {

  const blocks:string[] = [];

  let cursor = 0;

  while (cursor < text.length) {

    let end = Math.min(
      cursor+DOCUMENT_BLOCK_SIZE,
      text.length
    );

    if (end < text.length) {

      const newline = text.lastIndexOf('\n',end);

      if (newline > cursor+DOCUMENT_BLOCK_SIZE/2) {
        end = newline+1;
      }
    }

    blocks.push(text.slice(cursor,end));

    cursor = end;
  }

  return blocks;
}

export function describeLexExtraction(
  result:DocumentExtraction
):string {

  return [
    '[RELATORIO LOCAL DE EXTRACAO]',
    'Paginas no PDF: '+result.totalPages,
    'Paginas com texto incluido: '+result.pagesWithText,
    'Paginas com OCR aproveitado: '+result.ocrPages,
    'Paginas com texto insuficiente ou falha: '+
      (result.failedPages.join(', ') || 'nenhuma registrada'),
    'Extracao parcial: '+(result.partial?'sim':'nao'),
    'A extracao textual nao comprova leitura de figuras, tabelas ou diagramas.',
    'OCR pode conter erros de reconhecimento.',
    '[FIM DO RELATORIO LOCAL]'
  ].join('\n');
}