import { useInfiniteQuery } from '@tanstack/react-query';
import { api } from '@/integrations/api/client';
import { signStorageUrls } from '@/lib/storageMedia';

export interface ExplorePost {
  id: string;
  user_id: string;
  caption: string | null;
  likes_count: number;
  comments_count: number;
  created_at: string;
  image_url: string;
  thumbnail_url: string | null;
  is_video: boolean;
  profile: {
    user_id: string;
    username: string;
    avatar_url: string | null;
    is_verified: boolean;
    is_private: boolean;
  };
}

const POSTS_PER_PAGE = 24;

export const useExplorePosts = () => {
  return useInfiniteQuery({
    queryKey: ['explore-posts'],
    queryFn: async ({ pageParam = 0 }: { pageParam?: number }) => {
      // Fetch posts that have images
      const { data: posts, error } = await api
        .from('posts')
        .select(`
          id, user_id, caption, likes_count, comments_count, created_at
        `)
        .order('likes_count', { ascending: false })
        .range(pageParam * POSTS_PER_PAGE, (pageParam + 1) * POSTS_PER_PAGE - 1);

      if (error) throw error;
      if (!posts?.length) return { posts: [] as ExplorePost[], nextPage: undefined };

      // Fetch first image for each post
      const { data: images } = await api
        .from('post_images')
        .select('post_id, image_url, position')
        .in('post_id', posts.map(p => p.id))
        .order('position', { ascending: true });

      // Fetch profiles
      const userIds = [...new Set(posts.map(p => p.user_id))];
      const { data: profiles } = await api
        .from('profiles')
        .select('user_id, username, avatar_url, is_verified, is_private')
        .in('user_id', userIds);

      // Sign storage URLs
      const signedImages = await signStorageUrls('post-images', images || [], 'image_url');

      const imageMap = new Map<string, string>();
      (signedImages || []).forEach(img => {
        if (!imageMap.has(img.post_id)) {
          imageMap.set(img.post_id, img.image_url);
        }
      });

      const profileMap = new Map((profiles ?? []).map(p => [p.user_id, p]));

      const explorePosts = posts
        .filter(p => imageMap.has(p.id))
        .map(p => ({
          id: p.id,
          user_id: p.user_id,
          caption: p.caption,
          likes_count: p.likes_count,
          comments_count: p.comments_count,
          created_at: p.created_at,
          image_url: imageMap.get(p.id)!,
          thumbnail_url: null,
          is_video: false,
          profile: profileMap.get(p.user_id) || {
            user_id: p.user_id,
            username: 'unknown',
            avatar_url: null,
            is_verified: false,
          },
        })) as ExplorePost[];

      return {
        posts: explorePosts,
        nextPage: posts.length === POSTS_PER_PAGE ? pageParam + 1 : undefined,
      };
    },
    getNextPageParam: (lastPage) => lastPage.nextPage,
    initialPageParam: 0,
  });
};

// Fetch trending reels for explore
export const useExploreReels = () => {
  return useInfiniteQuery({
    queryKey: ['explore-reels'],
    queryFn: async ({ pageParam = 0 }: { pageParam?: number }) => {
      const { data: reels, error } = await api
        .from('reels')
        .select('id, user_id, video_url, thumbnail_url, caption, likes_count, views_count, created_at')
        .order('views_count', { ascending: false })
        .range(pageParam * 12, (pageParam + 1) * 12 - 1);

      if (error) throw error;
      if (!reels?.length) return { reels: [], nextPage: undefined };

      const userIds = [...new Set(reels.map(r => r.user_id))];
      const { data: profiles } = await api
        .from('profiles')
        .select('user_id, username, avatar_url, is_verified')
        .in('user_id', userIds);

      const profileMap = new Map((profiles ?? []).map(p => [p.user_id, p]));

      const reelsWithProfiles = reels.map(r => ({
        ...r,
        profile: profileMap.get(r.user_id) || { user_id: r.user_id, username: 'unknown', avatar_url: null, is_verified: false },
      }));

      return {
        reels: reelsWithProfiles,
        nextPage: reels.length === 12 ? pageParam + 1 : undefined,
      };
    },
    getNextPageParam: (lastPage) => lastPage.nextPage,
    initialPageParam: 0,
  });
};
