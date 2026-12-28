import React from 'react';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const CREATOR_CATEGORIES = [
  'Digital Creator',
  'Artist',
  'Musician',
  'Blogger',
  'Video Creator',
  'Gamer',
  'Photographer',
  'Writer',
  'Comedian',
  'Actor',
  'Dancer',
  'Chef',
  'Fitness Coach',
  'Fashion Designer',
  'Entrepreneur',
  'Podcaster',
  'Journalist',
  'Science Communicator',
  'Education Creator',
  'Lifestyle Influencer',
] as const;

interface CreatorCategorySelectorProps {
  value: string | null;
  onChange: (category: string) => void;
}

export const CreatorCategorySelector: React.FC<CreatorCategorySelectorProps> = ({ 
  value, 
  onChange 
}) => {
  return (
    <div className="space-y-2">
      <Label htmlFor="creatorCategory">Creator Category</Label>
      <Select value={value || ''} onValueChange={onChange}>
        <SelectTrigger id="creatorCategory" className="w-full">
          <SelectValue placeholder="Select a category" />
        </SelectTrigger>
        <SelectContent>
          {CREATOR_CATEGORIES.map((category) => (
            <SelectItem key={category} value={category}>
              {category}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      <p className="text-xs text-muted-foreground">
        This will be displayed on your profile below your name
      </p>
    </div>
  );
};
