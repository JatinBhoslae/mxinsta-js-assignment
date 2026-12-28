import React from 'react';
import { Switch } from '@/components/ui/switch';
import { Label } from '@/components/ui/label';
import { Lock } from 'lucide-react';

interface PrivateAccountToggleProps {
  isPrivate: boolean;
  onChange: (isPrivate: boolean) => void;
  disabled?: boolean;
}

export const PrivateAccountToggle: React.FC<PrivateAccountToggleProps> = ({
  isPrivate,
  onChange,
  disabled = false,
}) => {
  return (
    <div className="flex items-center justify-between p-3 rounded-lg border border-border bg-secondary/30">
      <div className="flex items-center gap-3">
        <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center">
          <Lock className="w-4 h-4 text-muted-foreground" />
        </div>
        <div>
          <Label htmlFor="private-account" className="font-medium cursor-pointer">
            Private account
          </Label>
          <p className="text-xs text-muted-foreground mt-0.5">
            Only approved followers can see your posts
          </p>
        </div>
      </div>
      <Switch
        id="private-account"
        checked={isPrivate}
        onCheckedChange={onChange}
        disabled={disabled}
      />
    </div>
  );
};
