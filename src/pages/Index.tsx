import React from 'react';
import { Header } from '@/components/layout/Header';
import { StoriesBar } from '@/components/stories/StoriesBar';
import { LiveNowRail } from '@/components/feed/LiveNowRail';
import { Feed } from '@/components/feed/Feed';
import { SuggestionsRail } from '@/components/feed/SuggestionsRail';
import { useIsMobile } from '@/hooks/use-mobile';

const Index = () => {
  const isMobile = useIsMobile();

  return (
    <div className="min-h-screen bg-background">
      {isMobile && <Header />}
      <div className="flex justify-center mx-auto">
        <div className="w-full max-w-[630px] md:px-4 md:pt-6">
          <div className="max-w-[470px] mx-auto">
            <StoriesBar />
            <LiveNowRail />
            <Feed />
          </div>
        </div>
        {!isMobile && <SuggestionsRail />}
      </div>
    </div>
  );
};

export default Index;
