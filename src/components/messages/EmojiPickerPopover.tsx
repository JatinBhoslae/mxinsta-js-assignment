import React, { useMemo, useState } from 'react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Input } from '@/components/ui/input';
import { Smile } from 'lucide-react';

interface EmojiEntry {
  char: string;
  name: string;
}

// Curated set of ~64 common emojis with names for search.
const EMOJIS: EmojiEntry[] = [
  { char: '😀', name: 'grin' },
  { char: '😃', name: 'smiley' },
  { char: '😄', name: 'smile' },
  { char: '😁', name: 'beaming' },
  { char: '😆', name: 'laugh' },
  { char: '😅', name: 'sweat smile' },
  { char: '🤣', name: 'rofl' },
  { char: '😂', name: 'joy tears' },
  { char: '🙂', name: 'slight smile' },
  { char: '🙃', name: 'upside down' },
  { char: '😉', name: 'wink' },
  { char: '😊', name: 'blush' },
  { char: '😇', name: 'innocent' },
  { char: '🥰', name: 'smiling hearts' },
  { char: '😍', name: 'heart eyes' },
  { char: '🤩', name: 'starry eyes' },
  { char: '😘', name: 'kiss' },
  { char: '😗', name: 'kissing' },
  { char: '😋', name: 'yum' },
  { char: '😛', name: 'tongue' },
  { char: '😜', name: 'wink tongue' },
  { char: '🤪', name: 'zany' },
  { char: '😝', name: 'squint tongue' },
  { char: '🤑', name: 'money mouth' },
  { char: '🤗', name: 'hug' },
  { char: '🤭', name: 'giggling' },
  { char: '🤔', name: 'thinking' },
  { char: '🤨', name: 'raised eyebrow' },
  { char: '😐', name: 'neutral' },
  { char: '😑', name: 'expressionless' },
  { char: '😶', name: 'no mouth' },
  { char: '🙄', name: 'eye roll' },
  { char: '😏', name: 'smirk' },
  { char: '😣', name: 'persevere' },
  { char: '😥', name: 'disappointed relief' },
  { char: '😮', name: 'surprised' },
  { char: '🤐', name: 'zipper mouth' },
  { char: '😯', name: 'hushed' },
  { char: '😪', name: 'sleepy' },
  { char: '😫', name: 'tired' },
  { char: '😴', name: 'sleeping' },
  { char: '😌', name: 'relieved' },
  { char: '😒', name: 'unamused' },
  { char: '😓', name: 'downcast sweat' },
  { char: '😔', name: 'pensive' },
  { char: '😕', name: 'confused' },
  { char: '🙁', name: 'frowning' },
  { char: '☹️', name: 'frowning face' },
  { char: '😖', name: 'confounded' },
  { char: '😞', name: 'disappointed' },
  { char: '😟', name: 'worried' },
  { char: '😤', name: 'triumph' },
  { char: '😢', name: 'cry' },
  { char: '😭', name: 'sobbing' },
  { char: '😦', name: 'frowning open mouth' },
  { char: '😩', name: 'weary' },
  { char: '🤯', name: 'exploding head' },
  { char: '😳', name: 'flushed' },
  { char: '🥵', name: 'hot' },
  { char: '🥶', name: 'cold' },
  { char: '😱', name: 'scream fear' },
  { char: '😨', name: 'fearful' },
  { char: '😰', name: 'cold sweat' },
  { char: '🤬', name: 'cursing' },
  { char: '😈', name: 'smiling devil' },
  { char: '👿', name: 'angry devil' },
  { char: '💀', name: 'skull' },
  { char: '💩', name: 'poop' },
  { char: '😺', name: 'smiling cat' },
  { char: '🙈', name: 'see no evil' },
  { char: '🙉', name: 'hear no evil' },
  { char: '🙊', name: 'speak no evil' },
  { char: '❤️', name: 'red heart love' },
  { char: '🧡', name: 'orange heart' },
  { char: '💛', name: 'yellow heart' },
  { char: '💚', name: 'green heart' },
  { char: '💙', name: 'blue heart' },
  { char: '💜', name: 'purple heart' },
  { char: '🖤', name: 'black heart' },
  { char: '💔', name: 'broken heart' },
  { char: '💖', name: 'sparkling heart' },
  { char: '💕', name: 'two hearts' },
  { char: '💞', name: 'revolving hearts' },
  { char: '💗', name: 'growing heart' },
  { char: '💓', name: 'beating heart' },
  { char: '💘', name: 'cupid' },
  { char: '💝', name: 'gift heart' },
  { char: '👍', name: 'thumbs up like' },
  { char: '👎', name: 'thumbs down' },
  { char: '👏', name: 'clap' },
  { char: '🙌', name: 'raised hands' },
  { char: '👌', name: 'ok sign' },
  { char: '✌️', name: 'peace' },
  { char: '🤞', name: 'fingers crossed' },
  { char: '🤙', name: 'call me' },
  { char: '💪', name: 'strong flex' },
  { char: '🙏', name: 'please pray thanks' },
  { char: '👀', name: 'eyes look' },
  { char: '🔥', name: 'fire hot' },
  { char: '✨', name: 'sparkles' },
  { char: '🎉', name: 'party tada' },
  { char: '🎂', name: 'birthday cake' },
  { char: '🏆', name: 'trophy' },
  { char: '⭐', name: 'star' },
  { char: '⚡', name: 'lightning bolt' },
  { char: '💯', name: '100 perfect' },
  { char: '✅', name: 'check' },
  { char: '❌', name: 'cross x' },
  { char: '❓', name: 'question mark' },
  { char: '❗', name: 'exclamation' },
];

interface EmojiPickerPopoverProps {
  onSelect: (emoji: string) => void;
}

export const EmojiPickerPopover: React.FC<EmojiPickerPopoverProps> = ({ onSelect }) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return EMOJIS;
    return EMOJIS.filter((e) => e.name.includes(q) || e.char === q);
  }, [query]);

  return (
    <Popover open={open} onOpenChange={(next) => { setOpen(next); if (!next) setQuery(''); }}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="text-foreground hover:opacity-60 transition-opacity btn-press"
          aria-label="Insert emoji"
          title="Emoji"
        >
          <Smile className="w-5 h-5" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="end"
        className="w-72 p-2 mb-2"
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <Input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search emoji..."
          className="h-8 text-sm mb-2"
        />
        <div className="grid grid-cols-8 gap-0.5 max-h-52 overflow-y-auto">
          {filtered.map((emoji) => (
            <button
              key={emoji.char + emoji.name}
              type="button"
              onClick={() => {
                onSelect(emoji.char);
                setOpen(false);
              }}
              className="w-8 h-8 flex items-center justify-center text-lg rounded hover:bg-muted transition-colors"
              title={emoji.name}
            >
              {emoji.char}
            </button>
          ))}
          {filtered.length === 0 && (
            <p className="col-span-8 text-center text-xs text-muted-foreground py-4">
              No emojis found
            </p>
          )}
        </div>
      </PopoverContent>
    </Popover>
  );
};