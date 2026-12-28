export interface User {
  id: string;
  username: string;
  displayName: string;
  avatar: string;
  bio?: string;
  isVerified?: boolean;
  isPrivate?: boolean;
  accountType: 'personal' | 'creator' | 'business';
  postsCount: number;
  followersCount: number;
  followingCount: number;
  isFollowing?: boolean;
  isFollowedBy?: boolean;
}

export interface Post {
  id: string;
  user: User;
  images: string[];
  caption: string;
  location?: string;
  likesCount: number;
  commentsCount: number;
  isLiked: boolean;
  isSaved: boolean;
  createdAt: Date;
  hashtags?: string[];
  mentions?: string[];
}

export interface Story {
  id: string;
  user: User;
  items: StoryItem[];
  hasUnviewed: boolean;
}

export interface StoryItem {
  id: string;
  type: 'image' | 'video';
  url: string;
  duration: number;
  createdAt: Date;
}

export interface Reel {
  id: string;
  user: User;
  videoUrl: string;
  thumbnailUrl: string;
  caption: string;
  audioName: string;
  audioArtist: string;
  likesCount: number;
  commentsCount: number;
  sharesCount: number;
  viewsCount: number;
  isLiked: boolean;
  isSaved: boolean;
}

export interface Comment {
  id: string;
  user: User;
  text: string;
  likesCount: number;
  isLiked: boolean;
  createdAt: Date;
  replies?: Comment[];
}

export interface Message {
  id: string;
  senderId: string;
  text?: string;
  imageUrl?: string;
  createdAt: Date;
  isRead: boolean;
}

export interface Conversation {
  id: string;
  participants: User[];
  lastMessage: Message;
  unreadCount: number;
}

export interface Notification {
  id: string;
  type: 'like' | 'comment' | 'follow' | 'mention' | 'tag';
  user: User;
  post?: Post;
  text: string;
  createdAt: Date;
  isRead: boolean;
}
