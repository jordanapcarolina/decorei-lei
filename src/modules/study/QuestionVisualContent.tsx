import { Button as DSButton } from "../../components/ui/designSystem";
import { useEffect, useState } from 'react';
import { getQuestionAssetUrl } from '../../services/questionAssetsService';
import type { QuestionVisualAsset } from '../../types';

// VISUAL_RENDER_SAFETY_V1
export type VisualLoadStatus = 'loading' | 'ready' | 'error';

export function getVisualAssetKey(asset: QuestionVisualAsset): string {
  return JSON.stringify([asset.id, asset.storagePath ?? '', asset.placement, asset.optionIndex ?? null]);
}

type VisualStatusHandler = (
  key: string,
  status: VisualLoadStatus
) => void;

interface VisualImageProps {
  asset: QuestionVisualAsset;
  onStatusChange?: VisualStatusHandler;
}

function VisualImage({ asset, onStatusChange }: VisualImageProps) {
  const path = asset.storagePath ?? '';
  const assetKey = getVisualAssetKey(asset);

  const [url, setUrl] = useState('');
  const [loading, setLoading] = useState(true);
  const [imageReady, setImageReady] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let cancelled = false;

    setUrl('');
    setError('');
    setLoading(true);
    setImageReady(false);
    onStatusChange?.(assetKey, 'loading');

    async function load() {
      try {
        if (!path) {
          throw new Error('Imagem sem caminho de armazenamento.');
        }

        const signedUrl = await getQuestionAssetUrl(path);

        if (!signedUrl) {
          throw new Error('Imagem indisponivel.');
        }

        if (!cancelled) {
          setUrl(signedUrl);
        }
      } catch {
        if (!cancelled) {
          setError('Nao foi possivel carregar a imagem.');
          onStatusChange?.(assetKey, 'error');
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    }

    void load();

    return () => {
      cancelled = true;
    };
  }, [path, retry, assetKey, onStatusChange]);

  if (loading) {
    return (
      <div role="status" className="p-4 text-sm text-slate-400">
        Carregando imagem...
      </div>
    );
  }

  if (error || !url) {
    return (
      <div role="alert" className="rounded-lg border border-amber-500/30 p-3 text-sm text-amber-400">
        <p>{error || 'Imagem indisponivel.'}</p>
        <DSButton
          type="button"
          className="mt-2 underline"
          onClick={event => {
            event.stopPropagation();
            setImageReady(false);
            setLoading(true);
            onStatusChange?.(assetKey, 'loading');
            setRetry(value => value + 1);
          }}
        >
          Tentar novamente
        </DSButton>
      </div>
    );
  }

  return (
    <div className="space-y-2">
      {!imageReady && (
        <p role="status" className="text-sm text-slate-400">
          Aguardando exibicao da imagem...
        </p>
      )}

      <img
        key={`${assetKey}:${retry}`}
        src={url}
        alt={asset.altText || 'Imagem da questao'}
        className="block max-w-full h-auto object-contain rounded-md bg-white"
        decoding="async"
        onLoad={event => {
          if (event.currentTarget.naturalWidth > 0) {
            setImageReady(true);
            onStatusChange?.(assetKey, 'ready');
          } else {
            setError('Imagem invalida.');
            onStatusChange?.(assetKey, 'error');
          }
        }}
        onError={() => {
          setImageReady(false);
          setError('Falha ao exibir a imagem.');
          onStatusChange?.(assetKey, 'error');
        }}
      />
    </div>
  );
}

interface QuestionVisualContentProps {
  assets?: QuestionVisualAsset[];
  placement: QuestionVisualAsset['placement'];
  optionIndex?: number;
  onStatusChange?: VisualStatusHandler;
}

export function QuestionVisualContent({
  assets,
  placement,
  optionIndex,
  onStatusChange,
}: QuestionVisualContentProps) {
  const visible = (assets ?? [])
    .filter(asset =>
      asset.placement === placement &&
      (
        placement !== 'option' ||
        asset.optionIndex === optionIndex
      )
    )
    .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));

  if (!visible.length) return null;

  return (
    <div className="my-3 space-y-3">
      {visible.map(asset => (
        <VisualImage
          key={getVisualAssetKey(asset)}
          asset={asset}
          onStatusChange={onStatusChange}
        />
      ))}
    </div>
  );
}