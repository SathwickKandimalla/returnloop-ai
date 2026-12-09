import { useEffect, useState } from 'react';
import { Package } from 'lucide-react';
import { useAppMode } from '../context/AppModeContext';
import { apiClient } from '../services/apiClient';
import type { ItemRecord } from '../types/api';

export function ItemImage({
  item,
  className = 'h-44 w-full object-cover rounded-xl'
}: {
  item: ItemRecord;
  className?: string;
}) {
  const { mode, getAuthToken } = useAppMode();
  const [blobUrl, setBlobUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;

    async function load() {
      if (item.demoThumbnailSvg || !item.imagePath) return;
      try {
        const token = mode === 'workspace' ? await getAuthToken() : null;
        if (mode === 'workspace' && !token) return;
        const url = await apiClient.fetchProtectedImageUrl(mode, item.id, token);
        if (active && url) {
          createdUrl = url;
          setBlobUrl(url);
        }
      } catch {
        // ignore missing photo
      }
    }
    load();

    return () => {
      active = false;
      if (createdUrl) URL.revokeObjectURL(createdUrl);
    };
  }, [item.id, item.imagePath, item.demoThumbnailSvg, mode, getAuthToken]);

  if (item.demoThumbnailSvg) {
    return (
      <img
        src={item.demoThumbnailSvg}
        alt={`${item.title} preview`}
        className={className}
      />
    );
  }

  if (blobUrl) {
    return <img src={blobUrl} alt={`${item.title} uploaded photo`} className={className} />;
  }

  return (
    <div
      className={`${className} bg-slate-100 border border-slate-200 flex flex-col items-center justify-center text-slate-400 gap-1.5`}
      aria-label="No photo attached"
    >
      <Package className="h-7 w-7" aria-hidden="true" />
      <span className="text-xs font-medium">No photo attached</span>
    </div>
  );
}

