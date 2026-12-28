import React, { useState, useRef, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ChevronLeftIcon, ReelsIcon, GridIcon } from '@/components/icons/InstagramIcons';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/contexts/AuthContext';
import { api } from '@/integrations/api/client';
import { useToast } from '@/hooks/use-toast';
import { useQueryClient } from '@tanstack/react-query';
import { ImagePlus, MapPin, X, ChevronLeft, ChevronRight, Calendar, Radio, Music, Play, Pause, Search, Users } from 'lucide-react';
import { PhotoEditor, ImageEditState, DEFAULT_EDIT_STATE, getFilterStyle, getAdjustmentStyle } from '@/components/create/PhotoEditor';
import { cn } from '@/lib/utils';
import { useCurrentUserProfile } from '@/hooks/useProfile';
import { useScheduledPosts } from '@/hooks/useScheduledPosts';
import { ScheduleModal } from '@/components/scheduler/ScheduleModal';
import { useAudioLibrary, type AudioTrack } from '@/hooks/useAudioLibrary';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import CollabInviteDialog from '@/components/post/CollabInviteDialog';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { PageHeader } from '@/components/layout/PageHeader';

type CreateType = 'post' | 'reel' | 'story' | 'live';
type CreateStep = 'select' | 'edit' | 'details';

// Generate a thumbnail from a video file using canvas
const generateVideoThumbnail = (file: File): Promise<string> => {
  return new Promise((resolve, reject) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;

    const url = URL.createObjectURL(file);
    video.src = url;

    video.addEventListener('loadeddata', () => {
      // Seek to 1 second or 10% of duration
      video.currentTime = Math.min(1, video.duration * 0.1);
    });

    video.addEventListener('seeked', () => {
      const canvas = document.createElement('canvas');
      canvas.width = video.videoWidth || 720;
      canvas.height = video.videoHeight || 1280;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        URL.revokeObjectURL(url);
        reject(new Error('Canvas not supported'));
        return;
      }
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
      const thumbnail = canvas.toDataURL('image/jpeg', 0.7);
      URL.revokeObjectURL(url);
      resolve(thumbnail);
    });

    video.addEventListener('error', () => {
      URL.revokeObjectURL(url);
      reject(new Error('Failed to load video'));
    });
  });
};

// Bake image edits (filters, adjustments, rotation, flip) into a canvas and
// return a new File. Only CSS-filter-based effects bake — drawings, text,
// stickers, blur regions are preview-only for now (would require additional
// canvas compositing passes).
const bakeImageEdits = async (file: File, editState: ImageEditState): Promise<File> => {
  // Only bake if there are actual changes beyond crop (which already updates previewUrls)
  const hasFilterChanges = editState.filter !== 'normal';
  const hasAdjustmentChanges = 
    editState.adjustments.brightness !== 0 ||
    editState.adjustments.contrast !== 0 ||
    editState.adjustments.saturation !== 0 ||
    editState.adjustments.temperature !== 0 ||
    editState.adjustments.fade !== 0;
  const hasRotationChanges = editState.rotation !== 0;
  const hasFlipChanges = editState.flipH || editState.flipV;

  // No edits to bake — return original
  if (!hasFilterChanges && !hasAdjustmentChanges && !hasRotationChanges && !hasFlipChanges) {
    return file;
  }

  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    
    img.onload = () => {
      const canvas = document.createElement('canvas');
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        resolve(file); // Fallback to original if canvas unavailable
        return;
      }

      // Apply rotation and flip
      const rotation = (editState.rotation * Math.PI) / 180;
      const absRotation = Math.abs(rotation);
      const needsDimensionSwap = absRotation === Math.PI / 2 || absRotation === (3 * Math.PI) / 2;
      
      canvas.width = needsDimensionSwap ? img.height : img.width;
      canvas.height = needsDimensionSwap ? img.width : img.height;

      ctx.save();
      
      // Move to center, rotate, apply flip, then draw
      ctx.translate(canvas.width / 2, canvas.height / 2);
      ctx.rotate(rotation);
      
      if (editState.flipH || editState.flipV) {
        const scaleX = editState.flipH ? -1 : 1;
        const scaleY = editState.flipV ? -1 : 1;
        ctx.scale(scaleX, scaleY);
      }
      
      // Build CSS filter string
      const filterStyle = getFilterStyle(editState.filter);
      const adjustmentStyle = getAdjustmentStyle(editState.adjustments);
      const filterParts = [
        typeof filterStyle.filter === 'string' ? filterStyle.filter : '',
        typeof adjustmentStyle.filter === 'string' ? adjustmentStyle.filter : '',
      ].filter(Boolean);
      
      ctx.filter = filterParts.join(' ') || 'none';
      
      // Draw the image centered
      ctx.drawImage(
        img,
        -img.width / 2,
        -img.height / 2,
        img.width,
        img.height
      );
      
      ctx.restore();
      
      // Convert to blob and create new file
      canvas.toBlob(
        (blob) => {
          if (!blob) {
            resolve(file);
            return;
          }
          const fileName = file.name.replace(/\.(jpg|jpeg|png|webp)$/i, '') + '_edited.jpg';
          const editedFile = new File([blob], fileName, { type: 'image/jpeg' });
          resolve(editedFile);
        },
        'image/jpeg',
        0.92
      );
    };

    img.onerror = () => {
      resolve(file); // Fallback to original on load error
    };

    img.src = URL.createObjectURL(file);
  });
};

const Create = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [searchParams] = useSearchParams();
  const remixParentId = searchParams.get('remix');
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  const [selectedType, setSelectedType] = useState<CreateType>('post');
  const [step, setStep] = useState<CreateStep>('select');
  const [selectedImages, setSelectedImages] = useState<File[]>([]);
  const [previewUrls, setPreviewUrls] = useState<string[]>([]);
  const [caption, setCaption] = useState('');
  const [location, setLocation] = useState('');
  const [altText, setAltText] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showScheduleModal, setShowScheduleModal] = useState(false);

  // Collaborator invites (available after a post is published)
  const [collabOpen, setCollabOpen] = useState(false);
  const [createdPostId, setCreatedPostId] = useState<string | null>(null);

  // Reel audio library
  const [showAudioDialog, setShowAudioDialog] = useState(false);
  const [audioSearch, setAudioSearch] = useState('');
  const [selectedAudio, setSelectedAudio] = useState<AudioTrack | null>(null);
  const [previewingId, setPreviewingId] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  
  // Edit states for each image
  const [editStates, setEditStates] = useState<ImageEditState[]>([]);
  const [currentEditIndex, setCurrentEditIndex] = useState(0);

  // Profile and scheduling
  const { data: profile } = useCurrentUserProfile();
  const { createScheduledPost } = useScheduledPosts();
  const isBusinessAccount = profile?.account_type === 'business';

  // Audio library (debounced-ish: re-fetches when search changes)
  const { data: audioTracks = [] } = useAudioLibrary(audioSearch);

  const isReelCreation = selectedImages.length > 0 && selectedImages.every(f => f.type.startsWith('video/'));

  const togglePreview = (track: AudioTrack) => {
    if (!audioRef.current) return;
    if (previewingId === track.id) {
      audioRef.current.pause();
      setPreviewingId(null);
      return;
    }
    audioRef.current.src = track.audio_url;
    audioRef.current.play().catch(() => {});
    setPreviewingId(track.id);
  };

  const selectAudio = (track: AudioTrack) => {
    setSelectedAudio(track);
    setShowAudioDialog(false);
    if (audioRef.current) {
      audioRef.current.pause();
      setPreviewingId(null);
    }
  };

  // Remix flow: /create?remix={id} pre-selects the reel type, fetches the
  // parent creator for attribution, and stamps remix_parent_id on publish.
  const [remixParentUsername, setRemixParentUsername] = useState<string | null>(null);
  useEffect(() => {
    if (!remixParentId) return;
    setSelectedType('reel');
    let cancelled = false;
    (async () => {
      // Two plain queries — the api client shim does not support the
      // embedded-resource select syntax (`profiles:user_id (username)`).
      const { data: reel } = await api
        .from('reels')
        .select('user_id')
        .eq('id', remixParentId)
        .maybeSingle();
      if (cancelled || !reel) return;
      const { data: profile } = await api
        .from('profiles')
        .select('user_id, username')
        .eq('user_id', reel.user_id)
        .maybeSingle();
      if (cancelled) return;
      const username = (profile as { username?: string } | null)?.username;
      if (username) setRemixParentUsername(username);
    })();
    return () => {
      cancelled = true;
    };
  }, [remixParentId]);

  const types = [
    { id: 'post' as const, label: 'POST', icon: GridIcon },
    { id: 'reel' as const, label: 'REEL', icon: ReelsIcon },
    { id: 'story' as const, label: 'STORY', icon: null },
    { id: 'live' as const, label: 'LIVE', icon: null },
  ];

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []);
    if (files.length === 0) return;

    const validFiles = files.filter(file => file.type.startsWith('image/') || file.type.startsWith('video/'));
    if (validFiles.length + selectedImages.length > 10) {
      toast({
        title: 'Too many files',
        description: 'You can only select up to 10 files.',
        variant: 'destructive',
      });
      return;
    }

    setSelectedImages(prev => [...prev, ...validFiles]);
    
    // Initialize edit states for new images
    setEditStates(prev => [...prev, ...validFiles.map(() => DEFAULT_EDIT_STATE)]);
    
    // Create preview URLs
    validFiles.forEach(file => {
      const reader = new FileReader();
      reader.onloadend = () => {
        setPreviewUrls(prev => [...prev, reader.result as string]);
      };
      reader.readAsDataURL(file);
    });
  };

  const removeImage = (index: number) => {
    setSelectedImages(prev => prev.filter((_, i) => i !== index));
    setPreviewUrls(prev => prev.filter((_, i) => i !== index));
    setEditStates(prev => prev.filter((_, i) => i !== index));
    if (currentEditIndex >= previewUrls.length - 1 && currentEditIndex > 0) {
      setCurrentEditIndex(currentEditIndex - 1);
    }
  };

  const handleNext = () => {
    if (selectedImages.length === 0) {
      toast({
        title: 'No files selected',
        description: 'Please select at least one image or video.',
        variant: 'destructive',
      });
      return;
    }
    if (step === 'select') {
      setStep('edit');
    } else if (step === 'edit') {
      setStep('details');
    }
  };

  const handleBack = () => {
    if (step === 'details') {
      setStep('edit');
    } else if (step === 'edit') {
      setStep('select');
    } else {
      navigate(-1);
    }
  };

  const getHeaderTitle = () => {
    switch (step) {
      case 'select': return 'New post';
      case 'edit': return 'Edit';
      case 'details': return 'New post';
    }
  };

  const getNextButtonText = () => {
    switch (step) {
      case 'select': return 'Next';
      case 'edit': return 'Next';
      case 'details': return isSubmitting ? 'Sharing...' : 'Share';
    }
  };

  const getCombinedStyle = (editState: ImageEditState): React.CSSProperties => {
    const filterStyle = getFilterStyle(editState.filter);
    const adjustmentStyle = getAdjustmentStyle(editState.adjustments);
    
    const transforms: string[] = [];
    if (editState.rotation !== 0) {
      transforms.push(`rotate(${editState.rotation}deg)`);
    }
    if (editState.flipH) {
      transforms.push('scaleX(-1)');
    }
    if (editState.flipV) {
      transforms.push('scaleY(-1)');
    }

    const combinedFilter = [filterStyle.filter, adjustmentStyle.filter]
      .filter(Boolean)
      .join(' ');

    return {
      filter: combinedFilter || undefined,
      transform: transforms.length > 0 ? transforms.join(' ') : undefined,
    };
  };

  const handleShare = async () => {
    if (!user) return;

    // ---- STORY publishing ----
    if (selectedType === 'story') {
      const file = selectedImages[0];
      if (!file) {
        toast({
          title: 'No media selected',
          description: 'Please select a photo or video for your story.',
          variant: 'destructive',
        });
        return;
      }
      setIsSubmitting(true);
      try {
        const fileExt = file.name.split('.').pop();
        const fileName = `${user.id}/${Date.now()}.${fileExt}`;
        const mediaType = file.type.startsWith('video') ? 'video' : 'image';

        const { error: uploadError } = await api.storage
          .from('stories')
          .upload(fileName, file);
        if (uploadError) {
          throw new Error(uploadError.message || 'Story upload failed.');
        }

        const { data: { publicUrl } } = api.storage
          .from('stories')
          .getPublicUrl(fileName);

        const { error: insertError } = await api
          .from('stories')
          .insert({
            user_id: user.id,
            media_url: publicUrl,
            media_type: mediaType,
            duration: mediaType === 'video' ? 15 : 5,
          });
        if (insertError) throw insertError;

        queryClient.invalidateQueries({ queryKey: ['stories'] });
        toast({
          title: 'Story posted!',
          description: 'Your story will be visible for 24 hours.',
        });
        navigate('/');
      } catch (error) {
        console.error('Error creating story:', error);
        toast({
          title: 'Error',
          description: error.message || 'Failed to post story.',
          variant: 'destructive',
        });
      } finally {
        setIsSubmitting(false);
      }
      return;
    }

    setIsSubmitting(true);

    try {
      // Check if any files are videos
      const videoFiles = selectedImages.filter(f => f.type.startsWith('video/'));
      const imageFiles = selectedImages.filter(f => f.type.startsWith('image/'));

      // If all files are videos, create reels
      if (videoFiles.length > 0 && imageFiles.length === 0) {
        for (const file of videoFiles) {
          const fileExt = file.name.split('.').pop();
          const reelId = crypto.randomUUID();
          const fileName = `${user.id}/${reelId}.${fileExt}`;

          // Upload video
          const { error: uploadError } = await api.storage
            .from('reels')
            .upload(fileName, file);

          if (uploadError) {
            // Never publish base64 data-URLs — abort with a clear error.
            throw new Error(
              uploadError.message || 'Video upload failed. Please try again.'
            );
          }
          const videoUrl = api.storage.from('reels').getPublicUrl(fileName).data.publicUrl;

          // Generate thumbnail from video
          let thumbnailUrl: string | null = null;
          try {
            thumbnailUrl = await generateVideoThumbnail(file);
          } catch (e) {
            console.error('Thumbnail generation failed:', e);
          }

          // Create reel entry
          const { error: reelError } = await api
            .from('reels')
            .insert({
              id: reelId,
              user_id: user.id,
              video_url: videoUrl,
              thumbnail_url: thumbnailUrl,
              caption,
              status: 'published',
              audio_track_id: selectedAudio?.id ?? null,
              audio_name: selectedAudio?.title ?? null,
              audio_artist: selectedAudio?.artist ?? null,
              // Remix attribution when arriving from /create?remix={id}
              ...(remixParentId ? { remix_parent_id: remixParentId } : {}),
            });

          if (reelError) throw reelError;
        }

        queryClient.invalidateQueries({ queryKey: ['reels'] });
        queryClient.invalidateQueries({ queryKey: ['profile'] });

        toast({ title: 'Reel shared!', description: 'Your reel has been posted.' });
        navigate('/reels');
        return;
      }

      // Mixed content or images only — create a post
      // Create the post first
      const { data: post, error: postError } = await api
        .from('posts')
        .insert({
          user_id: user.id,
          caption,
          location: location || null,
          alt_text: altText.trim() || null,
          status: 'published',
        })
        .select()
        .single();

      if (postError) throw postError;

      // Upload images and create post_images entries
      // Track original index in selectedImages to map to editStates
      let imageIndex = 0;
      for (let i = 0; i < selectedImages.length; i++) {
        const file = selectedImages[i];
        if (!file.type.startsWith('image/')) {
          imageIndex++;
          continue;
        }

        // Bake edits (filters, adjustments, rotation, flip) before upload
        const editState = editStates[i];
        const fileToUpload = editState ? await bakeImageEdits(file, editState) : file;

        const fileExt = fileToUpload.name.split('.').pop();
        const fileName = `${user.id}/${post.id}/${imageIndex}.${fileExt}`;

        // Upload to storage
        const { error: uploadError } = await api.storage
          .from('post-images')
          .upload(fileName, fileToUpload);

        if (uploadError) {
          // Never publish base64 data-URLs — clean up and abort.
          console.error('Upload error:', uploadError);
          await api.from('posts').delete().eq('id', post.id);
          throw new Error(
            uploadError.message || 'Image upload failed. Your post was not shared.'
          );
        }

        // Get public URL
        const { data: { publicUrl } } = api.storage
          .from('post-images')
          .getPublicUrl(fileName);

        await api
          .from('post_images')
          .insert({
            post_id: post.id,
            image_url: publicUrl,
            position: imageIndex,
          });

        imageIndex++;
      }

      // Invalidate queries
      queryClient.invalidateQueries({ queryKey: ['posts'] });
      queryClient.invalidateQueries({ queryKey: ['profile'] });

      toast({
        title: 'Posted!',
        description: 'Your post has been shared.',
      });

      // Offer collaborator invites before leaving the create flow
      setCreatedPostId(post.id);
      setCollabOpen(true);
    } catch (error) {
      console.error('Error creating post:', error);
      toast({
        title: 'Error',
        description: error.message || 'Failed to create post.',
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSaveDraft = async () => {
    if (!user) return;

    setIsSubmitting(true);
    try {
      const { data: post, error: postError } = await api
        .from('posts')
        .insert({
          user_id: user.id,
          caption,
          location: location || null,
          status: 'draft',
        })
        .select()
        .single();

      if (postError) throw postError;

      // Save images
      for (let i = 0; i < selectedImages.length; i++) {
        const file = selectedImages[i];
        const fileExt = file.name.split('.').pop();
        const fileName = `${user.id}/${post.id}/${i}.${fileExt}`;

        const { error: uploadError } = await api.storage
          .from('post-images')
          .upload(fileName, file);

        const imageUrl = uploadError
          ? previewUrls[i]
          : api.storage.from('post-images').getPublicUrl(fileName).data.publicUrl;

        await api
          .from('post_images')
          .insert({ post_id: post.id, image_url: imageUrl, position: i });
      }

      queryClient.invalidateQueries({ queryKey: ['drafts'] });
      toast({ title: 'Saved as draft' });
      navigate('/');
    } catch (error) {
      toast({
        title: 'Error',
        description: error.message || 'Failed to save draft.',
        variant: 'destructive',
      });
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSchedule = async (scheduledFor: Date) => {
    if (!user || previewUrls.length === 0) return;
    
    setIsSubmitting(true);
    
    try {
      await createScheduledPost.mutateAsync({
        post_type: selectedType === 'reel' ? 'reel' : 'post',
        caption,
        location: location || undefined,
        media_urls: previewUrls,
        scheduled_for: scheduledFor.toISOString(),
      });
      
      setShowScheduleModal(false);
      navigate('/');
    } catch (error) {
      console.error('Error scheduling post:', error);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleHeaderAction = () => {
    if (step === 'details') {
      handleShare();
    } else {
      handleNext();
    }
  };

  const currentEditState = editStates[currentEditIndex] || DEFAULT_EDIT_STATE;

  return (
    <div className="min-h-screen bg-background flex flex-col pb-16">
      <PageHeader
        title={getHeaderTitle()}
        back={step !== 'select'}
        onBack={handleBack}
        action={
          <>
            {step === 'details' && (
              <Button
                variant="ghost"
                className="p-0 font-semibold text-muted-foreground hover:text-foreground"
                disabled={selectedImages.length === 0 || isSubmitting}
                onClick={handleSaveDraft}
              >
                Save draft
              </Button>
            )}
            <Button
              variant="ghost"
              className="p-0 font-semibold text-primary hover:text-primary/80"
              disabled={selectedImages.length === 0 || isSubmitting}
              onClick={handleHeaderAction}
            >
              {getNextButtonText()}
            </Button>
          </>
        }
      />

      {step === 'select' && (
        <>
          {/* Preview area */}
          <div className="aspect-square bg-muted relative">
            {previewUrls.length > 0 ? (
              <img
                src={previewUrls[0]}
                alt="Preview"
                className="w-full h-full object-cover"
                style={editStates[0] ? getCombinedStyle(editStates[0]) : undefined}
              />
            ) : (
              <button 
                onClick={() => fileInputRef.current?.click()}
                className="w-full h-full flex flex-col items-center justify-center text-muted-foreground gap-4"
              >
                <ImagePlus className="w-16 h-16" />
                <span className="text-lg">Select photos or videos</span>
              </button>
            )}

            {previewUrls.length > 1 && (
              <div className="absolute bottom-4 right-4 bg-foreground/80 text-background px-3 py-1 rounded-full text-sm font-medium">
                {previewUrls.length}/10
              </div>
            )}
          </div>

          {/* Type selector */}
          <div className="flex border-b border-border">
            {types.map(({ id, label }) => (
              <button
                key={id}
                onClick={() => {
                  if (id === 'live') {
                    navigate('/live/new');
                    return;
                  }
                  setSelectedType(id);
                }}
                className={cn(
                  "flex-1 py-3 text-sm font-semibold transition-colors",
                  selectedType === id
                    ? "text-foreground border-b-2 border-foreground"
                    : "text-muted-foreground"
                )}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Gallery section */}
          <div className="flex items-center justify-between px-4 py-3 border-b border-border">
            <span className="font-semibold">Gallery</span>
            <button 
              onClick={() => fileInputRef.current?.click()}
              className="flex items-center gap-2 text-primary font-semibold text-sm"
            >
              <ImagePlus className="w-5 h-5" />
              Add Photos
            </button>
          </div>

          {/* Selected images grid */}
          {previewUrls.length > 0 && (
            <div className="grid grid-cols-4 gap-1 p-1">
              {previewUrls.map((url, index) => (
                <div key={index} className="aspect-square relative group">
                  <img
                    src={url}
                    alt={`Selected ${index + 1}`}
                    className="w-full h-full object-cover rounded"
                    style={editStates[index] ? getCombinedStyle(editStates[index]) : undefined}
                  />
                  <button
                    onClick={() => removeImage(index)}
                    className="absolute top-1 right-1 w-6 h-6 bg-foreground/80 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                  >
                    <X className="w-4 h-4 text-background" />
                  </button>
                  {index === 0 && previewUrls.length > 1 && (
                    <div className="absolute bottom-1 left-1 bg-foreground/80 text-background px-2 py-0.5 rounded text-xs">
                      Cover
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,video/*"
            multiple
            onChange={handleFileSelect}
            className="hidden"
          />
        </>
      )}

      {step === 'edit' && previewUrls.length > 0 && (
        <div className="flex-1 flex flex-col">
          {/* Image selector for multiple images */}
          {previewUrls.length > 1 && (
            <div className="flex items-center justify-center gap-2 py-2 border-b border-border bg-muted/50">
              <button
                onClick={() => setCurrentEditIndex(Math.max(0, currentEditIndex - 1))}
                disabled={currentEditIndex === 0}
                className="p-1 disabled:opacity-30"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
              <div className="flex gap-1.5">
                {previewUrls.map((_, index) => (
                  <button
                    key={index}
                    onClick={() => setCurrentEditIndex(index)}
                    className={cn(
                      "w-2 h-2 rounded-full transition-colors",
                      index === currentEditIndex ? "bg-primary" : "bg-muted-foreground/30"
                    )}
                  />
                ))}
              </div>
              <button
                onClick={() => setCurrentEditIndex(Math.min(previewUrls.length - 1, currentEditIndex + 1))}
                disabled={currentEditIndex === previewUrls.length - 1}
                className="p-1 disabled:opacity-30"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
              <span className="text-xs text-muted-foreground ml-2">
                {currentEditIndex + 1} / {previewUrls.length}
              </span>
            </div>
          )}
          
          <PhotoEditor
            imageUrl={previewUrls[currentEditIndex]}
            editState={currentEditState}
            onEditStateChange={(newState) => {
              const newEditStates = [...editStates];
              newEditStates[currentEditIndex] = newState;
              setEditStates(newEditStates);
            }}
            onImageCropped={(croppedUrl) => {
              const newPreviewUrls = [...previewUrls];
              newPreviewUrls[currentEditIndex] = croppedUrl;
              setPreviewUrls(newPreviewUrls);
            }}
          />
        </div>
      )}

      {step === 'details' && (
        /* Details step */
        <div className="flex-1 p-4 space-y-4">
          {/* Image preview strip */}
          <div className="flex gap-2 overflow-x-auto pb-2">
            {previewUrls.map((url, index) => (
              <img
                key={index}
                src={url}
                alt={`Preview ${index + 1}`}
                className="w-16 h-16 object-cover rounded flex-shrink-0"
                style={editStates[index] ? getCombinedStyle(editStates[index]) : undefined}
              />
            ))}
          </div>

          {/* Caption */}
          <div className="space-y-2">
            {remixParentId && (
              <p className="text-xs text-muted-foreground">
                Remixing{remixParentUsername ? ` @${remixParentUsername}` : ''} — your reel will be credited to the original creator.
              </p>
            )}
            <Textarea
              placeholder="Write a caption..."
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              rows={4}
              className="resize-none"
            />
            <div className="text-right text-xs text-muted-foreground">
              {caption.length}/2,200
            </div>
          </div>

          {/* Location */}
          <div className="flex items-center gap-3 py-3 border-y border-border">
            <MapPin className="w-5 h-5 text-muted-foreground" />
            <Input
              placeholder="Add location"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              className="border-0 p-0 h-auto focus-visible:ring-0"
            />
          </div>

          {/* Alt text (accessibility) */}
          <div className="py-3 border-b border-border space-y-2">
            <div className="flex items-center justify-between">
              <label htmlFor="alt-text" className="text-sm font-medium">
                Alt text
              </label>
              {altText.trim() && (
                <span className="text-[10px] text-muted-foreground">
                  A short description will be shown to people using screen readers.
                </span>
              )}
            </div>
            <Textarea
              id="alt-text"
              placeholder="Describe this photo for people with visual impairments..."
              value={altText}
              onChange={(e) => setAltText(e.target.value)}
              rows={2}
              maxLength={500}
              className="resize-none text-sm"
            />
            <div className="text-right text-xs text-muted-foreground">
              {altText.length}/500
            </div>
          </div>

          {/* Audio (reels only) */}
          {isReelCreation && (
            <div className="flex items-center gap-3 py-3 border-b border-border">
              <Music className="w-5 h-5 text-muted-foreground" />
              <button
                onClick={() => setShowAudioDialog(true)}
                className="flex-1 text-left text-sm"
              >
                {selectedAudio ? (
                  <span className="font-medium">
                    {selectedAudio.title} · {selectedAudio.artist}
                  </span>
                ) : (
                  <span className="text-muted-foreground">Browse audio</span>
                )}
              </button>
              {selectedAudio && (
                <button
                  onClick={() => setSelectedAudio(null)}
                  className="text-muted-foreground hover:text-foreground"
                  aria-label="Remove audio"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>
          )}

          {/* Schedule option for business accounts */}
          {isBusinessAccount && (
            <button
              onClick={() => setShowScheduleModal(true)}
              className="flex items-center gap-3 py-3 w-full text-left hover:bg-muted/50 rounded-lg transition-colors"
            >
              <Calendar className="w-5 h-5 text-primary" />
              <span className="text-primary font-medium">Schedule for later</span>
            </button>
          )}

          {/* Collaborator invites (post mode only) */}
          {selectedType === 'post' && (
            <Tooltip>
              <TooltipTrigger asChild>
                <span className="block w-full">
                  <button
                    onClick={() => setCollabOpen(true)}
                    disabled={!createdPostId}
                    className="flex items-center gap-3 py-3 w-full text-left hover:bg-muted/50 rounded-lg transition-colors disabled:opacity-50"
                  >
                    <Users className="w-5 h-5 text-primary" />
                    <span className="text-primary font-medium">
                      {createdPostId ? 'Invite collaborators' : 'Available after publishing'}
                    </span>
                  </button>
                </span>
              </TooltipTrigger>
              {!createdPostId && (
                <TooltipContent>Available after publishing</TooltipContent>
              )}
            </Tooltip>
          )}
        </div>
      )}

      {/* Schedule Modal */}
      <ScheduleModal
        open={showScheduleModal}
        onOpenChange={setShowScheduleModal}
        onSchedule={handleSchedule}
        isSubmitting={isSubmitting}
      />

      {/* Audio library browser */}
      <Dialog open={showAudioDialog} onOpenChange={setShowAudioDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Browse audio</DialogTitle>
          </DialogHeader>
          <div className="relative mb-3">
            <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <Input
              placeholder="Search by name or artist"
              value={audioSearch}
              onChange={(e) => setAudioSearch(e.target.value)}
              className="pl-9"
            />
          </div>
          <div className="max-h-[50vh] overflow-y-auto space-y-1">
            {audioTracks.length === 0 && (
              <p className="text-center text-sm text-muted-foreground py-8">
                {audioSearch ? 'No tracks found.' : 'No audio tracks available.'}
              </p>
            )}
            {audioTracks.map((track) => (
              <div
                key={track.id}
                className="flex items-center gap-3 p-2 rounded-lg hover:bg-muted/60"
              >
                <button
                  onClick={() => togglePreview(track)}
                  className="w-9 h-9 rounded-full bg-primary text-primary-foreground flex items-center justify-center shrink-0"
                  aria-label={previewingId === track.id ? 'Pause preview' : 'Play preview'}
                >
                  {previewingId === track.id ? (
                    <Pause className="w-4 h-4" />
                  ) : (
                    <Play className="w-4 h-4" />
                  )}
                </button>
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium truncate">{track.title}</div>
                  <div className="text-xs text-muted-foreground truncate">
                    {track.artist} · {Number(track.usage_count ?? 0).toLocaleString()} uses
                  </div>
                </div>
                <Button
                  size="sm"
                  variant={selectedAudio?.id === track.id ? 'default' : 'outline'}
                  onClick={() => selectAudio(track)}
                >
                  {selectedAudio?.id === track.id ? 'Selected' : 'Select'}
                </Button>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>

      {/* Collaborator invite dialog (post mode) */}
      <CollabInviteDialog
        postId={createdPostId}
        open={collabOpen}
        onOpenChange={(o) => {
          setCollabOpen(o);
          // Navigate home only when closing after a successful publish
          if (!o && createdPostId && !isSubmitting) navigate('/');
        }}
      />

      {/* Hidden audio element for previews */}
      <audio
        ref={audioRef}
        onEnded={() => setPreviewingId(null)}
        className="hidden"
      />
    </div>
  );
};

export default Create;
