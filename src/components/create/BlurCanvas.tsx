import React, { useRef, useState, useEffect, useCallback } from 'react';
import { Button } from '@/components/ui/button';
import { Undo2, Trash2, Focus, CircleDot } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface BlurRegion {
  id: string;
  points: { x: number; y: number }[];
  size: number;
  intensity: number;
}

interface BlurCanvasProps {
  imageUrl: string;
  regions: BlurRegion[];
  onRegionsChange: (regions: BlurRegion[]) => void;
  containerRef: React.RefObject<HTMLDivElement>;
  isActive: boolean;
}

const BLUR_SIZES = [20, 40, 60, 80, 100];
const BLUR_INTENSITIES = [
  { label: 'Light', value: 8 },
  { label: 'Medium', value: 16 },
  { label: 'Heavy', value: 24 },
];

export const BlurCanvas: React.FC<BlurCanvasProps> = ({
  imageUrl,
  regions,
  onRegionsChange,
  containerRef,
  isActive,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const blurCanvasRef = useRef<HTMLCanvasElement>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [currentRegion, setCurrentRegion] = useState<{ x: number; y: number }[]>([]);
  const [brushSize, setBrushSize] = useState(40);
  const [blurIntensity, setBlurIntensity] = useState(16);
  const [mode, setMode] = useState<'blur' | 'focus'>('blur');

  // Load and store image
  useEffect(() => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      imageRef.current = img;
      redrawCanvas();
    };
    img.src = imageUrl;
  }, [imageUrl]);

  // Redraw blur overlay
  const redrawCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    const blurCanvas = blurCanvasRef.current;
    const ctx = canvas?.getContext('2d');
    const blurCtx = blurCanvas?.getContext('2d');
    const img = imageRef.current;
    
    if (!canvas || !blurCanvas || !ctx || !blurCtx || !img) return;

    // Clear both canvases
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    blurCtx.clearRect(0, 0, blurCanvas.width, blurCanvas.height);

    if (regions.length === 0 && currentRegion.length === 0) return;

    // Draw blurred image on blur canvas
    blurCtx.filter = `blur(${blurIntensity}px)`;
    blurCtx.drawImage(img, 0, 0, blurCanvas.width, blurCanvas.height);
    blurCtx.filter = 'none';

    // Create mask for blur regions
    ctx.save();
    ctx.globalCompositeOperation = 'source-over';

    // Draw all saved regions
    regions.forEach((region) => {
      if (region.points.length < 2) return;
      
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = region.size;
      ctx.strokeStyle = 'white';

      ctx.beginPath();
      ctx.moveTo(
        region.points[0].x * canvas.width,
        region.points[0].y * canvas.height
      );

      for (let i = 1; i < region.points.length; i++) {
        ctx.lineTo(
          region.points[i].x * canvas.width,
          region.points[i].y * canvas.height
        );
      }
      ctx.stroke();
    });

    // Draw current region being painted
    if (currentRegion.length >= 2) {
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.lineWidth = brushSize;
      ctx.strokeStyle = 'white';

      ctx.beginPath();
      ctx.moveTo(
        currentRegion[0].x * canvas.width,
        currentRegion[0].y * canvas.height
      );

      for (let i = 1; i < currentRegion.length; i++) {
        ctx.lineTo(
          currentRegion[i].x * canvas.width,
          currentRegion[i].y * canvas.height
        );
      }
      ctx.stroke();
    }

    ctx.restore();

    // Apply blur from blurCanvas using the mask
    ctx.globalCompositeOperation = 'source-in';
    ctx.drawImage(blurCanvas, 0, 0);
  }, [regions, currentRegion, brushSize, blurIntensity]);

  // Resize canvas to match container
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    const blurCanvas = blurCanvasRef.current;
    if (!container || !canvas || !blurCanvas) return;

    const resizeObserver = new ResizeObserver(() => {
      canvas.width = container.offsetWidth;
      canvas.height = container.offsetHeight;
      blurCanvas.width = container.offsetWidth;
      blurCanvas.height = container.offsetHeight;
      redrawCanvas();
    });

    resizeObserver.observe(container);
    return () => resizeObserver.disconnect();
  }, [containerRef, redrawCanvas]);

  useEffect(() => {
    redrawCanvas();
  }, [redrawCanvas]);

  const getRelativePosition = (e: React.MouseEvent | React.TouchEvent) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };

    const rect = canvas.getBoundingClientRect();
    const clientX = 'touches' in e ? e.touches[0]?.clientX ?? e.changedTouches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0]?.clientY ?? e.changedTouches[0].clientY : e.clientY;

    return {
      x: (clientX - rect.left) / rect.width,
      y: (clientY - rect.top) / rect.height,
    };
  };

  const handleStart = (e: React.MouseEvent | React.TouchEvent) => {
    if (!isActive) return;
    e.preventDefault();
    const pos = getRelativePosition(e);
    setIsDrawing(true);
    setCurrentRegion([pos]);
  };

  const handleMove = (e: React.MouseEvent | React.TouchEvent) => {
    if (!isDrawing || !isActive) return;
    e.preventDefault();
    const pos = getRelativePosition(e);
    setCurrentRegion((prev) => [...prev, pos]);
  };

  const handleEnd = () => {
    if (!isDrawing) return;
    setIsDrawing(false);

    if (currentRegion.length >= 2) {
      const newRegion: BlurRegion = {
        id: `blur-${Date.now()}`,
        points: currentRegion,
        size: brushSize,
        intensity: blurIntensity,
      };
      onRegionsChange([...regions, newRegion]);
    }
    setCurrentRegion([]);
  };

  const handleUndo = () => {
    if (regions.length > 0) {
      onRegionsChange(regions.slice(0, -1));
    }
  };

  const handleClear = () => {
    onRegionsChange([]);
  };

  if (!isActive) {
    // Just render the blur effect without interaction
    return (
      <>
        <canvas ref={blurCanvasRef} className="hidden" />
        <canvas ref={canvasRef} className="absolute inset-0 pointer-events-none" />
      </>
    );
  }

  return (
    <>
      {/* Hidden blur source canvas */}
      <canvas ref={blurCanvasRef} className="hidden" />
      
      {/* Visible blur mask canvas */}
      <canvas
        ref={canvasRef}
        className="absolute inset-0 cursor-crosshair touch-none"
        onMouseDown={handleStart}
        onMouseMove={handleMove}
        onMouseUp={handleEnd}
        onMouseLeave={handleEnd}
        onTouchStart={handleStart}
        onTouchMove={handleMove}
        onTouchEnd={handleEnd}
      />

      {/* Blur Tools Panel */}
      <div className="absolute bottom-0 left-0 right-0 bg-background/95 backdrop-blur-sm border-t border-border p-3 space-y-3">
        {/* Mode Toggle */}
        <div className="flex items-center justify-center gap-2">
          <Button
            variant={mode === 'blur' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setMode('blur')}
            className="flex items-center gap-1.5"
          >
            <CircleDot className="w-4 h-4" />
            Blur
          </Button>
          <Button
            variant={mode === 'focus' ? 'default' : 'outline'}
            size="sm"
            onClick={() => setMode('focus')}
            className="flex items-center gap-1.5"
          >
            <Focus className="w-4 h-4" />
            Focus
          </Button>
        </div>

        {/* Brush Size */}
        <div className="flex items-center gap-3 px-4">
          <span className="text-xs text-muted-foreground w-12">Size</span>
          <div className="flex-1 flex items-center gap-2 justify-center">
            {BLUR_SIZES.map((size) => (
              <button
                key={size}
                onClick={() => setBrushSize(size)}
                className={cn(
                  "flex items-center justify-center w-8 h-8 rounded-full transition-all",
                  brushSize === size ? "bg-accent" : "hover:bg-muted"
                )}
              >
                <div
                  className="rounded-full bg-foreground/50"
                  style={{
                    width: `${Math.max(8, size / 5)}px`,
                    height: `${Math.max(8, size / 5)}px`,
                  }}
                />
              </button>
            ))}
          </div>
        </div>

        {/* Blur Intensity */}
        <div className="flex items-center gap-3 px-4">
          <span className="text-xs text-muted-foreground w-12">Blur</span>
          <div className="flex-1 flex items-center gap-2 justify-center">
            {BLUR_INTENSITIES.map((intensity) => (
              <Button
                key={intensity.value}
                variant={blurIntensity === intensity.value ? 'default' : 'outline'}
                size="sm"
                onClick={() => setBlurIntensity(intensity.value)}
              >
                {intensity.label}
              </Button>
            ))}
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center justify-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleUndo}
            disabled={regions.length === 0}
          >
            <Undo2 className="w-4 h-4 mr-1" />
            Undo
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleClear}
            disabled={regions.length === 0}
          >
            <Trash2 className="w-4 h-4 mr-1" />
            Clear
          </Button>
        </div>
      </div>
    </>
  );
};

export default BlurCanvas;
