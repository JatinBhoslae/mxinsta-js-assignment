import React from 'react';
import { Label } from '@/components/ui/label';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

const BUSINESS_CATEGORIES = [
  'Restaurant',
  'Retail',
  'Beauty',
  'Technology',
  'Health & Wellness',
  'Automotive',
  'Real Estate',
  'Financial Services',
  'Legal Services',
  'Education',
  'Entertainment',
  'Travel & Tourism',
  'Food & Beverage',
  'Fashion',
  'Home Services',
  'Professional Services',
  'Non-Profit',
  'Media & Publishing',
  'Sports & Recreation',
  'Local Business',
] as const;

interface BusinessCategorySelectorProps {
  value: string | null;
  onChange: (category: string) => void;
}

export const BusinessCategorySelector: React.FC<BusinessCategorySelectorProps> = ({ 
  value, 
  onChange 
}) => {
  return (
    <div className="space-y-2">
      <Label htmlFor="businessCategory">Business Category</Label>
      <Select value={value || ''} onValueChange={onChange}>
        <SelectTrigger id="businessCategory" className="w-full">
          <SelectValue placeholder="Select a category" />
        </SelectTrigger>
        <SelectContent>
          {BUSINESS_CATEGORIES.map((category) => (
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
