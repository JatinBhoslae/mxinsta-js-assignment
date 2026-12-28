import React from 'react';
import { Slider } from '@/components/ui/slider';
import { cn } from '@/lib/utils';
import { 
  Sun, 
  Contrast, 
  Droplets, 
  Thermometer, 
  CircleDot,
  Sparkles,
  Focus,
  RotateCw
} from 'lucide-react';

export interface AdjustmentValues {
  brightness: number;
  contrast: number;
  saturation: number;
  temperature: number;
  fade: number;
  vignette: number;
  sharpen: number;
  grain: number;
}

export const DEFAULT_ADJUSTMENTS: AdjustmentValues = {
  brightness: 0,
  contrast: 0,
  saturation: 0,
  temperature: 0,
  fade: 0,
  vignette: 0,
  sharpen: 0,
  grain: 0,
};

interface AdjustmentConfig {
  id: keyof AdjustmentValues;
  name: string;
  icon: React.ElementType;
  min: number;
  max: number;
  step: number;
}

const ADJUSTMENTS: AdjustmentConfig[] = [
  { id: 'brightness', name: 'Brightness', icon: Sun, min: -100, max: 100, step: 1 },
  { id: 'contrast', name: 'Contrast', icon: Contrast, min: -100, max: 100, step: 1 },
  { id: 'saturation', name: 'Saturation', icon: Droplets, min: -100, max: 100, step: 1 },
  { id: 'temperature', name: 'Warmth', icon: Thermometer, min: -100, max: 100, step: 1 },
  { id: 'fade', name: 'Fade', icon: Sparkles, min: 0, max: 100, step: 1 },
  { id: 'vignette', name: 'Vignette', icon: CircleDot, min: 0, max: 100, step: 1 },
  { id: 'sharpen', name: 'Sharpen', icon: Focus, min: 0, max: 100, step: 1 },
  { id: 'grain', name: 'Grain', icon: RotateCw, min: 0, max: 100, step: 1 },
];

interface PhotoAdjustmentsProps {
  values: AdjustmentValues;
  onChange: (values: AdjustmentValues) => void;
}

export const PhotoAdjustments: React.FC<PhotoAdjustmentsProps> = ({
  values,
  onChange,
}) => {
  const handleChange = (id: keyof AdjustmentValues, value: number) => {
    onChange({ ...values, [id]: value });
  };

  const handleReset = (id: keyof AdjustmentValues) => {
    onChange({ ...values, [id]: DEFAULT_ADJUSTMENTS[id] });
  };

  return (
    <div className="space-y-4 px-4 py-3 max-h-[300px] overflow-y-auto">
      {ADJUSTMENTS.map(({ id, name, icon: Icon, min, max, step }) => {
        const value = values[id];
        const isModified = value !== DEFAULT_ADJUSTMENTS[id];
        
        return (
          <div key={id} className="space-y-2">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Icon className="w-4 h-4 text-muted-foreground" />
                <span className="text-sm font-medium">{name}</span>
              </div>
              <div className="flex items-center gap-2">
                <span className={cn(
                  "text-xs tabular-nums w-8 text-right",
                  isModified ? "text-foreground" : "text-muted-foreground"
                )}>
                  {value > 0 ? `+${value}` : value}
                </span>
                {isModified && (
                  <button
                    onClick={() => handleReset(id)}
                    className="text-xs text-primary hover:underline"
                  >
                    Reset
                  </button>
                )}
              </div>
            </div>
            <Slider
              value={[value]}
              onValueChange={([v]) => handleChange(id, v)}
              min={min}
              max={max}
              step={step}
              className="w-full"
            />
          </div>
        );
      })}
    </div>
  );
};

export const getAdjustmentStyle = (values: AdjustmentValues): React.CSSProperties => {
  const filters: string[] = [];
  
  // Brightness: 0 = 100%, -100 = 0%, +100 = 200%
  if (values.brightness !== 0) {
    filters.push(`brightness(${1 + values.brightness / 100})`);
  }
  
  // Contrast: 0 = 100%, -100 = 0%, +100 = 200%
  if (values.contrast !== 0) {
    filters.push(`contrast(${1 + values.contrast / 100})`);
  }
  
  // Saturation: 0 = 100%, -100 = 0%, +100 = 200%
  if (values.saturation !== 0) {
    filters.push(`saturate(${1 + values.saturation / 100})`);
  }
  
  // Temperature (warmth) using sepia + hue-rotate
  if (values.temperature !== 0) {
    if (values.temperature > 0) {
      filters.push(`sepia(${values.temperature / 200})`);
    } else {
      filters.push(`hue-rotate(${values.temperature / 5}deg)`);
    }
  }
  
  // Fade effect - reduce contrast and add slight brightness
  if (values.fade > 0) {
    filters.push(`contrast(${1 - values.fade / 200})`);
    filters.push(`brightness(${1 + values.fade / 400})`);
  }
  
  return {
    filter: filters.length > 0 ? filters.join(' ') : undefined,
  };
};
