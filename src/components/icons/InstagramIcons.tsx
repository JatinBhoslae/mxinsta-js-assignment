import React from 'react';

export const HomeIcon = ({ filled = false, className = "" }: { filled?: boolean; className?: string }) => (
  <svg className={className} width="24" height="24" viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2">
    {filled ? (
      <path d="M22 23h-6.001a1 1 0 0 1-1-1v-5.455a2.997 2.997 0 1 0-5.993 0V22a1 1 0 0 1-1 1H2a1 1 0 0 1-1-1V11.543a1.002 1.002 0 0 1 .31-.724l10-9.543a1.001 1.001 0 0 1 1.38 0l10 9.543a1.002 1.002 0 0 1 .31.724V22a1 1 0 0 1-1 1Z" />
    ) : (
      <path d="M9.005 16.545a2.997 2.997 0 0 1 2.997-2.997A2.997 2.997 0 0 1 15 16.545V22h7V11.543L12 2 2 11.543V22h7.005Z" strokeLinejoin="round" />
    )}
  </svg>
);

export const SearchIcon = ({ filled = false, className = "" }: { filled?: boolean; className?: string }) => (
  <svg className={className} width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={filled ? "3" : "2"}>
    <path d="M19 10.5A8.5 8.5 0 1 1 10.5 2a8.5 8.5 0 0 1 8.5 8.5Z" />
    <line x1="16.511" y1="16.511" x2="22" y2="22" strokeLinecap="round" />
  </svg>
);

export const ReelsIcon = ({ filled = false, className = "" }: { filled?: boolean; className?: string }) => (
  <svg className={className} width="24" height="24" viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2">
    {filled ? (
      <>
        <path d="m12.823 1 2.974 5.002h-5.58l-2.65-4.971c.206-.013.419-.022.642-.027L8.55 1Zm2.327 0h.298c3.06 0 4.468.754 5.64 1.887a6.007 6.007 0 0 1 1.596 2.82l.07.295h-4.629L15.15 1Zm-9.667.377L7.95 6.002H1.244a6.01 6.01 0 0 1 3.942-4.53Zm9.735 12.834-4.545-2.624a.909.909 0 0 0-1.356.668l-.008.12v5.248a.91.91 0 0 0 1.255.84l.109-.053 4.545-2.624a.909.909 0 0 0 .1-1.507l-.1-.068-4.545-2.624Zm-14.2-6.209h21.964l.015.36.003.189v6.899c0 3.061-.755 4.469-1.888 5.64-1.151 1.114-2.5 1.856-5.33 1.909l-.334.003H8.551c-3.06 0-4.467-.755-5.64-1.888-1.114-1.15-1.856-2.498-1.91-5.33L1 15.45V8.551l.003-.189Z" />
      </>
    ) : (
      <>
        <rect x="2" y="2" width="20" height="20" rx="4" />
        <line x1="2" y1="7.5" x2="22" y2="7.5" />
        <line x1="7.5" y1="2" x2="10.5" y2="7.5" />
        <line x1="13.5" y1="2" x2="16.5" y2="7.5" />
        <path d="M10 17.5v-5l4.5 2.5z" fill="currentColor" stroke="none" />
      </>
    )}
  </svg>
);

export const CreateIcon = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <rect x="3" y="3" width="18" height="18" rx="4" />
    <line x1="12" y1="8" x2="12" y2="16" />
    <line x1="8" y1="12" x2="16" y2="12" />
  </svg>
);

export const HeartIcon = ({ filled = false, className = "" }: { filled?: boolean; className?: string }) => (
  <svg className={className} width="24" height="24" viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2">
    <path d="M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z" />
  </svg>
);

export const CommentIcon = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M20.656 17.008a9.993 9.993 0 1 0-3.59 3.615L22 22Z" strokeLinejoin="round" />
  </svg>
);

export const ShareIcon = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <line x1="22" y1="2" x2="11" y2="13" />
    <polygon points="22 2 15 22 11 13 2 9 22 2" />
  </svg>
);

export const SaveIcon = ({ filled = false, className = "" }: { filled?: boolean; className?: string }) => (
  <svg className={className} width="24" height="24" viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2">
    <path d="M20 21V5a2 2 0 0 0-2-2H6a2 2 0 0 0-2 2v16l8-4.5L20 21z" />
  </svg>
);

export const MessengerIcon = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M22 11.5c0 5.245-4.477 9.5-10 9.5-1.45 0-2.83-.293-4.09-.82L2 22l1.82-5.91A9.39 9.39 0 0 1 2 11.5C2 6.255 6.477 2 12 2s10 4.255 10 9.5Z" strokeLinejoin="round" />
    <path d="m7 12 3-2 2 2 4-3" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
);

export const MoreIcon = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="24" height="24" viewBox="0 0 24 24" fill="currentColor">
    <circle cx="6" cy="12" r="1.5" />
    <circle cx="12" cy="12" r="1.5" />
    <circle cx="18" cy="12" r="1.5" />
  </svg>
);

export const GridIcon = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
    <rect x="3" y="3" width="7" height="7" />
    <rect x="14" y="3" width="7" height="7" />
    <rect x="3" y="14" width="7" height="7" />
    <rect x="14" y="14" width="7" height="7" />
  </svg>
);

export const TaggedIcon = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
    <path d="M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8Z" />
    <path d="M20 21v-1a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v1" />
  </svg>
);

export const SettingsIcon = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <line x1="3" y1="6" x2="21" y2="6" />
    <line x1="3" y1="12" x2="21" y2="12" />
    <line x1="3" y1="18" x2="21" y2="18" />
  </svg>
);

export const PlusIcon = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <line x1="12" y1="5" x2="12" y2="19" />
    <line x1="5" y1="12" x2="19" y2="12" />
  </svg>
);

export const ChevronLeftIcon = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <polyline points="15 18 9 12 15 6" />
  </svg>
);

export const ChevronRightIcon = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <polyline points="9 18 15 12 9 6" />
  </svg>
);

export const MusicIcon = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
    <path d="M9 18V5l12-2v13" />
    <circle cx="6" cy="18" r="3" />
    <circle cx="18" cy="16" r="3" />
  </svg>
);

export const VerifiedBadge = ({ className = "" }: { className?: string }) => (
  <svg className={`verified-badge ${className}`} width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
    <path d="M12 2C6.5 2 2 6.5 2 12s4.5 10 10 10 10-4.5 10-10S17.5 2 12 2zm-2 15l-5-5 1.41-1.41L10 14.17l7.59-7.59L19 8l-9 9z" />
  </svg>
);

export const InstagramLogo = ({ className = "" }: { className?: string }) => (
  <svg className={className} width="103" height="29" viewBox="0 0 103 29" fill="currentColor">
    <path d="M8.92 0C4.019 0 0 4.019 0 8.92v10.16C0 23.981 4.019 28 8.92 28h10.16c4.901 0 8.92-4.019 8.92-8.92V8.92C28 4.019 23.981 0 19.08 0H8.92zm0 2.667h10.16c3.46 0 6.253 2.793 6.253 6.253v10.16c0 3.46-2.793 6.253-6.253 6.253H8.92c-3.46 0-6.253-2.793-6.253-6.253V8.92c0-3.46 2.793-6.253 6.253-6.253zM14 7.333A6.667 6.667 0 1 0 14 20.667 6.667 6.667 0 0 0 14 7.333zm0 2.667a4 4 0 1 1 0 8 4 4 0 0 1 0-8zm6.667-4.667a1.333 1.333 0 1 0 0 2.667 1.333 1.333 0 0 0 0-2.667z" />
    <path d="M36.567 22.333V6h2.866v16.333h-2.866zm3.633-6.5c0-4.067 2.5-6.833 6.167-6.833 3.667 0 6.1 2.766 6.1 6.833s-2.433 6.833-6.1 6.833c-3.667 0-6.167-2.766-6.167-6.833zm9.467 0c0-2.733-1.267-4.433-3.3-4.433s-3.367 1.7-3.367 4.433c0 2.767 1.334 4.467 3.367 4.467s3.3-1.7 3.3-4.467zm4.9 0c0-4.067 2.5-6.833 6.166-6.833 3.667 0 6.1 2.766 6.1 6.833s-2.433 6.833-6.1 6.833c-3.666 0-6.166-2.766-6.166-6.833zm9.466 0c0-2.733-1.266-4.433-3.3-4.433s-3.366 1.7-3.366 4.433c0 2.767 1.333 4.467 3.366 4.467 2.034 0 3.3-1.7 3.3-4.467zm7.634 6.5h-2.8V9.333h2.7v2.034h.1c.6-1.467 1.933-2.367 3.833-2.367 2.867 0 4.467 1.867 4.467 5.067v8.266h-2.8v-7.666c0-2.034-.9-3.134-2.7-3.134-1.8 0-2.8 1.234-2.8 3.2v7.6zm12.8-12.666c0-.9.7-1.634 1.6-1.634.9 0 1.6.734 1.6 1.634 0 .9-.7 1.6-1.6 1.6-.9 0-1.6-.7-1.6-1.6zm.2 12.666V9.333h2.8v13h-2.8zm5.3-6.5c0-4.133 2.433-6.833 5.9-6.833 2.333 0 4.233 1.233 4.766 3.233h-2.7c-.333-.8-1.1-1.233-2.066-1.233-1.967 0-3.1 1.633-3.1 4.433v.8c0 2.8 1.133 4.433 3.1 4.433.966 0 1.733-.433 2.066-1.233h2.7c-.533 2-2.433 3.233-4.766 3.233-3.467 0-5.9-2.7-5.9-6.833z" />
  </svg>
);

export const BookmarkIcon = ({ filled = false, className = "" }: { filled?: boolean; className?: string }) => (
  <svg className={className} width="24" height="24" viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2">
    <path d="M19 21l-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z" />
  </svg>
);

export const ShopIcon = ({ filled = false, className = "" }: { filled?: boolean; className?: string }) => (
  <svg className={className} width="24" height="24" viewBox="0 0 24 24" fill={filled ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2">
    {filled ? (
      <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4H6zm0 2h12l1.5 2H4.5L6 4zM9 10a3 3 0 0 0 6 0H9z" />
    ) : (
      <>
        <path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z" strokeLinejoin="round" />
        <line x1="3" y1="6" x2="21" y2="6" />
        <path d="M16 10a4 4 0 0 1-8 0" />
      </>
    )}
  </svg>
);
