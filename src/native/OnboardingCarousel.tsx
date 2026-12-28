import { useCallback, useEffect, useState } from 'react';
import useEmblaCarousel from 'embla-carousel-react';
import {
  Play, Sparkles, ShieldCheck, Camera, ShoppingBag, ArrowRight,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { isOnboardingCompleted, markOnboardingCompleted } from './capacitor';
import iconUrl from '@/assets/icon.png';

type Slide = {
  title: string;
  body: string;
  Icon: React.ComponentType<{ className?: string }>;
  bg: string;
  accent: string;
};

const SLIDES: Slide[] = [
  {
    title: 'Welcome to MXInsta',
    body: 'Share moments that matter. Reels, stories, and a feed that adapts to you.',
    Icon: Sparkles,
    bg: 'from-[#FEDA75] via-[#FA7E1E] to-[#D62976]',
    accent: 'text-white',
  },
  {
    title: 'Create & Edit Like a Pro',
    body: '24 filters, multi-image posts, text overlays, and a full photo editor in your pocket.',
    Icon: Camera,
    bg: 'from-[#833AB4] via-[#FD1D1D] to-[#FCB045]',
    accent: 'text-white',
  },
  {
    title: 'Reels, Live & Stories',
    body: 'Watch trending reels, go live with your community, and share stories that vanish in 24h.',
    Icon: Play,
    bg: 'from-[#FF6B6B] via-[#EE0979] to-[#FF6B6B]',
    accent: 'text-white',
  },
  {
    title: 'Shop, Subscribe & Earn',
    body: 'Tag products, sell to your audience, get tipped during live, and manage your wallet in-app.',
    Icon: ShoppingBag,
    bg: 'from-[#F12711] via-[#F5AF19] to-[#F12711]',
    accent: 'text-white',
  },
  {
    title: 'Stay Safe & Verified',
    body: 'End-to-end encrypted messages, granular privacy, and a badge to prove it is really you.',
    Icon: ShieldCheck,
    bg: 'from-[#0F1111] via-[#1F2937] to-[#0F1111]',
    accent: 'text-white',
  },
];

export const OnboardingCarousel = ({ onComplete }: { onComplete: () => void }) => {
  const [emblaRef, emblaApi] = useEmblaCarousel({ loop: false, align: 'start' });
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [snapiIndex, setSnapiIndex] = useState(0);

  const onSelect = useCallback(() => {
    if (!emblaApi) return;
    setSelectedIndex(emblaApi.selectedScrollSnap());
    setSnapiIndex(emblaApi.selectedScrollSnap());
  }, [emblaApi]);

  useEffect(() => {
    if (!emblaApi) return;
    onSelect();
    emblaApi.on('select', onSelect);
    emblaApi.on('reInit', onSelect);
  }, [emblaApi, onSelect]);

  const isLast = selectedIndex === SLIDES.length - 1;
  const next = () => {
    if (isLast) {
      markOnboardingCompleted();
      onComplete();
      return;
    }
    emblaApi?.scrollNext();
  };
  const skip = () => {
    markOnboardingCompleted();
    onComplete();
  };

  return (
    <div className="fixed inset-0 z-[100] flex flex-col bg-black text-white overflow-hidden">
      <div className="absolute inset-0 -z-10">
        <div className={`absolute inset-0 bg-gradient-to-br ${SLIDES[snapiIndex].bg} transition-all duration-700`} />
      </div>

      <div className="flex items-center justify-between px-5 pt-12 pb-2">
        <img src={iconUrl} alt="" className="h-9 w-9 rounded-xl shadow-lg" />
        {!isLast && (
          <button onClick={skip} className="text-sm font-medium text-white/80 hover:text-white">
            Skip
          </button>
        )}
      </div>

      <div className="flex-1 overflow-hidden" ref={emblaRef}>
        <div className="flex h-full">
          {SLIDES.map((s, i) => {
            const Icon = s.Icon;
            return (
              <div key={i} className="flex-[0_0_100%] min-w-0 h-full flex flex-col items-center justify-center px-8 text-center">
                <div className="mb-10 inline-flex h-28 w-28 items-center justify-center rounded-3xl bg-white/10 backdrop-blur-md shadow-2xl">
                  <Icon className="h-14 w-14 text-white" />
                </div>
                <h1 className="text-3xl font-bold tracking-tight mb-3">{s.title}</h1>
                <p className="text-base text-white/85 leading-relaxed max-w-xs">{s.body}</p>
              </div>
            );
          })}
        </div>
      </div>

      <div className="px-5 pb-10 pt-4">
        <div className="flex items-center justify-center gap-2 mb-6">
          {SLIDES.map((_, i) => (
            <span
              key={i}
              className={`h-1.5 rounded-full transition-all ${i === selectedIndex ? 'w-8 bg-white' : 'w-1.5 bg-white/40'}`}
            />
          ))}
        </div>
        <Button onClick={next} className="w-full h-12 rounded-2xl text-base font-semibold bg-white text-black hover:bg-white/90">
          {isLast ? 'Get Started' : 'Next'}
          <ArrowRight className="ml-2 h-5 w-5" />
        </Button>
      </div>
    </div>
  );
};

export default OnboardingCarousel;