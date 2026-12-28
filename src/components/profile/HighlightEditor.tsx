import React, { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useHighlights, Highlight, UserStory } from '@/hooks/useHighlights';
import { useToast } from '@/hooks/use-toast';
import { Check, Trash2, Plus } from 'lucide-react';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';

interface HighlightEditorProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  highlight?: Highlight | null;
  mode: 'create' | 'edit';
}

export const HighlightEditor: React.FC<HighlightEditorProps> = ({
  open,
  onOpenChange,
  highlight,
  mode,
}) => {
  const { userStories, createHighlight, updateHighlight, deleteHighlight, addStoriesToHighlight, removeStoryFromHighlight } = useHighlights();
  const { toast } = useToast();
  const [name, setName] = useState(highlight?.name || '');
  const [selectedStories, setSelectedStories] = useState<string[]>(
    highlight?.stories?.map(s => s.story_id) || []
  );
  const [coverUrl, setCoverUrl] = useState(highlight?.cover_url || '');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
  const [activeTab, setActiveTab] = useState<'details' | 'stories'>('details');
  const [storiesToAdd, setStoriesToAdd] = useState<string[]>([]);

  // Get existing story IDs in this highlight
  const existingStoryIds = highlight?.stories?.map(s => s.story_id) || [];
  
  // Filter stories that aren't already in the highlight
  const availableStories = userStories.filter(s => !existingStoryIds.includes(s.id));

  React.useEffect(() => {
    if (open) {
      setName(highlight?.name || '');
      setSelectedStories(highlight?.stories?.map(s => s.story_id) || []);
      setCoverUrl(highlight?.cover_url || '');
      setActiveTab('details');
      setStoriesToAdd([]);
    }
  }, [open, highlight]);

  const toggleStorySelection = (storyId: string, storyUrl: string) => {
    setSelectedStories(prev => {
      const isSelected = prev.includes(storyId);
      if (isSelected) {
        return prev.filter(id => id !== storyId);
      } else {
        if (prev.length === 0 && !coverUrl) {
          setCoverUrl(storyUrl);
        }
        return [...prev, storyId];
      }
    });
  };

  const toggleStoryToAdd = (storyId: string) => {
    setStoriesToAdd(prev => 
      prev.includes(storyId) 
        ? prev.filter(id => id !== storyId)
        : [...prev, storyId]
    );
  };

  const handleAddStories = async () => {
    if (!highlight || storiesToAdd.length === 0) return;
    
    setIsSubmitting(true);
    try {
      await addStoriesToHighlight.mutateAsync({
        highlightId: highlight.id,
        storyIds: storiesToAdd,
      });
      toast({ title: 'Success', description: `Added ${storiesToAdd.length} story(s) to highlight!` });
      setStoriesToAdd([]);
      onOpenChange(false);
    } catch (error: any) {
      toast({
        title: 'Error',
        description: error.message || 'Failed to add stories',
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleRemoveStory = async (storyId: string) => {
    if (!highlight) return;
    
    try {
      await removeStoryFromHighlight.mutateAsync({
        highlightId: highlight.id,
        storyId,
      });
      toast({ title: 'Success', description: 'Story removed from highlight' });
    } catch (error: any) {
      toast({
        title: 'Error',
        description: error.message || 'Failed to remove story',
        variant: 'destructive',
      });
    }
  };

  const handleSubmit = async () => {
    if (!name.trim()) {
      toast({
        title: 'Error',
        description: 'Please enter a name for the highlight',
        variant: 'destructive',
      });
      return;
    }

    if (mode === 'create' && selectedStories.length === 0) {
      toast({
        title: 'Error',
        description: 'Please select at least one story',
        variant: 'destructive',
      });
      return;
    }

    setIsSubmitting(true);
    try {
      if (mode === 'create') {
        await createHighlight.mutateAsync({
          name: name.trim(),
          storyIds: selectedStories,
          coverUrl: coverUrl || undefined,
        });
        toast({ title: 'Success', description: 'Highlight created!' });
      } else if (highlight) {
        await updateHighlight.mutateAsync({
          id: highlight.id,
          name: name.trim(),
          coverUrl: coverUrl || undefined,
        });
        toast({ title: 'Success', description: 'Highlight updated!' });
      }
      onOpenChange(false);
    } catch (error: any) {
      toast({
        title: 'Error',
        description: error.message || 'Something went wrong',
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleDelete = async () => {
    if (!highlight) return;
    
    try {
      await deleteHighlight.mutateAsync(highlight.id);
      toast({ title: 'Success', description: 'Highlight deleted!' });
      setShowDeleteConfirm(false);
      onOpenChange(false);
    } catch (error: any) {
      toast({
        title: 'Error',
        description: error.message || 'Failed to delete highlight',
        variant: 'destructive',
      });
    }
  };

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-md max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>
              {mode === 'create' ? 'New Highlight' : 'Edit Highlight'}
            </DialogTitle>
          </DialogHeader>

          {mode === 'edit' ? (
            <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as 'details' | 'stories')}>
              <TabsList className="grid w-full grid-cols-2">
                <TabsTrigger value="details">Details</TabsTrigger>
                <TabsTrigger value="stories">Stories</TabsTrigger>
              </TabsList>
              
              <TabsContent value="details" className="space-y-4 mt-4">
                {/* Cover Preview */}
                <div className="flex justify-center">
                  <div className="w-20 h-20 rounded-full border-2 border-border overflow-hidden bg-muted">
                    {coverUrl ? (
                      <img
                        src={coverUrl}
                        alt="Cover"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-muted-foreground text-xs">
                        No cover
                      </div>
                    )}
                  </div>
                </div>

                {/* Name Input */}
                <div>
                  <label className="text-sm font-medium mb-1 block">Name</label>
                  <Input
                    value={name}
                    onChange={e => setName(e.target.value)}
                    placeholder="Highlight name"
                    maxLength={20}
                  />
                </div>

                {/* Cover Selection */}
                <div>
                  <label className="text-sm font-medium mb-2 block">Change Cover</label>
                  {userStories.length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-4">
                      No stories available.
                    </p>
                  ) : (
                    <div className="grid grid-cols-3 gap-2 max-h-48 overflow-y-auto">
                      {userStories.map(story => {
                        const isCover = coverUrl === story.media_url;
                        
                        return (
                          <button
                            key={story.id}
                            onClick={() => setCoverUrl(story.media_url)}
                            className={`relative aspect-square rounded-lg overflow-hidden border-2 transition-all ${
                              isCover ? 'border-primary' : 'border-transparent'
                            }`}
                          >
                            <img
                              src={story.media_url}
                              alt="Story"
                              className="w-full h-full object-cover"
                            />
                            {isCover && (
                              <div className="absolute inset-0 bg-primary/30 flex items-center justify-center">
                                <Check className="w-6 h-6 text-primary-foreground" />
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Actions */}
                <div className="flex gap-2 pt-2">
                  <Button
                    variant="destructive"
                    size="icon"
                    onClick={() => setShowDeleteConfirm(true)}
                  >
                    <Trash2 className="w-4 h-4" />
                  </Button>
                  <Button
                    className="flex-1"
                    onClick={handleSubmit}
                    disabled={isSubmitting}
                  >
                    {isSubmitting ? 'Saving...' : 'Save'}
                  </Button>
                </div>
              </TabsContent>
              
              <TabsContent value="stories" className="space-y-4 mt-4">
                {/* Current Stories */}
                <div>
                  <label className="text-sm font-medium mb-2 block">
                    Current Stories ({highlight?.stories?.length || 0})
                  </label>
                  {highlight?.stories && highlight.stories.length > 0 ? (
                    <div className="grid grid-cols-3 gap-2 max-h-32 overflow-y-auto">
                      {highlight.stories.map(hs => (
                        <div key={hs.id} className="relative aspect-square rounded-lg overflow-hidden group">
                          <img
                            src={hs.story.media_url}
                            alt="Story"
                            className="w-full h-full object-cover"
                          />
                          <button
                            onClick={() => handleRemoveStory(hs.story_id)}
                            className="absolute top-1 right-1 bg-destructive text-destructive-foreground rounded-full p-1 opacity-0 group-hover:opacity-100 transition-opacity"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-sm text-muted-foreground text-center py-2">
                      No stories in this highlight
                    </p>
                  )}
                </div>

                {/* Add More Stories */}
                <div>
                  <label className="text-sm font-medium mb-2 block">
                    Add Stories
                  </label>
                  {availableStories.length === 0 ? (
                    <p className="text-sm text-muted-foreground text-center py-4">
                      All your stories are already in this highlight.
                    </p>
                  ) : (
                    <div className="grid grid-cols-3 gap-2 max-h-48 overflow-y-auto">
                      {availableStories.map(story => {
                        const isSelected = storiesToAdd.includes(story.id);
                        
                        return (
                          <button
                            key={story.id}
                            onClick={() => toggleStoryToAdd(story.id)}
                            className={`relative aspect-square rounded-lg overflow-hidden border-2 transition-all ${
                              isSelected ? 'border-primary' : 'border-transparent'
                            }`}
                          >
                            <img
                              src={story.media_url}
                              alt="Story"
                              className="w-full h-full object-cover"
                            />
                            {isSelected && (
                              <div className="absolute inset-0 bg-primary/30 flex items-center justify-center">
                                <Check className="w-6 h-6 text-primary-foreground" />
                              </div>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Add Button */}
                {storiesToAdd.length > 0 && (
                  <Button
                    className="w-full"
                    onClick={handleAddStories}
                    disabled={isSubmitting}
                  >
                    <Plus className="w-4 h-4 mr-2" />
                    {isSubmitting ? 'Adding...' : `Add ${storiesToAdd.length} Story(s)`}
                  </Button>
                )}
              </TabsContent>
            </Tabs>
          ) : (
            <div className="space-y-4">
              {/* Cover Preview */}
              <div className="flex justify-center">
                <div className="w-20 h-20 rounded-full border-2 border-border overflow-hidden bg-muted">
                  {coverUrl ? (
                    <img
                      src={coverUrl}
                      alt="Cover"
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-muted-foreground text-xs">
                      No cover
                    </div>
                  )}
                </div>
              </div>

              {/* Name Input */}
              <div>
                <label className="text-sm font-medium mb-1 block">Name</label>
                <Input
                  value={name}
                  onChange={e => setName(e.target.value)}
                  placeholder="Highlight name"
                  maxLength={20}
                />
              </div>

              {/* Story Selection */}
              <div>
                <label className="text-sm font-medium mb-2 block">Select Stories</label>
                {userStories.length === 0 ? (
                  <p className="text-sm text-muted-foreground text-center py-4">
                    No stories available. Create a story first!
                  </p>
                ) : (
                  <div className="grid grid-cols-3 gap-2 max-h-48 overflow-y-auto">
                    {userStories.map(story => {
                      const isSelected = selectedStories.includes(story.id);
                      
                      return (
                        <button
                          key={story.id}
                          onClick={() => toggleStorySelection(story.id, story.media_url)}
                          className={`relative aspect-square rounded-lg overflow-hidden border-2 transition-all ${
                            isSelected ? 'border-primary' : 'border-transparent'
                          }`}
                        >
                          <img
                            src={story.media_url}
                            alt="Story"
                            className="w-full h-full object-cover"
                          />
                          {isSelected && (
                            <div className="absolute inset-0 bg-primary/30 flex items-center justify-center">
                              <Check className="w-6 h-6 text-primary-foreground" />
                            </div>
                          )}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Actions */}
              <div className="flex gap-2 pt-2">
                <Button
                  className="flex-1"
                  onClick={handleSubmit}
                  disabled={isSubmitting}
                >
                  {isSubmitting ? 'Creating...' : 'Create'}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>

      <AlertDialog open={showDeleteConfirm} onOpenChange={setShowDeleteConfirm}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete Highlight?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete "{highlight?.name}". This action cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={handleDelete} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Delete
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
};
