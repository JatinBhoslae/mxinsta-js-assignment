import React, { useState, useRef, useCallback } from 'react';
import ReactCrop, { Crop, PixelCrop, centerCrop, makeAspectCrop } from 'react-image-crop';
import 'react-image-crop/dist/ReactCrop.css';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const ASPECT_RATIOS = [
  { label: 'Original', value: undefined, icon: '⬜' },
  { label: '1:1', value: 1, icon: '⬛' },
  { label: '4:5', value: 4 / 5, icon: '▮' },
  { label: '16:9', value: 16 / 9, icon: '▬' },
  { label: '9:16', value: 9 / 16, icon: '▯' },
];

interface ImageCropperProps {
  imageUrl: string;
  onCropComplete: (croppedImageUrl: string) => void;
  onCancel: () => void;
}

function centerAspectCrop(
  mediaWidth: number,
  mediaHeight: number,
  aspect: number | undefined
): Crop {
  if (!aspect) {
    return {
      unit: '%',
      x: 0,
      y: 0,
      width: 100,
      height: 100,
    };
  }
  
  return centerCrop(
    makeAspectCrop(
      {
        unit: '%',
        width: 90,
      },
      aspect,
      mediaWidth,
      mediaHeight
    ),
    mediaWidth,
    mediaHeight
  );
}

export const ImageCropper: React.FC<ImageCropperProps> = ({
  imageUrl,
  onCropComplete,
  onCancel,
}) => {
  const [crop, setCrop] = useState<Crop>();
  const [completedCrop, setCompletedCrop] = useState<PixelCrop>();
  const [aspect, setAspect] = useState<number | undefined>(1);
  const imgRef = useRef<HTMLImageElement>(null);

  const onImageLoad = useCallback((e: React.SyntheticEvent<HTMLImageElement>) => {
    const { width, height } = e.currentTarget;
    setCrop(centerAspectCrop(width, height, aspect));
  }, [aspect]);

  const handleAspectChange = (newAspect: number | undefined) => {
    setAspect(newAspect);
    if (imgRef.current) {
      const { width, height } = imgRef.current;
      setCrop(centerAspectCrop(width, height, newAspect));
    }
  };

  const getCroppedImg = useCallback(async () => {
    if (!imgRef.current || !completedCrop) return;

    const image = imgRef.current;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    
    if (!ctx) return;

    const scaleX = image.naturalWidth / image.width;
    const scaleY = image.naturalHeight / image.height;

    canvas.width = completedCrop.width * scaleX;
    canvas.height = completedCrop.height * scaleY;

    ctx.drawImage(
      image,
      completedCrop.x * scaleX,
      completedCrop.y * scaleY,
      completedCrop.width * scaleX,
      completedCrop.height * scaleY,
      0,
      0,
      canvas.width,
      canvas.height
    );

    const croppedImageUrl = canvas.toDataURL('image/jpeg', 0.9);
    onCropComplete(croppedImageUrl);
  }, [completedCrop, onCropComplete]);

  return (
    <div className="flex flex-col h-full bg-background">
      {/* Crop Area */}
      <div className="flex-1 flex items-center justify-center bg-black overflow-hidden p-4">
        <ReactCrop
          crop={crop}
          onChange={(_, percentCrop) => setCrop(percentCrop)}
          onComplete={(c) => setCompletedCrop(c)}
          aspect={aspect}
          className="max-h-full"
        >
          <img
            ref={imgRef}
            src={imageUrl}
            alt="Crop preview"
            onLoad={onImageLoad}
            className="max-h-[60vh] object-contain"
            crossOrigin="anonymous"
          />
        </ReactCrop>
      </div>

      {/* Aspect Ratio Options */}
      <div className="p-4 border-t border-border bg-background">
        <div className="flex items-center justify-center gap-2 mb-4">
          {ASPECT_RATIOS.map((ratio) => (
            <Button
              key={ratio.label}
              variant="ghost"
              size="sm"
              onClick={() => handleAspectChange(ratio.value)}
              className={cn(
                "flex flex-col items-center gap-1 h-auto py-2 px-3",
                aspect === ratio.value && "bg-accent text-accent-foreground"
              )}
            >
              <span className="text-lg">{ratio.icon}</span>
              <span className="text-xs">{ratio.label}</span>
            </Button>
          ))}
        </div>

        {/* Action Buttons */}
        <div className="flex items-center justify-between gap-4">
          <Button variant="ghost" onClick={onCancel} className="flex-1">
            Cancel
          </Button>
          <Button onClick={getCroppedImg} className="flex-1">
            Apply Crop
          </Button>
        </div>
      </div>
    </div>
  );
};
