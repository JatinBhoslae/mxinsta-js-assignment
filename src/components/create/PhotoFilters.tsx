import React from 'react';
import { cn } from '@/lib/utils';

export interface FilterConfig {
  id: string;
  name: string;
  style: React.CSSProperties;
  className?: string;
}

export const FILTERS: FilterConfig[] = [
  { id: 'normal', name: 'Normal', style: {} },
  { id: 'clarendon', name: 'Clarendon', style: { filter: 'contrast(1.2) saturate(1.35)' } },
  { id: 'gingham', name: 'Gingham', style: { filter: 'brightness(1.05) hue-rotate(-10deg)' } },
  { id: 'moon', name: 'Moon', style: { filter: 'grayscale(1) contrast(1.1) brightness(1.1)' } },
  { id: 'lark', name: 'Lark', style: { filter: 'contrast(0.9) brightness(1.1) saturate(1.1)' } },
  { id: 'reyes', name: 'Reyes', style: { filter: 'sepia(0.22) brightness(1.1) contrast(0.85) saturate(0.75)' } },
  { id: 'juno', name: 'Juno', style: { filter: 'contrast(1.1) brightness(1.05) saturate(1.4)' } },
  { id: 'slumber', name: 'Slumber', style: { filter: 'saturate(0.66) brightness(1.05) sepia(0.1)' } },
  { id: 'crema', name: 'Crema', style: { filter: 'sepia(0.3) contrast(0.9) brightness(1.05)' } },
  { id: 'ludwig', name: 'Ludwig', style: { filter: 'brightness(1.05) saturate(1.05) contrast(1.05)' } },
  { id: 'aden', name: 'Aden', style: { filter: 'hue-rotate(-20deg) contrast(0.9) saturate(0.85) brightness(1.2)' } },
  { id: 'perpetua', name: 'Perpetua', style: { filter: 'brightness(1.05) saturate(1.1)' } },
  { id: 'amaro', name: 'Amaro', style: { filter: 'brightness(1.1) contrast(0.9) saturate(1.5)' } },
  { id: 'mayfair', name: 'Mayfair', style: { filter: 'contrast(1.1) saturate(1.1) brightness(1.15)' } },
  { id: 'rise', name: 'Rise', style: { filter: 'brightness(1.05) sepia(0.08) saturate(0.9)' } },
  { id: 'hudson', name: 'Hudson', style: { filter: 'brightness(1.2) contrast(0.9) saturate(1.1)' } },
  { id: 'valencia', name: 'Valencia', style: { filter: 'sepia(0.08) contrast(1.08) brightness(1.08)' } },
  { id: 'xpro2', name: 'X-Pro II', style: { filter: 'sepia(0.3) contrast(1.3) saturate(1.5)' } },
  { id: 'sierra', name: 'Sierra', style: { filter: 'contrast(0.8) saturate(1.2) brightness(1.1)' } },
  { id: 'willow', name: 'Willow', style: { filter: 'grayscale(0.5) contrast(0.95) brightness(0.9)' } },
  { id: 'lofi', name: 'Lo-Fi', style: { filter: 'saturate(1.1) contrast(1.5)' } },
  { id: 'inkwell', name: 'Inkwell', style: { filter: 'sepia(0.3) contrast(1.1) brightness(1.1) grayscale(1)' } },
  { id: 'hefe', name: 'Hefe', style: { filter: 'contrast(1.2) saturate(1.4) brightness(0.95)' } },
  { id: 'nashville', name: 'Nashville', style: { filter: 'sepia(0.2) contrast(1.2) brightness(1.05) saturate(1.2)' } },
];

interface PhotoFiltersProps {
  imageUrl: string;
  selectedFilter: string;
  onSelectFilter: (filterId: string) => void;
}

export const PhotoFilters: React.FC<PhotoFiltersProps> = ({
  imageUrl,
  selectedFilter,
  onSelectFilter,
}) => {
  return (
    <div className="flex gap-3 overflow-x-auto py-3 px-4 scrollbar-hide">
      {FILTERS.map((filter) => (
        <button
          key={filter.id}
          onClick={() => onSelectFilter(filter.id)}
          className={cn(
            "flex-shrink-0 flex flex-col items-center gap-1.5 transition-opacity",
            selectedFilter === filter.id ? "opacity-100" : "opacity-60 hover:opacity-80"
          )}
        >
          <div
            className={cn(
              "w-20 h-20 rounded-lg overflow-hidden border-2 transition-colors",
              selectedFilter === filter.id ? "border-primary" : "border-transparent"
            )}
          >
            <img
              src={imageUrl}
              alt={filter.name}
              className="w-full h-full object-cover"
              style={filter.style}
            />
          </div>
          <span className={cn(
            "text-xs font-medium transition-colors",
            selectedFilter === filter.id ? "text-foreground" : "text-muted-foreground"
          )}>
            {filter.name}
          </span>
        </button>
      ))}
    </div>
  );
};

export const getFilterStyle = (filterId: string): React.CSSProperties => {
  const filter = FILTERS.find(f => f.id === filterId);
  return filter?.style || {};
};
