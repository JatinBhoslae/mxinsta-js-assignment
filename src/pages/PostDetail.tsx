import React from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';
import { signStorageUrls } from '@/lib/storageMedia';
import { PostCard } from '@/components/feed/PostCard';
import { ArrowLeft } from 'lucide-react';
import { PageHeader } from '@/components/layout/PageHeader';

interface PostData {
  id: string;
  user_id: string;
  caption: string | null;
  location: string | null;
  likes_count: number;
  comments_count: number;
  created_at: string;
  views_count?: number;
  reach_count?: number;
  is_pinned?: boolean;
  comments_disabled?: boolean;
  images: { id: string; image_url: string; position: number }[];
  profile: {
    user_id: string;
    username: string;
    display_name: string;
    avatar_url: string | null;
    is_verified: boolean;
  };
}

const fetchPostById = async (postId: string): Promise<PostData | null> => {
  const { data: post, error } = await api
    .from('posts')
    .select('*')
    .eq('id', postId)
    .maybeSingle();

  if (error) throw error;
  if (!post || (post as { status?: string }).status === 'draft') return null;

  const { data: images } = await api
    .from('post_images')
    .select('*')
    .eq('post_id', postId)
    .order('position', { ascending: true });

  const { data: profile } = await api
    .from('profiles')
    .select('user_id, username, display_name, avatar_url, is_verified')
    .eq('user_id', post.user_id)
    .maybeSingle();

  const signedImages = await signStorageUrls('post-images', images || [], 'image_url');

  return {
    ...post,
    images: signedImages || [],
    profile: profile || {
      user_id: post.user_id,
      username: 'unknown',
      display_name: 'Unknown',
      avatar_url: null,
      is_verified: false,
    },
  } as PostData;
};

/**
 * Post detail page — serves /post/:id so "Copy link" and shared links
 * resolve to a real route instead of 404.
 */
const PostDetail = () => {
  const navigate = useNavigate();
  const { id } = useParams<{ id: string }>();

  const { data: post, isLoading, isError, error, refetch } = useQuery({
    queryKey: ['post-detail', id],
    queryFn: () => fetchPostById(id!),
    enabled: !!id,
  });

  return (
    <div className="min-h-screen bg-background pb-16">
      <PageHeader title="Post" back />

      <div className="max-w-[600px] mx-auto pt-2">
        {isLoading && (
          <div className="p-4 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-full skeleton-premium" />
              <div className="space-y-1.5">
                <div className="h-3 w-24 rounded skeleton-premium" />
                <div className="h-2.5 w-16 rounded skeleton-premium" />
              </div>
            </div>
            <div className="w-full aspect-square skeleton-premium rounded-sm" />
          </div>
        )}

        {isError && (
          <div className="empty-state">
            <div className="empty-state-icon">
              <svg className="w-7 h-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <circle cx="12" cy="12" r="10" />
                <line x1="12" y1="8" x2="12" y2="12" />
                <line x1="12" y1="16" x2="12.01" y2="16" />
              </svg>
            </div>
            <h3 className="empty-state-title">Couldn't load this post</h3>
            <p className="empty-state-description">
              {(error as Error)?.message || 'Something went wrong. Please try again.'}
            </p>
            <button
              onClick={() => refetch()}
              className="btn-press bg-primary text-primary-foreground font-semibold px-4 py-2 rounded-lg mt-2"
            >
              Try again
            </button>
          </div>
        )}

        {!isLoading && !isError && !post && (
          <div className="empty-state">
            <div className="empty-state-icon">
              <svg className="w-7 h-7" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                <rect x="3" y="3" width="18" height="18" rx="2" />
                <circle cx="9" cy="9" r="2" />
                <path d="m21 15-3.5-3.5a2 2 0 0 0-2.8 0L6 21" />
              </svg>
            </div>
            <h3 className="empty-state-title">Sorry, we couldn't find that page</h3>
            <p className="empty-state-description">The link you followed may be broken, or the post may have been removed.</p>
            <button
              onClick={() => navigate('/')}
              className="btn-press text-primary font-semibold mt-2"
            >
              Go to home feed
            </button>
          </div>
        )}

        {post && <PostCard post={post} />}
      </div>
    </div>
  );
};

export default PostDetail;