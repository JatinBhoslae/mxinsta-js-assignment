import React, { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';
import { Type, Bold, Italic, AlignLeft, AlignCenter, AlignRight, Check, X } from 'lucide-react';

export interface TextElement {
  id: string;
  text: string;
  x: number;
  y: number;
  fontSize: number;
  fontFamily: string;
  color: string;
  backgroundColor: string;
  isBold: boolean;
  isItalic: boolean;
  textAlign: 'left' | 'center' | 'right';
}

const FONTS = [
  { name: 'Sans', value: 'ui-sans-serif, system-ui, sans-serif' },
  { name: 'Serif', value: 'ui-serif, Georgia, serif' },
  { name: 'Mono', value: 'ui-monospace, monospace' },
  { name: 'Display', value: '"Playfair Display", serif' },
  { name: 'Script', value: 'cursive' },
];

const COLORS = [
  '#FFFFFF', '#000000', '#EF4444', '#F97316', '#EAB308',
  '#22C55E', '#3B82F6', '#8B5CF6', '#EC4899', '#6B7280',
];

const BG_COLORS = [
  'transparent', '#000000', '#FFFFFF', '#EF4444', '#3B82F6',
  '#22C55E', '#8B5CF6', '#EC4899',
];

interface TextOverlayEditorProps {
  onAddText: (textElement: TextElement) => void;
  onCancel: () => void;
  editingText?: TextElement | null;
}

export const TextOverlayEditor: React.FC<TextOverlayEditorProps> = ({
  onAddText,
  onCancel,
  editingText,
}) => {
  const [text, setText] = useState(editingText?.text || '');
  const [fontSize, setFontSize] = useState(editingText?.fontSize || 24);
  const [fontFamily, setFontFamily] = useState(editingText?.fontFamily || FONTS[0].value);
  const [color, setColor] = useState(editingText?.color || '#FFFFFF');
  const [backgroundColor, setBackgroundColor] = useState(editingText?.backgroundColor || 'transparent');
  const [isBold, setIsBold] = useState(editingText?.isBold || false);
  const [isItalic, setIsItalic] = useState(editingText?.isItalic || false);
  const [textAlign, setTextAlign] = useState<'left' | 'center' | 'right'>(editingText?.textAlign || 'center');

  const handleSubmit = () => {
    if (!text.trim()) return;
    
    onAddText({
      id: editingText?.id || `text-${Date.now()}`,
      text: text.trim(),
      x: editingText?.x || 50,
      y: editingText?.y || 50,
      fontSize,
      fontFamily,
      color,
      backgroundColor,
      isBold,
      isItalic,
      textAlign,
    });
  };

  return (
    <div className="flex flex-col gap-4 p-4 bg-background border-t border-border">
      {/* Text Preview */}
      <div 
        className="p-4 bg-muted rounded-lg min-h-[60px] flex items-center justify-center"
        style={{ textAlign }}
      >
        <span
          style={{
            fontFamily,
            fontSize: `${fontSize}px`,
            color,
            backgroundColor: backgroundColor !== 'transparent' ? backgroundColor : undefined,
            fontWeight: isBold ? 'bold' : 'normal',
            fontStyle: isItalic ? 'italic' : 'normal',
            padding: backgroundColor !== 'transparent' ? '4px 8px' : undefined,
            borderRadius: '4px',
          }}
        >
          {text || 'Preview text'}
        </span>
      </div>

      {/* Text Input */}
      <Input
        value={text}
        onChange={(e) => setText(e.target.value)}
        placeholder="Enter your text..."
        className="text-center"
        autoFocus
      />

      {/* Font Family */}
      <div className="flex gap-1 overflow-x-auto pb-1">
        {FONTS.map((font) => (
          <Button
            key={font.name}
            variant="ghost"
            size="sm"
            onClick={() => setFontFamily(font.value)}
            className={cn(
              "flex-shrink-0 px-3",
              fontFamily === font.value && "bg-accent"
            )}
            style={{ fontFamily: font.value }}
          >
            {font.name}
          </Button>
        ))}
      </div>

      {/* Font Size */}
      <div className="flex items-center gap-2">
        <span className="text-xs text-muted-foreground w-8">Size</span>
        <input
          type="range"
          min="12"
          max="72"
          value={fontSize}
          onChange={(e) => setFontSize(Number(e.target.value))}
          className="flex-1"
        />
        <span className="text-xs w-8">{fontSize}</span>
      </div>

      {/* Style Buttons */}
      <div className="flex items-center gap-2">
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setIsBold(!isBold)}
          className={cn(isBold && "bg-accent")}
        >
          <Bold className="w-4 h-4" />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setIsItalic(!isItalic)}
          className={cn(isItalic && "bg-accent")}
        >
          <Italic className="w-4 h-4" />
        </Button>
        <div className="h-6 w-px bg-border mx-1" />
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setTextAlign('left')}
          className={cn(textAlign === 'left' && "bg-accent")}
        >
          <AlignLeft className="w-4 h-4" />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setTextAlign('center')}
          className={cn(textAlign === 'center' && "bg-accent")}
        >
          <AlignCenter className="w-4 h-4" />
        </Button>
        <Button
          variant="ghost"
          size="sm"
          onClick={() => setTextAlign('right')}
          className={cn(textAlign === 'right' && "bg-accent")}
        >
          <AlignRight className="w-4 h-4" />
        </Button>
      </div>

      {/* Text Color */}
      <div className="space-y-1">
        <span className="text-xs text-muted-foreground">Text Color</span>
        <div className="flex gap-2">
          {COLORS.map((c) => (
            <button
              key={c}
              onClick={() => setColor(c)}
              className={cn(
                "w-7 h-7 rounded-full border-2 transition-transform",
                color === c ? "border-primary scale-110" : "border-border"
              )}
              style={{ backgroundColor: c }}
            />
          ))}
        </div>
      </div>

      {/* Background Color */}
      <div className="space-y-1">
        <span className="text-xs text-muted-foreground">Background</span>
        <div className="flex gap-2">
          {BG_COLORS.map((c) => (
            <button
              key={c}
              onClick={() => setBackgroundColor(c)}
              className={cn(
                "w-7 h-7 rounded-full border-2 transition-transform",
                backgroundColor === c ? "border-primary scale-110" : "border-border",
                c === 'transparent' && "bg-[repeating-conic-gradient(#ccc_0_25%,#fff_0_50%)] bg-[length:8px_8px]"
              )}
              style={{ backgroundColor: c !== 'transparent' ? c : undefined }}
            />
          ))}
        </div>
      </div>

      {/* Action Buttons */}
      <div className="flex gap-2">
        <Button variant="ghost" onClick={onCancel} className="flex-1">
          <X className="w-4 h-4 mr-2" />
          Cancel
        </Button>
        <Button onClick={handleSubmit} disabled={!text.trim()} className="flex-1">
          <Check className="w-4 h-4 mr-2" />
          {editingText ? 'Update' : 'Add Text'}
        </Button>
      </div>
    </div>
  );
};
