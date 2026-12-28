import React, { useState } from 'react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Slider } from '@/components/ui/slider';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { api } from '@/integrations/api/client';
import { useAuth } from '@/contexts/AuthContext';
import { useQueryClient } from '@tanstack/react-query';
import { DollarSign, Calendar, Users, Target, Zap } from 'lucide-react';

interface PromotionModalProps {
  isOpen: boolean;
  onClose: () => void;
  postId?: string;
  reelId?: string;
  postImage?: string;
}

export const PromotionModal: React.FC<PromotionModalProps> = ({
  isOpen,
  onClose,
  postId,
  reelId,
  postImage,
}) => {
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  
  const [step, setStep] = useState(1);
  const [isLoading, setIsLoading] = useState(false);
  const [formData, setFormData] = useState({
    name: '',
    budget: 50,
    dailyBudget: 10,
    duration: '7',
    targetAudience: 'all',
    ageRange: [18, 65],
  });

  const estimatedReach = Math.floor(formData.budget * 120);
  const estimatedClicks = Math.floor(formData.budget * 8);

  const handleCreate = async () => {
    if (!user?.id) return;
    
    setIsLoading(true);
    try {
      const startDate = new Date();
      const endDate = new Date();
      endDate.setDate(endDate.getDate() + parseInt(formData.duration));

      const { error } = await api
        .from('promotions')
        .insert({
          user_id: user.id,
          post_id: postId || null,
          reel_id: reelId || null,
          name: formData.name || 'My Promotion',
          budget: formData.budget,
          daily_budget: formData.dailyBudget,
          start_date: startDate.toISOString(),
          end_date: endDate.toISOString(),
          target_audience: {
            type: formData.targetAudience,
            ageRange: formData.ageRange,
          },
          status: 'active',
        });

      if (error) throw error;

      toast({
        title: 'Promotion created!',
        description: 'Your promotion is now active.',
      });
      
      queryClient.invalidateQueries({ queryKey: ['promotions'] });
      onClose();
      setStep(1);
    } catch (error: any) {
      toast({
        title: 'Error',
        description: error.message || 'Failed to create promotion',
        variant: 'destructive',
      });
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={() => { onClose(); setStep(1); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Zap className="w-5 h-5 text-primary" />
            {step === 1 ? (reelId ? 'Boost Your Reel' : 'Boost Your Post') : step === 2 ? 'Set Your Budget' : 'Target Audience'}
          </DialogTitle>
        </DialogHeader>

        {step === 1 && (
          <div className="space-y-4">
            {/* Post Preview */}
            {postImage && (
              <div className="aspect-square w-32 mx-auto rounded-lg overflow-hidden border">
                <img src={postImage} alt="Post" className="w-full h-full object-cover" />
              </div>
            )}
            
            <div className="space-y-2">
              <Label>Promotion Name</Label>
              <Input
                placeholder="e.g., Summer Sale Promo"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
              />
            </div>

            <div className="space-y-2">
              <Label className="flex items-center gap-2">
                <Calendar className="w-4 h-4" />
                Duration
              </Label>
              <Select
                value={formData.duration}
                onValueChange={(v) => setFormData({ ...formData, duration: v })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="3">3 days</SelectItem>
                  <SelectItem value="7">7 days</SelectItem>
                  <SelectItem value="14">14 days</SelectItem>
                  <SelectItem value="30">30 days</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <Button onClick={() => setStep(2)} className="w-full">
              Continue
            </Button>
          </div>
        )}

        {step === 2 && (
          <div className="space-y-6">
            <div className="space-y-3">
              <Label className="flex items-center gap-2">
                <DollarSign className="w-4 h-4" />
                Total Budget: ${formData.budget}
              </Label>
              <Slider
                value={[formData.budget]}
                onValueChange={([v]) => setFormData({ ...formData, budget: v, dailyBudget: Math.max(5, Math.floor(v / parseInt(formData.duration))) })}
                min={10}
                max={500}
                step={10}
              />
              <p className="text-xs text-muted-foreground">
                ~${formData.dailyBudget}/day for {formData.duration} days
              </p>
            </div>

            <div className="bg-muted/50 rounded-xl p-4 space-y-2">
              <h4 className="font-medium text-sm">Estimated Results</h4>
              <div className="grid grid-cols-2 gap-4 text-center">
                <div>
                  <p className="text-lg font-bold text-primary">{estimatedReach.toLocaleString()}</p>
                  <p className="text-xs text-muted-foreground">Accounts Reached</p>
                </div>
                <div>
                  <p className="text-lg font-bold text-primary">{estimatedClicks.toLocaleString()}</p>
                  <p className="text-xs text-muted-foreground">Est. Clicks</p>
                </div>
              </div>
            </div>

            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setStep(1)} className="flex-1">
                Back
              </Button>
              <Button onClick={() => setStep(3)} className="flex-1">
                Continue
              </Button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="space-y-6">
            <div className="space-y-2">
              <Label className="flex items-center gap-2">
                <Target className="w-4 h-4" />
                Target Audience
              </Label>
              <Select
                value={formData.targetAudience}
                onValueChange={(v) => setFormData({ ...formData, targetAudience: v })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">Everyone</SelectItem>
                  <SelectItem value="followers">Your Followers</SelectItem>
                  <SelectItem value="similar">Similar to Your Followers</SelectItem>
                  <SelectItem value="local">Local Area</SelectItem>
                </SelectContent>
              </Select>
            </div>

            <div className="space-y-2">
              <Label className="flex items-center gap-2">
                <Users className="w-4 h-4" />
                Age Range: {formData.ageRange[0]} - {formData.ageRange[1]}
              </Label>
              <Slider
                value={formData.ageRange}
                onValueChange={(v) => setFormData({ ...formData, ageRange: v as [number, number] })}
                min={13}
                max={65}
                step={1}
              />
            </div>

            <div className="bg-primary/10 rounded-xl p-4 border border-primary/20">
              <h4 className="font-semibold mb-2">Summary</h4>
              <ul className="text-sm space-y-1 text-muted-foreground">
                <li>Budget: ${formData.budget} over {formData.duration} days</li>
                <li>Target: {formData.targetAudience === 'all' ? 'Everyone' : formData.targetAudience}</li>
                <li>Age: {formData.ageRange[0]} - {formData.ageRange[1]}</li>
              </ul>
            </div>

            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setStep(2)} className="flex-1">
                Back
              </Button>
              <Button onClick={handleCreate} disabled={isLoading} className="flex-1">
                {isLoading ? 'Creating...' : 'Create Promotion'}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};
