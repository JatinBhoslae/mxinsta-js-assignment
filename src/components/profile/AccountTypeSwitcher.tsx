import React from 'react';
import { Briefcase, Sparkles, User, Check } from 'lucide-react';
import { Label } from '@/components/ui/label';

interface AccountTypeSwitcherProps {
  value: 'personal' | 'creator' | 'business';
  onChange: (type: 'personal' | 'creator' | 'business') => void;
}

const accountTypes = [
  {
    type: 'personal' as const,
    label: 'Personal',
    description: 'For sharing with friends and family',
    icon: User,
    features: ['Photo & video sharing', 'Stories & Reels', 'Private account option'],
  },
  {
    type: 'creator' as const,
    label: 'Creator',
    description: 'For influencers and public figures',
    icon: Sparkles,
    features: ['Insights & analytics', 'Professional dashboard', 'Creator category label'],
  },
  {
    type: 'business' as const,
    label: 'Business',
    description: 'For brands and organizations',
    icon: Briefcase,
    features: ['All Creator features', 'Shopping tags', 'Contact buttons'],
  },
];

export const AccountTypeSwitcher: React.FC<AccountTypeSwitcherProps> = ({ value, onChange }) => {
  return (
    <div className="space-y-3">
      <Label>Account Type</Label>
      <div className="space-y-2">
        {accountTypes.map((accountType) => {
          const Icon = accountType.icon;
          const isSelected = value === accountType.type;
          
          return (
            <button
              key={accountType.type}
              type="button"
              onClick={() => onChange(accountType.type)}
              className={`w-full p-3 rounded-lg border text-left transition-all ${
                isSelected 
                  ? 'border-primary bg-primary/5 ring-1 ring-primary' 
                  : 'border-border hover:border-muted-foreground/50'
              }`}
            >
              <div className="flex items-start gap-3">
                <div className={`p-2 rounded-full ${isSelected ? 'bg-primary text-primary-foreground' : 'bg-muted'}`}>
                  <Icon className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center justify-between">
                    <span className="font-medium text-sm">{accountType.label}</span>
                    {isSelected && <Check className="w-4 h-4 text-primary" />}
                  </div>
                  <p className="text-xs text-muted-foreground mt-0.5">{accountType.description}</p>
                  <div className="flex flex-wrap gap-1 mt-2">
                    {accountType.features.map((feature) => (
                      <span 
                        key={feature} 
                        className="text-xs bg-muted px-2 py-0.5 rounded-full"
                      >
                        {feature}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
