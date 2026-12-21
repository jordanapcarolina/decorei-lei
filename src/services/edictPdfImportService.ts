import * as pdfjsLib from 'pdfjs-dist';

pdfjsLib.GlobalWorkerOptions.workerSrc = new URL(
  'pdfjs-dist/build/pdf.worker.min.mjs',
  import.meta.url
).toString();

type Progress = (
  progress: number,
  message: string
) => void;

interface Fragment {
  text: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

interface TextRow {
  y: number;
  height: number;
  fragments: Fragment[];
}

// EDT32E_COORDINATE_EXTRACTION_V1
function organizeFragments(
  fragments: Fragment[]
): string {

  const rows: TextRow[] = [];

  const sorted = [...fragments].sort(
    (a, b) => b.y - a.y || a.x - b.x
  );

  for (const fragment of sorted) {

    const tolerance = Math.max(
      2,
      fragment.height * 0.25
    );

    const row = rows.find(candidate =>
      Math.abs(candidate.y - fragment.y) <= tolerance
    );

    if (row) {
      row.fragments.push(fragment);
    } else {
      rows.push({
        y: fragment.y,
        height: fragment.height,
        fragments: [fragment]
      });
    }
  }

  return rows
    .sort((a, b) => b.y - a.y)
    .map(row => {

      const cells = row.fragments.sort(
        (a, b) => a.x - b.x
      );

      let line = '';
      let previous: Fragment | undefined;

      for (const cell of cells) {

        if (previous) {

          const gap =
            cell.x -
            (previous.x + previous.width);

          const threshold = Math.max(
            12,
            row.height * 1.8
          );

          line += gap > threshold
            ? ' | '
            : ' ';
        }

        line += cell.text.trim();
        previous = cell;
      }

      return line.trim();

    })
    .filter(Boolean)
    .join('\n');
}

// EDT32F_OCR_FALLBACK_V1
export async function extractEdictPdfText(
  file: File,
  onProgress?: Progress
): Promise<string> {

  if (
    file.type !== 'application/pdf' &&
    !file.name.toLowerCase().endsWith('.pdf')
  ) {
    throw new Error(
      'Selecione um arquivo PDF válido.'
    );
  }

  if (file.size > 20 * 1024 * 1024) {
    throw new Error(
      'O PDF ultrapassa o limite de 20 MB.'
    );
  }

  onProgress?.(2, 'Abrindo edital...');

  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(
      await file.arrayBuffer()
    )
  });

  let worker:
    Awaited<
      ReturnType<
        typeof import('tesseract.js')['createWorker']
      >
    > | undefined;

  const extractedPages: string[] = [];
  const ocrPages: number[] = [];
  const failedPages: number[] = [];
  const lowConfidencePages: number[] = [];

  let activePage = 0;

  try {

    const pdf = await loadingTask.promise;

    for (
      let pageNumber = 1;
      pageNumber <= pdf.numPages;
      pageNumber++
    ) {

      activePage = pageNumber;

      const page = await pdf.getPage(
        pageNumber
      );

      const baseProgress =
        5 + Math.round(
          ((pageNumber - 1) / pdf.numPages) * 90
        );

      onProgress?.(
        baseProgress,
        `Lendo página ${pageNumber} de ${pdf.numPages}...`
      );

      const content = await page.getTextContent();

      const fragments: Fragment[] = [];

      for (const item of content.items) {

        if (
          !('str' in item) ||
          typeof item.str !== 'string' ||
          !item.str.trim()
        ) continue;

        const transform = item.transform;

        fragments.push({
          text: item.str,
          x: Number(transform[4]) || 0,
          y: Number(transform[5]) || 0,
          width: Number(item.width) || 0,
          height: Math.max(
            1,
            Number(item.height) || 10
          )
        });
      }

      let pageText =
        organizeFragments(fragments);

      const usefulCharacters =
        pageText.replace(
          /[\s|]/g,
          ''
        ).length;

      // Usa OCR apenas em paginas com
      // texto ausente ou muito reduzido.

      if (usefulCharacters < 40) {

        let canvas: HTMLCanvasElement | undefined;

        try {

          if (!worker) {

            onProgress?.(
              baseProgress,
              'Preparando OCR em português...'
            );

            const { createWorker } =
              await import('tesseract.js');

            worker = await createWorker(
              'por',
              1,
              {
                logger: message => {

                  if (
                    message.status ===
                    'recognizing text'
                  ) {
                    onProgress?.(
                      baseProgress,
                      `OCR página ${activePage}: ${
                        Math.round(
                          message.progress * 100
                        )
                      }%`
                    );
                  }
                }
              }
            );
          }

          const viewport =
            page.getViewport({ scale: 1 });

          const scale = Math.min(
            2.5,
            2500 / Math.max(
              viewport.width,
              viewport.height
            )
          );

          const renderViewport =
            page.getViewport({ scale });

          canvas =
            document.createElement('canvas');

          canvas.width =
            Math.ceil(renderViewport.width);

          canvas.height =
            Math.ceil(renderViewport.height);

          const context =
            canvas.getContext('2d');

          if (!context) {
            throw new Error(
              'Não foi possível renderizar a página.'
            );
          }

          await page.render({
            canvasContext: context,
            viewport: renderViewport,
            canvas
          }).promise;

          const result =
            await worker.recognize(canvas);

          const recognized =
            result.data.text.trim();

          if (
            recognized.length >
            pageText.trim().length
          ) {
            pageText = recognized;
            ocrPages.push(pageNumber);

            if (result.data.confidence < 75) {
              lowConfidencePages.push(
                pageNumber
              );
            }
          }

        } catch (error) {

          console.warn(
            `Falha de OCR na página ${pageNumber}`,
            error
          );

          failedPages.push(pageNumber);

        } finally {

          if (canvas) {
            canvas.width = 0;
            canvas.height = 0;
          }
        }
      }

      if (!pageText.trim()) {

        if (!failedPages.includes(pageNumber)) {
          failedPages.push(pageNumber);
        }

      } else {

        extractedPages.push(
          pageText.trim()
        );
      }

      page.cleanup();

      onProgress?.(
        5 + Math.round(
          (pageNumber / pdf.numPages) * 90
        ),
        `Página ${pageNumber} de ${pdf.numPages} processada.`
      );
    }

    if (
      extractedPages.length === 0 ||
      failedPages.length > 0
    ) {
      throw new Error(
        'Extração incompleta. Confira as páginas: ' +
        failedPages.join(', ') +
        '. Nenhuma importação automática foi confirmada.'
      );
    }

    if (lowConfidencePages.length > 0) {
      throw new Error(
        'OCR com baixa confiança nas páginas: ' +
        lowConfidencePages.join(', ') +
        '. Utilize uma cópia mais legível do edital.'
      );
    }

    console.info(
      '[Edital PDF]',
      {
        pages: pdf.numPages,
        ocrPages,
        lowConfidencePages
      }
    );

    onProgress?.(
      100,
      ocrPages.length > 0
        ? 'Extração com OCR concluída. Confira os dados.'
        : 'Extração textual concluída. Confira os dados.'
    );

    return extractedPages.join('\n\n');

  } finally {

    try {
      if (worker) {
        await worker.terminate();
      }
    } finally {
      await loadingTask.destroy();
    }
  }
}