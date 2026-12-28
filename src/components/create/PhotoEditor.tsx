import React, { useState, useRef } from 'react';
import { cn } from '@/lib/utils';
import { PhotoFilters, getFilterStyle, FILTERS } from './PhotoFilters';
import { PhotoAdjustments, AdjustmentValues, DEFAULT_ADJUSTMENTS, getAdjustmentStyle } from './PhotoAdjustments';
import { ImageCropper } from './ImageCropper';
import { TextOverlayEditor, TextElement } from './TextOverlay';
import { StickerPicker, StickerElement } from './StickerPicker';
import { OverlayCanvas } from './OverlayCanvas';
import { DrawingCanvas, DrawingPath } from './DrawingCanvas';
import { BlurCanvas, BlurRegion } from './BlurCanvas';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Wand2, SlidersHorizontal, RotateCcw, FlipHorizontal, FlipVertical, Crop, Type, Smile, Pencil, Focus } from 'lucide-react';
import { Button } from '@/components/ui/button';

export interface ImageEditState {
  filter: string;
  adjustments: AdjustmentValues;
  rotation: number;
  flipH: boolean;
  flipV: boolean;
  textElements: TextElement[];
  stickerElements: StickerElement[];
  drawingPaths: DrawingPath[];
  blurRegions: BlurRegion[];
}

export const DEFAULT_EDIT_STATE: ImageEditState = {
  filter: 'normal',
  adjustments: DEFAULT_ADJUSTMENTS,
  rotation: 0,
  flipH: false,
  flipV: false,
  textElements: [],
  stickerElements: [],
  drawingPaths: [],
  blurRegions: [],
};

interface PhotoEditorProps {
  imageUrl: string;
  editState: ImageEditState;
  onEditStateChange: (state: ImageEditState) => void;
  onImageCropped?: (croppedUrl: string) => void;
}

export const PhotoEditor: React.FC<PhotoEditorProps> = ({
  imageUrl,
  editState,
  onEditStateChange,
  onImageCropped,
}) => {
  const [activeTab, setActiveTab] = useState<'filter' | 'edit'>('filter');
  const [isCropping, setIsCropping] = useState(false);
  const [isAddingText, setIsAddingText] = useState(false);
  const [isPickingSticker, setIsPickingSticker] = useState(false);
  const [isDrawing, setIsDrawing] = useState(false);
  const [isBlurring, setIsBlurring] = useState(false);
  const [editingTextElement, setEditingTextElement] = useState<TextElement | null>(null);
  const imageContainerRef = useRef<HTMLDivElement>(null);

  const getCombinedStyle = (): React.CSSProperties => {
    const filterStyle = getFilterStyle(editState.filter);
    const adjustmentStyle = getAdjustmentStyle(editState.adjustments);
    
    const transforms: string[] = [];
    if (editState.rotation !== 0) {
      transforms.push(`rotate(${editState.rotation}deg)`);
    }
    if (editState.flipH) {
      transforms.push('scaleX(-1)');
    }
    if (editState.flipV) {
      transforms.push('scaleY(-1)');
    }

    // Combine filters
    const combinedFilter = [filterStyle.filter, adjustmentStyle.filter]
      .filter(Boolean)
      .join(' ');

    return {
      filter: combinedFilter || undefined,
      transform: transforms.length > 0 ? transforms.join(' ') : undefined,
    };
  };

  const handleFilterChange = (filterId: string) => {
    onEditStateChange({ ...editState, filter: filterId });
  };

  const handleAdjustmentsChange = (adjustments: AdjustmentValues) => {
    onEditStateChange({ ...editState, adjustments });
  };

  const handleRotate = () => {
    onEditStateChange({ 
      ...editState, 
      rotation: (editState.rotation + 90) % 360 
    });
  };

  const handleFlipH = () => {
    onEditStateChange({ ...editState, flipH: !editState.flipH });
  };

  const handleFlipV = () => {
    onEditStateChange({ ...editState, flipV: !editState.flipV });
  };

  const handleReset = () => {
    onEditStateChange(DEFAULT_EDIT_STATE);
  };

  const handleCropComplete = (croppedUrl: string) => {
    onImageCropped?.(croppedUrl);
    setIsCropping(false);
  };

  const hasChanges = 
    editState.filter !== 'normal' ||
    editState.rotation !== 0 ||
    editState.flipH ||
    editState.flipV ||
    editState.textElements.length > 0 ||
    editState.stickerElements.length > 0 ||
    editState.drawingPaths.length > 0 ||
    editState.blurRegions.length > 0 ||
    Object.keys(editState.adjustments).some(
      key => editState.adjustments[key as keyof AdjustmentValues] !== DEFAULT_ADJUSTMENTS[key as keyof AdjustmentValues]
    );

  // Drawing handlers
  const handleDrawingPathsChange = (paths: DrawingPath[]) => {
    onEditStateChange({ ...editState, drawingPaths: paths });
  };

  // Blur handlers
  const handleBlurRegionsChange = (regions: BlurRegion[]) => {
    onEditStateChange({ ...editState, blurRegions: regions });
  };

  // Text overlay handlers
  const handleAddText = (textElement: TextElement) => {
    if (editingTextElement) {
      // Update existing text
      const updatedTexts = editState.textElements.map(t => 
        t.id === textElement.id ? textElement : t
      );
      onEditStateChange({ ...editState, textElements: updatedTexts });
    } else {
      // Add new text
      onEditStateChange({ 
        ...editState, 
        textElements: [...editState.textElements, textElement] 
      });
    }
    setIsAddingText(false);
    setEditingTextElement(null);
  };

  const handleUpdateText = (id: string, updates: Partial<TextElement>) => {
    const updatedTexts = editState.textElements.map(t => 
      t.id === id ? { ...t, ...updates } : t
    );
    onEditStateChange({ ...editState, textElements: updatedTexts });
  };

  const handleDeleteText = (id: string) => {
    onEditStateChange({ 
      ...editState, 
      textElements: editState.textElements.filter(t => t.id !== id) 
    });
  };

  const handleEditText = (element: TextElement) => {
    setEditingTextElement(element);
    setIsAddingText(true);
  };

  // Sticker handlers
  const handleAddSticker = (sticker: StickerElement) => {
    onEditStateChange({ 
      ...editState, 
      stickerElements: [...editState.stickerElements, sticker] 
    });
  };

  const handleUpdateSticker = (id: string, updates: Partial<StickerElement>) => {
    const updatedStickers = editState.stickerElements.map(s => 
      s.id === id ? { ...s, ...updates } : s
    );
    onEditStateChange({ ...editState, stickerElements: updatedStickers });
  };

  const handleDeleteSticker = (id: string) => {
    onEditStateChange({ 
      ...editState, 
      stickerElements: editState.stickerElements.filter(s => s.id !== id) 
    });
  };

  if (isCropping) {
    return (
      <ImageCropper
        imageUrl={imageUrl}
        onCropComplete={handleCropComplete}
        onCancel={() => setIsCropping(false)}
      />
    );
  }

  return (
    <div className="flex flex-col">
      {/* Image Preview with Overlays */}
      <div 
        ref={imageContainerRef}
        className="aspect-square bg-black relative overflow-hidden"
      >
        <img
          src={imageUrl}
          alt="Edit preview"
          className="w-full h-full object-contain transition-all duration-200"
          style={getCombinedStyle()}
        />
        
        {/* Blur Canvas */}
        <BlurCanvas
          imageUrl={imageUrl}
          regions={editState.blurRegions}
          onRegionsChange={handleBlurRegionsChange}
          containerRef={imageContainerRef}
          isActive={isBlurring}
        />

        {/* Drawing Canvas */}
        <DrawingCanvas
          paths={editState.drawingPaths}
          onPathsChange={handleDrawingPathsChange}
          containerRef={imageContainerRef}
          isActive={isDrawing}
        />

        {/* Text and Sticker Overlays - hide when drawing or blurring */}
        {!isDrawing && !isBlurring && (
          <OverlayCanvas
            textElements={editState.textElements}
            stickerElements={editState.stickerElements}
            onUpdateText={handleUpdateText}
            onUpdateSticker={handleUpdateSticker}
            onDeleteText={handleDeleteText}
            onDeleteSticker={handleDeleteSticker}
            onEditText={handleEditText}
            containerRef={imageContainerRef}
          />
        )}
      </div>

      {/* Transform Tools */}
      <div className="flex items-center justify-center gap-1.5 py-3 border-b border-border bg-background overflow-x-auto">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setIsCropping(true)}
          className="flex items-center gap-1.5 flex-shrink-0"
        >
          <Crop className="w-4 h-4" />
          <span className="text-xs">Crop</span>
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={handleRotate}
          className="flex items-center gap-1.5 flex-shrink-0"
        >
          <RotateCcw className="w-4 h-4" />
          <span className="text-xs">Rotate</span>
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={handleFlipH}
          className={cn("flex-shrink-0", editState.flipH && "bg-accent")}
        >
          <FlipHorizontal className="w-4 h-4" />
          <span className="text-xs ml-1">Flip H</span>
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={handleFlipV}
          className={cn("flex-shrink-0", editState.flipV && "bg-accent")}
        >
          <FlipVertical className="w-4 h-4" />
          <span className="text-xs ml-1">Flip V</span>
        </Button>
        <div className="h-6 w-px bg-border mx-1" />
        <Button
          variant="ghost"
          size="sm"
          onClick={() => { setIsAddingText(true); setEditingTextElement(null); }}
          className={cn("flex items-center gap-1.5 flex-shrink-0", isAddingText && "bg-accent")}
        >
          <Type className="w-4 h-4" />
          <span className="text-xs">Text</span>
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setIsPickingSticker(!isPickingSticker)}
          className={cn("flex items-center gap-1.5 flex-shrink-0", isPickingSticker && "bg-accent")}
        >
          <Smile className="w-4 h-4" />
          <span className="text-xs">Sticker</span>
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setIsDrawing(!isDrawing);
            setIsAddingText(false);
            setIsPickingSticker(false);
            setIsBlurring(false);
          }}
          className={cn("flex items-center gap-1.5 flex-shrink-0", isDrawing && "bg-accent")}
        >
          <Pencil className="w-4 h-4" />
          <span className="text-xs">Draw</span>
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => {
            setIsBlurring(!isBlurring);
            setIsAddingText(false);
            setIsPickingSticker(false);
            setIsDrawing(false);
          }}
          className={cn("flex items-center gap-1.5 flex-shrink-0", isBlurring && "bg-accent")}
        >
          <Focus className="w-4 h-4" />
          <span className="text-xs">Blur</span>
        </Button>
        {hasChanges && (
          <Button
            variant="ghost"
            size="sm"
            onClick={handleReset}
            className="text-destructive hover:text-destructive flex-shrink-0"
          >
            <span className="text-xs">Reset</span>
          </Button>
        )}
      </div>

      {/* Text Overlay Editor */}
      {isAddingText && (
        <TextOverlayEditor
          onAddText={handleAddText}
          onCancel={() => { setIsAddingText(false); setEditingTextElement(null); }}
          editingText={editingTextElement}
        />
      )}

      {/* Sticker Picker */}
      {isPickingSticker && (
        <StickerPicker
          onAddSticker={handleAddSticker}
          onClose={() => setIsPickingSticker(false)}
        />
      )}

      {/* Tabs for Filter/Edit - only show when not adding text/stickers/drawing/blurring */}
      {!isAddingText && !isPickingSticker && !isDrawing && !isBlurring && (
        <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as 'filter' | 'edit')} className="w-full">
          <TabsList className="w-full grid grid-cols-2 rounded-none border-b border-border bg-background h-12">
            <TabsTrigger 
              value="filter" 
              className="flex items-center gap-2 data-[state=active]:border-b-2 data-[state=active]:border-foreground rounded-none"
            >
              <Wand2 className="w-4 h-4" />
              Filters
            </TabsTrigger>
            <TabsTrigger 
              value="edit"
              className="flex items-center gap-2 data-[state=active]:border-b-2 data-[state=active]:border-foreground rounded-none"
            >
              <SlidersHorizontal className="w-4 h-4" />
              Edit
            </TabsTrigger>
          </TabsList>
          
          <TabsContent value="filter" className="mt-0">
            <PhotoFilters
              imageUrl={imageUrl}
              selectedFilter={editState.filter}
              onSelectFilter={handleFilterChange}
            />
          </TabsContent>
          
          <TabsContent value="edit" className="mt-0">
            <PhotoAdjustments
              values={editState.adjustments}
              onChange={handleAdjustmentsChange}
            />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
};

export { getFilterStyle, getAdjustmentStyle };
