import React, { useRef, useState } from 'react';
import { X, Camera, ImagePlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useStories } from '@/hooks/useStories';

interface StoryUploadProps {
  isOpen: boolean;
  onClose: () => void;
}

export const StoryUpload: React.FC<StoryUploadProps> = ({ isOpen, onClose }) => {
  const { uploadStory, isUploading } = useStories();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<string | null>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    // Validate file type
    if (!file.type.startsWith('image/') && !file.type.startsWith('video/')) {
      return;
    }

    setSelectedFile(file);
    
    // Create preview
    const reader = new FileReader();
    reader.onloadend = () => {
      setPreview(reader.result as string);
    };
    reader.readAsDataURL(file);
  };

  const handleShare = async () => {
    if (!selectedFile) return;
    
    await uploadStory(selectedFile);
    handleClose();
  };

  const handleClose = () => {
    setPreview(null);
    setSelectedFile(null);
    onClose();
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[100] bg-black flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 bg-black/80">
        <button onClick={handleClose} className="text-white">
          <X className="w-6 h-6" />
        </button>
        <span className="text-white font-semibold">New Story</span>
        {preview && (
          <Button
            onClick={handleShare}
            disabled={isUploading}
            className="bg-[#0095f6] hover:bg-[#1877f2] text-white px-4 py-1 h-8"
          >
            {isUploading ? 'Sharing...' : 'Share'}
          </Button>
        )}
        {!preview && <div className="w-16" />}
      </div>

      {/* Content */}
      <div className="flex-1 flex items-center justify-center">
        {preview ? (
          <div className="relative w-full h-full">
            {selectedFile?.type.startsWith('video/') ? (
              <video
                src={preview}
                className="w-full h-full object-contain"
                autoPlay
                loop
                muted
                playsInline
              />
            ) : (
              <img
                src={preview}
                alt="Preview"
                className="w-full h-full object-contain"
              />
            )}
          </div>
        ) : (
          <div className="flex flex-col items-center gap-6">
            <button
              onClick={() => fileInputRef.current?.click()}
              className="w-24 h-24 rounded-full bg-white/10 flex items-center justify-center text-white"
            >
              <ImagePlus className="w-10 h-10" />
            </button>
            <p className="text-white text-lg">Add to your story</p>
            <p className="text-white/50 text-sm text-center px-8">
              Share a photo or video that will disappear after 24 hours.
            </p>
          </div>
        )}
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,video/*"
        onChange={handleFileSelect}
        className="hidden"
      />
    </div>
  );
};
