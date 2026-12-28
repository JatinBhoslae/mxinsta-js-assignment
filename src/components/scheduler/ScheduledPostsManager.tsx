import React from 'react';
import { format, isPast } from 'date-fns';
import { Calendar, Clock, MoreHorizontal, Trash2, XCircle, Image, Film } from 'lucide-react';
import { useScheduledPosts, ScheduledPost } from '@/hooks/useScheduledPosts';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ScrollArea } from '@/components/ui/scroll-area';
import { cn } from '@/lib/utils';

interface ScheduledPostsManagerProps {
  defaultTab?: 'scheduled' | 'published' | 'cancelled';
}

export const ScheduledPostsManager = ({ defaultTab = 'scheduled' }: ScheduledPostsManagerProps) => {
  const {
    pendingPosts,
    publishedPosts,
    cancelledPosts,
    isLoading,
    cancelScheduledPost,
    deleteScheduledPost,
  } = useScheduledPosts();

  if (isLoading) {
    return (
      <div className="flex items-center justify-center py-8">
        <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="text-lg font-semibold flex items-center gap-2">
          <Calendar className="h-5 w-5" />
          Content Calendar
        </h3>
        <Badge variant="secondary">
          {pendingPosts.length} scheduled
        </Badge>
      </div>

      <Tabs defaultValue={defaultTab} className="w-full">
        <TabsList className="grid w-full grid-cols-3">
          <TabsTrigger value="scheduled">
            Scheduled ({pendingPosts.length})
          </TabsTrigger>
          <TabsTrigger value="published">
            Published ({publishedPosts.length})
          </TabsTrigger>
          <TabsTrigger value="cancelled">
            Cancelled ({cancelledPosts.length})
          </TabsTrigger>
        </TabsList>

        <TabsContent value="scheduled" className="mt-4">
          <ScheduledPostsList
            posts={pendingPosts}
            onCancel={(id) => cancelScheduledPost.mutate(id)}
            onDelete={(id) => deleteScheduledPost.mutate(id)}
            showActions
          />
        </TabsContent>

        <TabsContent value="published" className="mt-4">
          <ScheduledPostsList
            posts={publishedPosts}
            onDelete={(id) => deleteScheduledPost.mutate(id)}
          />
        </TabsContent>

        <TabsContent value="cancelled" className="mt-4">
          <ScheduledPostsList
            posts={cancelledPosts}
            onDelete={(id) => deleteScheduledPost.mutate(id)}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
};

interface ScheduledPostsListProps {
  posts: ScheduledPost[];
  onCancel?: (id: string) => void;
  onDelete: (id: string) => void;
  showActions?: boolean;
}

const ScheduledPostsList = ({
  posts,
  onCancel,
  onDelete,
  showActions,
}: ScheduledPostsListProps) => {
  if (posts.length === 0) {
    return (
      <div className="text-center py-8 text-muted-foreground">
        <Calendar className="h-12 w-12 mx-auto mb-3 opacity-50" />
        <p>No posts in this category</p>
      </div>
    );
  }

  return (
    <ScrollArea className="h-[400px]">
      <div className="space-y-3 pr-4">
        {posts.map((post) => (
          <ScheduledPostCard
            key={post.id}
            post={post}
            onCancel={onCancel}
            onDelete={onDelete}
            showActions={showActions}
          />
        ))}
      </div>
    </ScrollArea>
  );
};

interface ScheduledPostCardProps {
  post: ScheduledPost;
  onCancel?: (id: string) => void;
  onDelete: (id: string) => void;
  showActions?: boolean;
}

const ScheduledPostCard = ({
  post,
  onCancel,
  onDelete,
  showActions,
}: ScheduledPostCardProps) => {
  const scheduledDate = new Date(post.scheduled_for);
  const isOverdue = isPast(scheduledDate) && post.status === 'scheduled';

  const statusColors = {
    scheduled: 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200',
    published: 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200',
    failed: 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200',
    cancelled: 'bg-muted text-muted-foreground',
  };

  return (
    <div className={cn(
      "flex gap-3 p-3 rounded-lg border transition-colors",
      isOverdue && "border-destructive bg-destructive/5"
    )}>
      {/* Thumbnail */}
      <div className="w-16 h-16 rounded-md overflow-hidden bg-muted flex-shrink-0">
        {post.media_urls[0] ? (
          <img
            src={post.media_urls[0]}
            alt=""
            className="w-full h-full object-cover"
          />
        ) : (
          <div className="w-full h-full flex items-center justify-center">
            {post.post_type === 'reel' ? (
              <Film className="h-6 w-6 text-muted-foreground" />
            ) : (
              <Image className="h-6 w-6 text-muted-foreground" />
            )}
          </div>
        )}
      </div>

      {/* Content */}
      <div className="flex-1 min-w-0">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="text-xs capitalize">
              {post.post_type}
            </Badge>
            <Badge className={cn("text-xs", statusColors[post.status])}>
              {post.status}
            </Badge>
          </div>
          
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button variant="ghost" size="icon" className="h-8 w-8">
                <MoreHorizontal className="h-4 w-4" />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              {showActions && onCancel && (
                <DropdownMenuItem onClick={() => onCancel(post.id)}>
                  <XCircle className="h-4 w-4 mr-2" />
                  Cancel
                </DropdownMenuItem>
              )}
              <DropdownMenuItem 
                onClick={() => onDelete(post.id)}
                className="text-destructive"
              >
                <Trash2 className="h-4 w-4 mr-2" />
                Delete
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>

        <p className="text-sm truncate mt-1">
          {post.caption || <span className="text-muted-foreground italic">No caption</span>}
        </p>

        <div className="flex items-center gap-3 mt-2 text-xs text-muted-foreground">
          <span className="flex items-center gap-1">
            <Clock className="h-3 w-3" />
            {format(scheduledDate, "MMM d, yyyy 'at' h:mm a")}
          </span>
          {post.media_urls.length > 1 && (
            <span>{post.media_urls.length} items</span>
          )}
        </div>
      </div>
    </div>
  );
};
