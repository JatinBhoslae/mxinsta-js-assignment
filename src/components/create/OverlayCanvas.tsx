import React, { useState, useRef, useEffect } from 'react';
import { TextElement } from './TextOverlay';
import { StickerElement } from './StickerPicker';
import { X, Move } from 'lucide-react';
import { cn } from '@/lib/utils';

interface OverlayCanvasProps {
  textElements: TextElement[];
  stickerElements: StickerElement[];
  onUpdateText: (id: string, updates: Partial<TextElement>) => void;
  onUpdateSticker: (id: string, updates: Partial<StickerElement>) => void;
  onDeleteText: (id: string) => void;
  onDeleteSticker: (id: string) => void;
  onEditText: (element: TextElement) => void;
  containerRef: React.RefObject<HTMLDivElement>;
}

interface DragState {
  type: 'text' | 'sticker';
  id: string;
  startX: number;
  startY: number;
  elementX: number;
  elementY: number;
}

export const OverlayCanvas: React.FC<OverlayCanvasProps> = ({
  textElements,
  stickerElements,
  onUpdateText,
  onUpdateSticker,
  onDeleteText,
  onDeleteSticker,
  onEditText,
  containerRef,
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [dragState, setDragState] = useState<DragState | null>(null);

  const handleMouseDown = (
    e: React.MouseEvent | React.TouchEvent,
    type: 'text' | 'sticker',
    id: string,
    currentX: number,
    currentY: number
  ) => {
    e.stopPropagation();
    setSelectedId(id);
    
    const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
    const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
    
    setDragState({
      type,
      id,
      startX: clientX,
      startY: clientY,
      elementX: currentX,
      elementY: currentY,
    });
  };

  useEffect(() => {
    if (!dragState || !containerRef.current) return;

    const handleMove = (e: MouseEvent | TouchEvent) => {
      const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;
      const clientY = 'touches' in e ? e.touches[0].clientY : e.clientY;
      
      const container = containerRef.current;
      if (!container) return;
      
      const rect = container.getBoundingClientRect();
      const deltaX = ((clientX - dragState.startX) / rect.width) * 100;
      const deltaY = ((clientY - dragState.startY) / rect.height) * 100;
      
      const newX = Math.max(0, Math.min(100, dragState.elementX + deltaX));
      const newY = Math.max(0, Math.min(100, dragState.elementY + deltaY));
      
      if (dragState.type === 'text') {
        onUpdateText(dragState.id, { x: newX, y: newY });
      } else {
        onUpdateSticker(dragState.id, { x: newX, y: newY });
      }
    };

    const handleEnd = () => {
      setDragState(null);
    };

    window.addEventListener('mousemove', handleMove);
    window.addEventListener('mouseup', handleEnd);
    window.addEventListener('touchmove', handleMove);
    window.addEventListener('touchend', handleEnd);

    return () => {
      window.removeEventListener('mousemove', handleMove);
      window.removeEventListener('mouseup', handleEnd);
      window.removeEventListener('touchmove', handleMove);
      window.removeEventListener('touchend', handleEnd);
    };
  }, [dragState, containerRef, onUpdateText, onUpdateSticker]);

  // Deselect when clicking outside
  useEffect(() => {
    const handleClickOutside = () => setSelectedId(null);
    window.addEventListener('click', handleClickOutside);
    return () => window.removeEventListener('click', handleClickOutside);
  }, []);

  return (
    <div className="absolute inset-0 pointer-events-none">
      {/* Text Elements */}
      {textElements.map((element) => (
        <div
          key={element.id}
          className={cn(
            "absolute pointer-events-auto cursor-move select-none",
            selectedId === element.id && "ring-2 ring-primary ring-offset-2"
          )}
          style={{
            left: `${element.x}%`,
            top: `${element.y}%`,
            transform: 'translate(-50%, -50%)',
          }}
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => handleMouseDown(e, 'text', element.id, element.x, element.y)}
          onTouchStart={(e) => handleMouseDown(e, 'text', element.id, element.x, element.y)}
          onDoubleClick={() => onEditText(element)}
        >
          <div
            style={{
              fontFamily: element.fontFamily,
              fontSize: `${element.fontSize}px`,
              color: element.color,
              backgroundColor: element.backgroundColor !== 'transparent' ? element.backgroundColor : undefined,
              fontWeight: element.isBold ? 'bold' : 'normal',
              fontStyle: element.isItalic ? 'italic' : 'normal',
              textAlign: element.textAlign,
              padding: element.backgroundColor !== 'transparent' ? '4px 12px' : '4px',
              borderRadius: '4px',
              whiteSpace: 'nowrap',
            }}
          >
            {element.text}
          </div>
          
          {selectedId === element.id && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onDeleteText(element.id);
                setSelectedId(null);
              }}
              className="absolute -top-3 -right-3 w-6 h-6 bg-destructive text-destructive-foreground rounded-full flex items-center justify-center shadow-md"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      ))}

      {/* Sticker Elements */}
      {stickerElements.map((element) => (
        <div
          key={element.id}
          className={cn(
            "absolute pointer-events-auto cursor-move select-none",
            selectedId === element.id && "ring-2 ring-primary ring-offset-2 rounded-lg"
          )}
          style={{
            left: `${element.x}%`,
            top: `${element.y}%`,
            transform: `translate(-50%, -50%) rotate(${element.rotation}deg)`,
            fontSize: `${element.size}px`,
          }}
          onClick={(e) => e.stopPropagation()}
          onMouseDown={(e) => handleMouseDown(e, 'sticker', element.id, element.x, element.y)}
          onTouchStart={(e) => handleMouseDown(e, 'sticker', element.id, element.x, element.y)}
        >
          {element.emoji}
          
          {selectedId === element.id && (
            <button
              onClick={(e) => {
                e.stopPropagation();
                onDeleteSticker(element.id);
                setSelectedId(null);
              }}
              className="absolute -top-2 -right-2 w-5 h-5 bg-destructive text-destructive-foreground rounded-full flex items-center justify-center shadow-md"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>
      ))}
    </div>
  );
};
