import { Button as DSButton } from "../../components/ui/designSystem";
import { useEffect, useRef, useState } from 'react';
import * as pdfjs from 'pdfjs-dist';
import { extractPdfVisualRegion } from '../../services/questionVisualExtractionService';

// QUESTION_PDF_VIEWER_V1

import type { PointerEvent } from 'react';
import type {
  PdfVisualRegion,
  PdfVisualCrop
} from '../../services/questionVisualExtractionService';

interface QuestionPdfViewerProps {
  onCrop?: (crop: PdfVisualCrop) => void;
  file: Blob;
  initialPage?: number;
  onPageChange?: (page: number) => void;
}

export function QuestionPdfViewer({
  file,
  initialPage = 1,
  onPageChange,
  onCrop,
}: QuestionPdfViewerProps) {
  const [page, setPage] = useState(initialPage);
  const [total, setTotal] = useState(0);
  const [zoom, setZoom] = useState(100);
  const [image, setImage] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    setPage(initialPage);
  }, [file, initialPage]);

  useEffect(() => {
    let active = true;
    let task: ReturnType<typeof pdfjs.getDocument> | undefined;

    setTotal(0);

    void (async () => {
      try {
        const data = new Uint8Array(await file.arrayBuffer());
        if (!active) return;

        task = pdfjs.getDocument({ data });
        const document = await task.promise;

        if (active) {
          setTotal(document.numPages);
          setPage(previous =>
            Math.min(Math.max(previous, 1), document.numPages)
          );
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error ? err.message : 'Falha ao abrir PDF.'
          );
        }
      }
    })();

    return () => {
      active = false;
      if (task) void task.destroy().catch(() => {});
    };
  }, [file]);

  useEffect(() => {
    let active = true;
    let url = '';

    setImage('');
    setLoading(true);
    setError('');

    void extractPdfVisualRegion(
      file,
      page,
      { x: 0, y: 0, width: 1, height: 1 },
      2
    )
      .then(result => {
        if (!active) return;

        url = URL.createObjectURL(result.blob);
        setImage(url);
      })
      .catch(err => {
        if (active) {
          setError(
            err instanceof Error ? err.message : 'Falha na renderizacao.'
          );
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
      if (url) URL.revokeObjectURL(url);
    };
  }, [file, page]);

  // PDF_REGION_SELECTION_V1
  const [selecting, setSelecting] = useState(false);
  const [region, setRegion] = useState<PdfVisualRegion | null>(null);
  const [cropPreview, setCropPreview] = useState('');
  const [cropping, setCropping] = useState(false);
  const [cropError, setCropError] = useState('');
  const [cropResult, setCropResult] = useState<PdfVisualCrop | null>(null);

  const startPoint = useRef<{ x: number; y: number } | null>(null);
  const generation = useRef(0);

  useEffect(() => {
    generation.current += 1;
    startPoint.current = null;
    setSelecting(false);
    setRegion(null);
    setCropResult(null);
    setCropError('');
    setCropping(false);
  }, [file, page]);

  useEffect(() => {
    if (!cropResult) {
      setCropPreview('');
      return;
    }

    const url = URL.createObjectURL(cropResult.blob);
    setCropPreview(url);

    return () => URL.revokeObjectURL(url);
  }, [cropResult]);

  function getPoint(event: PointerEvent<HTMLDivElement>) {
    const bounds = event.currentTarget.getBoundingClientRect();

    return {
      x: Math.max(0, Math.min(1,
        (event.clientX - bounds.left) / bounds.width
      )),
      y: Math.max(0, Math.min(1,
        (event.clientY - bounds.top) / bounds.height
      )),
    };
  }

  function beginSelection(event: PointerEvent<HTMLDivElement>) {
    if (!selecting || cropping || event.button !== 0) return;

    event.preventDefault();
    startPoint.current = getPoint(event);
    setRegion(null);
    setCropResult(null);
    setCropError('');
    event.currentTarget.setPointerCapture(event.pointerId);
  }

  function updateSelection(event: PointerEvent<HTMLDivElement>) {
    if (!selecting || !startPoint.current) return;

    const point = getPoint(event);
    const start = startPoint.current;

    setRegion({
      x: Math.min(start.x, point.x),
      y: Math.min(start.y, point.y),
      width: Math.abs(point.x - start.x),
      height: Math.abs(point.y - start.y),
    });
  }

  function finishSelection(event: PointerEvent<HTMLDivElement>) {
    if (!startPoint.current) return;

    updateSelection(event);
    startPoint.current = null;

    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  }

  async function generateCrop() {
    if (!region || region.width < 0.005 ||
        region.height < 0.005 || cropping) {
      return;
    }

    const currentGeneration = generation.current;

    setCropping(true);
    setCropError('');
    setCropResult(null);

    try {
      const result = await extractPdfVisualRegion(
        file, page, region, 3
      );

      if (generation.current !== currentGeneration) return;

      setCropResult(result);
      setSelecting(false);
    } catch (err) {
      if (generation.current === currentGeneration) {
        setCropError(
          err instanceof Error ? err.message : 'Falha no recorte.'
        );
      }
    } finally {
      if (generation.current === currentGeneration) {
        setCropping(false);
      }
    }
  }
  function navigate(next: number) {
    if (next < 1 || next > total) return;
    setPage(next);
    onPageChange?.(next);
  }

  const buttonClass =
    'px-4 py-2 rounded-full border border-slate-600 ' +
    'bg-slate-800 text-slate-100 hover:bg-slate-700 ' +
    'disabled:opacity-40 disabled:cursor-not-allowed';

  return (
    <section className="min-w-0 rounded-xl border border-slate-700 bg-[#0f1626] p-4 space-y-4 text-slate-100">
      <div>
        <h3 className="text-xl font-semibold">
          Documento original
        </h3>
        <p className="text-sm text-slate-400">
          Confira o conteudo diretamente no PDF.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <DSButton
          type="button"
          className={buttonClass}
          disabled={page <= 1 || loading}
          onClick={() => navigate(page - 1)}
        >
          Anterior
        </DSButton>

        <span className="font-semibold">
          Pagina {page} de {total || '...'}
        </span>

        <DSButton
          type="button"
          className={buttonClass}
          disabled={page >= total || loading}
          onClick={() => navigate(page + 1)}
        >
          Proxima
        </DSButton>
      </div>

      <div className="flex flex-wrap items-center justify-center gap-3">
        <DSButton
          type="button"
          aria-label="Reduzir ampliacao"
          className={buttonClass}
          disabled={zoom <= 75}
          onClick={() => setZoom(z => Math.max(75, z - 25))}
        >
          -
        </DSButton>

        <DSButton
          type="button"
          className={buttonClass}
          onClick={() => setZoom(100)}
        >
          {zoom}%
        </DSButton>

        <DSButton
          type="button"
          aria-label="Aumentar ampliacao"
          className={buttonClass}
          disabled={zoom >= 250}
          onClick={() => setZoom(z => Math.min(250, z + 25))}
        >
          +
        </DSButton>
      </div>

      {error && (
        <div role="alert" className="rounded-lg border border-red-500/30 bg-red-950/30 p-4 text-red-300">
          {error}
        </div>
      )}

      <div
        className="overflow-auto rounded-lg border border-slate-700 bg-slate-950 p-2"
        style={{ maxHeight: '75vh', minHeight: 320 }}
      >
        {loading && (
          <div className="p-8 text-center text-slate-400">
            Renderizando documento original...
          </div>
        )}

        {!loading && image && (
          <div
            className="relative mx-auto select-none"
            style={{
              width: `${zoom}%`,
              cursor: selecting ? 'crosshair' : 'default',
              touchAction: selecting ? 'none' : 'auto',
            }}
            onPointerDown={beginSelection}
            onPointerMove={updateSelection}
            onPointerUp={finishSelection}
            onPointerCancel={() => {
              startPoint.current = null;
              setRegion(null);
            }}
          >
            <img
              src={image}
              alt={`Pagina ${page} do documento original`}
              draggable={false}
              className="block w-full h-auto pointer-events-none"
            />

            {region && (
              <div
                className="absolute pointer-events-none border-2 border-sky-400 bg-sky-400/20"
                style={{
                  left: `${region.x * 100}%`,
                  top: `${region.y * 100}%`,
                  width: `${region.width * 100}%`,
                  height: `${region.height * 100}%`,
                }}
              />
            )}
          </div>
        )}
      </div>

      <div className="rounded-xl border border-slate-700 bg-slate-900 p-4 space-y-3">
        <h4 className="text-lg font-semibold">Recorte visual</h4>

        <p className="text-sm text-slate-300">
          Ative a selecao e arraste sobre a regiao desejada.
        </p>

        <div className="flex flex-wrap gap-2">
          <DSButton
            type="button"
            className={buttonClass}
            disabled={loading || cropping || !image}
            onClick={() => {
              setSelecting(true);
              setRegion(null);
              setCropResult(null);
              setCropError('');
            }}
          >
            Selecionar regiao
          </DSButton>

          <DSButton
            type="button"
            className={buttonClass}
            disabled={!region || cropping ||
              region.width < 0.005 || region.height < 0.005}
            onClick={() => void generateCrop()}
          >
            {cropping ? 'Gerando...' : 'Gerar recorte'}
          </DSButton>

          <DSButton
            type="button"
            className={buttonClass}
            disabled={cropping}
            onClick={() => {
              startPoint.current = null;
              setSelecting(false);
              setRegion(null);
              setCropResult(null);
              setCropError('');
            }}
          >
            Limpar
          </DSButton>
        </div>

        {selecting && (
          <p className="text-sky-300">
            Modo de selecao ativo.
          </p>
        )}

        {cropError && (
          <p role="alert" className="text-red-300">
            {cropError}
          </p>
        )}

        {cropPreview && cropResult && (
          <div className="space-y-3 rounded-lg border border-slate-600 p-3">
            <h4 className="text-lg font-semibold">
              Previa do recorte
            </h4>

            <img
              src={cropPreview}
              alt="Recorte selecionado no PDF original"
              className="block max-w-full h-auto mx-auto rounded-md"
            />

            <p className="text-sm text-slate-400">
              Pagina {cropResult.pageNumber} |
              {' '}{cropResult.width} x {cropResult.height} px
            </p>

            {onCrop && (
              <DSButton
                type="button"
                className="ds-primary w-full"
                onClick={() => onCrop(cropResult)}
              >
                Utilizar este recorte
              </DSButton>
            )}
          </div>
        )}
      </div>
      <p className="text-sm text-slate-400">
        Visualizacao fiel ao documento, sem reconstruir imagens pela IA.
      </p>
    </section>
  );
}