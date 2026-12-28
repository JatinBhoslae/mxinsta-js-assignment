import React, { useState } from 'react';
import { api } from '@/integrations/api/client';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tag, X, Plus } from 'lucide-react';

export interface ProductTag {
  product_name: string;
  product_price?: number;
  product_url?: string;
  position_x: number;
  position_y: number;
}

interface ProductTagPickerProps {
  postId?: string;
  tags: ProductTag[];
  onAdd: (tag: ProductTag) => void;
  onRemove: (index: number) => void;
}

export const ProductTagPicker: React.FC<ProductTagPickerProps> = ({ tags, onAdd, onRemove }) => {
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [url, setUrl] = useState('');

  const handleAdd = () => {
    if (!name.trim()) return;
    onAdd({
      product_name: name,
      product_price: price ? parseFloat(price) : undefined,
      product_url: url || undefined,
      position_x: 0.5,
      position_y: 0.5,
    });
    setName('');
    setPrice('');
    setUrl('');
    setShowForm(false);
  };

  return (
    <div className="py-3 border-y border-border">
      <div className="flex items-center gap-3 mb-2">
        <Tag className="w-5 h-5 text-muted-foreground" />
        <span className="font-semibold text-sm">Tag Products</span>
      </div>

      {tags.length > 0 && (
        <div className="space-y-2 mb-2">
          {tags.map((tag, i) => (
            <div key={i} className="flex items-center justify-between bg-secondary rounded-lg px-3 py-2">
              <div>
                <p className="text-sm font-medium">{tag.product_name}</p>
                {tag.product_price && (
                  <p className="text-xs text-muted-foreground">${tag.product_price.toFixed(2)}</p>
                )}
              </div>
              <button onClick={() => onRemove(i)}>
                <X className="w-4 h-4 text-muted-foreground" />
              </button>
            </div>
          ))}
        </div>
      )}

      {showForm ? (
        <div className="space-y-2">
          <Input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Product name"
            className="bg-secondary border-0"
          />
          <Input
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder="Price (optional)"
            type="number"
            className="bg-secondary border-0"
          />
          <Input
            value={url}
            onChange={(e) => setUrl(e.target.value)}
            placeholder="Product URL (optional)"
            className="bg-secondary border-0"
          />
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" onClick={() => setShowForm(false)}>
              Cancel
            </Button>
            <Button size="sm" onClick={handleAdd} disabled={!name.trim()}>
              Add tag
            </Button>
          </div>
        </div>
      ) : (
        <button
          onClick={() => setShowForm(true)}
          className="flex items-center gap-2 text-primary text-sm font-semibold"
        >
          <Plus className="w-4 h-4" />
          Add product tag
        </button>
      )}
    </div>
  );
};
