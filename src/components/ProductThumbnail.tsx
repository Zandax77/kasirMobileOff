import React, { useState } from 'react';
import { Barcode, Package, UtensilsCrossed } from 'lucide-react';

interface ProductThumbnailProps {
  src: string;
  alt: string;
  hasBarcode?: boolean;
  className?: string;
}

export const ProductThumbnail: React.FC<ProductThumbnailProps> = ({
  src,
  alt,
  hasBarcode = false,
  className = '',
}) => {
  const [failed, setFailed] = useState(false);

  if (src && !failed) {
    return (
      <img
        src={src}
        alt={alt}
        referrerPolicy="no-referrer"
        onError={() => setFailed(true)}
        className={`h-full w-full object-cover ${className}`}
      />
    );
  }

  return (
    <div
      className={`flex h-full w-full flex-col items-center justify-center bg-gradient-to-br from-slate-100 to-slate-200/80 p-3 text-center text-slate-500 ${className}`}
    >
      {hasBarcode ? (
        <Barcode className="h-7 w-7 text-slate-500" />
      ) : (
        <UtensilsCrossed className="h-7 w-7 text-slate-400" />
      )}
      <span className="mt-1.5 line-clamp-2 text-[11px] font-medium leading-tight text-slate-600">
        {alt}
      </span>
      {!hasBarcode && <Package className="sr-only" />}
    </div>
  );
};
