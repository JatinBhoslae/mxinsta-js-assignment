import React, { useRef, useState, useEffect, useCallback } from 'react';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { Eraser, Undo2, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface DrawingPath {
  id: string;
  points: { x: number; y: number }[];
  color: string;
  size: number;
}

interface DrawingCanvasProps {
  paths: DrawingPath[];
  onPathsChange: (paths: DrawingPath[]) => void;
  containerRef: React.RefObject<HTMLDivElement>;
  isActive: boolean;
}

const BRUSH_COLORS = [
  '#FFFFFF', '#000000', '#FF3B30', '#FF9500', '#FFCC00',
  '#34C759', '#007AFF', '#5856D6', '#AF52DE', '#FF2D55',
];

const BRUSH_SIZES = [2, 4, 8, 12, 20];

export const DrawingCanvas: React.FC<DrawingCanvasProps> = ({
  paths,
  onPathsChange,
  containerRef,
  isActive,
}) => {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [isDrawing, setIsDrawing] = useState(false);
  const [currentPath, setCurrentPath] = useState<{ x: number; y: number }[]>([]);
  const [brushColor, setBrushColor] = useState('#FF3B30');
  const [brushSize, setBrushSize] = useState(4);
  const [isEraser, setIsEraser] = useState(false);

  // Redraw all paths when they change
  const redrawCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;

    ctx.clearRect(0, 0, canvas.width, canvas.height);

    paths.forEach((path) => {
      if (path.points.length < 2) return;

      ctx.beginPath();
      ctx.strokeStyle = path.color;
      ctx.lineWidth = path.size;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      ctx.moveTo(
        path.points[0].x * canvas.width,
        path.points[0].y * canvas.height
      );

      for (let i = 1; i < path.points.length; i++) {
        ctx.lineTo(
          path.points[i].x * canvas.width,
          path.points[i].y * canvas.height
        );
      }

      ctx.stroke();
    });

    // Draw current path
    if (currentPath.length >= 2) {
      ctx.beginPath();
      ctx.strokeStyle = isEraser ? '#FFFFFF' : brushColor;
      ctx.lineWidth = brushSize;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';

      ctx.moveTo(
        currentPath[0].x * canvas.width,
        currentPath[0].y * canvas.height
      );

      for (let i = 1; i < currentPath.length; i++) {
        ctx.lineTo(
          currentPath[i].x * canvas.width,
          currentPath[i].y * canvas.height
        );
      }

      ctx.stroke();
    }
  }, [paths, currentPath, brushColor, brushSize, isEraser]);

  // Resize canvas to match container
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const resizeObserver = new ResizeObserver(() => {
      canvas.width = container.offsetWidth;
      canvas.height = container.offsetHeight;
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
    setCurrentPath([pos]);
  };

  const handleMove = (e: React.MouseEvent | React.TouchEvent) => {
    if (!isDrawing || !isActive) return;
    e.preventDefault();
    const pos = getRelativePosition(e);
    setCurrentPath((prev) => [...prev, pos]);
  };

  const handleEnd = () => {
    if (!isDrawing) return;
    setIsDrawing(false);

    if (currentPath.length >= 2) {
      const newPath: DrawingPath = {
        id: `path-${Date.now()}`,
        points: currentPath,
        color: isEraser ? '#FFFFFF' : brushColor,
        size: brushSize,
      };
      onPathsChange([...paths, newPath]);
    }
    setCurrentPath([]);
  };

  const handleUndo = () => {
    if (paths.length > 0) {
      onPathsChange(paths.slice(0, -1));
    }
  };

  const handleClear = () => {
    onPathsChange([]);
  };

  if (!isActive) {
    // Just render the paths without interaction
    return (
      <canvas
        ref={canvasRef}
        className="absolute inset-0 pointer-events-none"
      />
    );
  }

  return (
    <>
      {/* Drawing Canvas */}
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

      {/* Drawing Tools Panel */}
      <div className="absolute bottom-0 left-0 right-0 bg-background/95 backdrop-blur-sm border-t border-border p-3 space-y-3">
        {/* Color Picker */}
        <div className="flex items-center gap-2 justify-center">
          {BRUSH_COLORS.map((color) => (
            <button
              key={color}
              onClick={() => {
                setBrushColor(color);
                setIsEraser(false);
              }}
              className={cn(
                "w-7 h-7 rounded-full border-2 transition-transform",
                brushColor === color && !isEraser ? "scale-110 border-foreground" : "border-border"
              )}
              style={{ backgroundColor: color }}
            />
          ))}
          <button
            onClick={() => setIsEraser(!isEraser)}
            className={cn(
              "w-7 h-7 rounded-full flex items-center justify-center border-2 transition-transform",
              isEraser ? "scale-110 border-foreground bg-accent" : "border-border bg-muted"
            )}
          >
            <Eraser className="w-4 h-4" />
          </button>
        </div>

        {/* Brush Size */}
        <div className="flex items-center gap-3 px-4">
          <span className="text-xs text-muted-foreground w-12">Size</span>
          <div className="flex-1 flex items-center gap-2">
            {BRUSH_SIZES.map((size) => (
              <button
                key={size}
                onClick={() => setBrushSize(size)}
                className={cn(
                  "flex items-center justify-center w-8 h-8 rounded-full transition-all",
                  brushSize === size ? "bg-accent" : "hover:bg-muted"
                )}
              >
                <div
                  className="rounded-full"
                  style={{
                    width: `${Math.max(4, size)}px`,
                    height: `${Math.max(4, size)}px`,
                    backgroundColor: isEraser ? 'currentColor' : brushColor,
                  }}
                />
              </button>
            ))}
          </div>
        </div>

        {/* Actions */}
        <div className="flex items-center justify-center gap-2">
          <Button
            variant="outline"
            size="sm"
            onClick={handleUndo}
            disabled={paths.length === 0}
          >
            <Undo2 className="w-4 h-4 mr-1" />
            Undo
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleClear}
            disabled={paths.length === 0}
          >
            <Trash2 className="w-4 h-4 mr-1" />
            Clear
          </Button>
        </div>
      </div>
    </>
  );
};

export default DrawingCanvas;
