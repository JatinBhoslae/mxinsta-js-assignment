import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { X } from 'lucide-react';

export interface StickerElement {
  id: string;
  emoji: string;
  x: number;
  y: number;
  size: number;
  rotation: number;
}

const STICKER_CATEGORIES = [
  {
    name: 'Faces',
    stickers: ['😀', '😍', '🥰', '😎', '🤩', '😂', '🥺', '😭', '🤔', '😏', '🙄', '😴'],
  },
  {
    name: 'Hearts',
    stickers: ['❤️', '🧡', '💛', '💚', '💙', '💜', '🖤', '🤍', '💕', '💖', '💗', '💓'],
  },
  {
    name: 'Gestures',
    stickers: ['👍', '👎', '👏', '🙌', '🤝', '✌️', '🤞', '🤙', '👋', '✋', '🖐️', '👊'],
  },
  {
    name: 'Animals',
    stickers: ['🐶', '🐱', '🐰', '🦊', '🐻', '🐼', '🐨', '🦁', '🐯', '🦋', '🌸', '🌺'],
  },
  {
    name: 'Food',
    stickers: ['🍕', '🍔', '🍟', '🌮', '🍣', '🍩', '🍰', '🎂', '🍪', '☕', '🍺', '🍷'],
  },
  {
    name: 'Objects',
    stickers: ['⭐', '🌟', '✨', '💫', '🔥', '💥', '💯', '🎉', '🎊', '🎁', '🏆', '💎'],
  },
  {
    name: 'Weather',
    stickers: ['☀️', '🌙', '⭐', '🌈', '☁️', '⛈️', '❄️', '💧', '🌊', '🍃', '🌻', '🌴'],
  },
  {
    name: 'Travel',
    stickers: ['✈️', '🚗', '🚀', '🛸', '🏠', '🏰', '🗼', '🎡', '🎢', '🏖️', '🏔️', '🌍'],
  },
];

interface StickerPickerProps {
  onAddSticker: (sticker: StickerElement) => void;
  onClose: () => void;
}

export const StickerPicker: React.FC<StickerPickerProps> = ({
  onAddSticker,
  onClose,
}) => {
  const [selectedCategory, setSelectedCategory] = useState(STICKER_CATEGORIES[0].name);

  const handleStickerClick = (emoji: string) => {
    onAddSticker({
      id: `sticker-${Date.now()}`,
      emoji,
      x: 50,
      y: 50,
      size: 48,
      rotation: 0,
    });
  };

  const currentCategory = STICKER_CATEGORIES.find(c => c.name === selectedCategory);

  return (
    <div className="flex flex-col bg-background border-t border-border">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border">
        <span className="font-semibold">Stickers</span>
        <Button variant="ghost" size="sm" onClick={onClose}>
          <X className="w-4 h-4" />
        </Button>
      </div>

      {/* Category Tabs */}
      <div className="flex gap-1 overflow-x-auto p-2 border-b border-border">
        {STICKER_CATEGORIES.map((category) => (
          <Button
            key={category.name}
            variant="ghost"
            size="sm"
            onClick={() => setSelectedCategory(category.name)}
            className={cn(
              "flex-shrink-0 px-3 text-xs",
              selectedCategory === category.name && "bg-accent"
            )}
          >
            {category.stickers[0]} {category.name}
          </Button>
        ))}
      </div>

      {/* Sticker Grid */}
      <div className="grid grid-cols-6 gap-2 p-4 max-h-[200px] overflow-y-auto">
        {currentCategory?.stickers.map((sticker, index) => (
          <button
            key={`${sticker}-${index}`}
            onClick={() => handleStickerClick(sticker)}
            className="text-3xl p-2 hover:bg-accent rounded-lg transition-colors active:scale-90"
          >
            {sticker}
          </button>
        ))}
      </div>
    </div>
  );
};
