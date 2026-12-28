import React, { useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Avatar } from '@/components/ui/UserAvatar';
import { VerifiedBadge } from '@/components/icons/InstagramIcons';
import { useSearchProfiles, Profile } from '@/hooks/useProfile';
import { useDebounce } from '@/hooks/useDebounce';
import { useCreateGroupChat } from '@/hooks/useGroupChat';
import { Search, X, Check, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';

interface NewMessageModalProps {
  open: boolean;
  onClose: () => void;
  onSelectUser: (userId: string) => void;
  onSelectGroup?: (conversationId: string) => void;
}

const NewMessageModal: React.FC<NewMessageModalProps> = ({ open, onClose, onSelectUser, onSelectGroup }) => {
  const [search, setSearch] = useState('');
  const [selectedUsers, setSelectedUsers] = useState<Profile[]>([]);
  const [groupTitle, setGroupTitle] = useState('');
  const [showGroupName, setShowGroupName] = useState(false);
  const debouncedSearch = useDebounce(search, 300);
  const { data: profiles = [], isLoading } = useSearchProfiles(debouncedSearch);
  const createGroup = useCreateGroupChat();

  const handleSelect = (profile: Profile) => {
    if (selectedUsers.find(u => u.user_id === profile.user_id)) {
      setSelectedUsers(prev => prev.filter(u => u.user_id !== profile.user_id));
    } else {
      setSelectedUsers(prev => [...prev, profile]);
      if (selectedUsers.length >= 1) {
        setShowGroupName(true);
      }
    }
  };

  const handleSend = async () => {
    if (selectedUsers.length === 1) {
      onSelectUser(selectedUsers[0].user_id);
    } else if (selectedUsers.length > 1 && onSelectGroup) {
      const title = groupTitle || selectedUsers.map(u => u.username).join(', ');
      const result = await createGroup.mutateAsync({
        title,
        participantIds: selectedUsers.map(u => u.user_id),
      });
      onSelectGroup(result.id);
    }
    handleClose();
  };

  const handleClose = () => {
    setSearch('');
    setSelectedUsers([]);
    setGroupTitle('');
    setShowGroupName(false);
    onClose();
  };

  const isSelected = (userId: string) => selectedUsers.some(u => u.user_id === userId);

  return (
    <Dialog open={open} onOpenChange={(open) => !open && handleClose()}>
      <DialogContent className="sm:max-w-md p-0 animate-scale-in">
        <DialogHeader className="p-4 border-b border-border">
          <div className="flex items-center justify-between">
            <button onClick={handleClose}>
              <X className="w-5 h-5" />
            </button>
            <DialogTitle className="text-base font-semibold">New message</DialogTitle>
            <button
              onClick={handleSend}
              disabled={selectedUsers.length === 0 || createGroup.isPending}
              className="text-primary font-semibold text-sm disabled:opacity-50 active:scale-[0.97] transition-transform duration-100"
            >
              {createGroup.isPending ? 'Creating...' : 'Send'}
            </button>
          </div>
        </DialogHeader>

        {/* Selected users chips */}
        {selectedUsers.length > 0 && (
          <div className="px-4 py-2 border-b border-border flex flex-wrap gap-2">
            {selectedUsers.map(user => (
              <div key={user.user_id} className="flex items-center gap-1 bg-secondary rounded-full pl-1 pr-2 py-1">
                <Avatar src={user.avatar_url || undefined} alt={user.username} size="xs" />
                <span className="text-xs font-semibold">{user.username}</span>
                <button onClick={() => handleSelect(user)}>
                  <X className="w-3 h-3 text-muted-foreground" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Group name input (shown when 2+ users selected) */}
        {showGroupName && (
          <div className="px-4 py-2 border-b border-border">
            <Input
              value={groupTitle}
              onChange={(e) => setGroupTitle(e.target.value)}
              placeholder="Group name (optional)"
              className="bg-secondary border-0"
            />
          </div>
        )}

        <div className="p-4 border-b border-border">
          <div className="flex items-center gap-2">
            <span className="font-semibold">To:</span>
            <div className="relative flex-1">
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search..."
                className="w-full bg-transparent text-sm focus:outline-none transition-colors duration-200"
                autoFocus
              />
            </div>
          </div>
        </div>

        <div className="max-h-80 overflow-y-auto">
          {isLoading ? (
            <div className="flex justify-center py-8">
              <div className="animate-spin rounded-full h-6 w-6 border-b-2 border-primary" />
            </div>
          ) : profiles.length > 0 ? (
            profiles.map((profile) => (
              <button
                key={profile.id}
                onClick={() => handleSelect(profile)}
                className="w-full px-4 py-3 flex items-center gap-3 hover:bg-muted/50 transition-colors duration-150"
              >
                <div className="relative">
                  <Avatar
                    src={profile.avatar_url || undefined}
                    alt={profile.username}
                    size="md"
                  />
                  {isSelected(profile.user_id) && (
                    <div className="absolute -bottom-1 -right-1 w-5 h-5 bg-primary rounded-full flex items-center justify-center animate-scale-in">
                      <Check className="w-3 h-3 text-primary-foreground" />
                    </div>
                  )}
                </div>
                <div className="text-left flex-1">
                  <div className="flex items-center gap-1">
                    <span className="font-semibold text-sm">{profile.username}</span>
                    {profile.is_verified && <VerifiedBadge className="w-3 h-3" />}
                  </div>
                  <span className="text-sm text-muted-foreground">{profile.display_name}</span>
                </div>
              </button>
            ))
          ) : search ? (
            <div className="py-8 text-center text-muted-foreground">
              No accounts found.
            </div>
          ) : (
            <div className="py-8 text-center text-muted-foreground">
              Search for people to message
            </div>
          )}
        </div>

        {selectedUsers.length >= 2 && (
          <div className="p-3 border-t border-border flex items-center gap-2 text-xs text-muted-foreground">
            <Users className="w-4 h-4" />
            <span>Creating a group chat with {selectedUsers.length} people</span>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default NewMessageModal;
