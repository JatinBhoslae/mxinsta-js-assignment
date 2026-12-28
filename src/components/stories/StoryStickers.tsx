import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api } from '@/integrations/api/client';
import { useAuth } from '@/contexts/AuthContext';
import { useToast } from '@/hooks/use-toast';

export type StickerType = 'poll' | 'quiz' | 'question' | 'countdown' | 'mention' | 'link' | 'slider' | 'add_yours';

export interface Sticker {
  id?: string;
  sticker_type: StickerType;
  data: any;
  position_x?: number;
  position_y?: number;
}

interface StoryStickersProps {
  storyId?: string;
  stickers: Sticker[];
  onAddSticker?: (sticker: Sticker) => void;
  isEditing?: boolean;
}

// Sticker picker UI for story creation
export const StickerPicker: React.FC<{ onAdd: (sticker: Sticker) => void }> = ({ onAdd }) => {
  const { user } = useAuth();
  const { toast } = useToast();
  const [showPollEditor, setShowPollEditor] = useState(false);
  const [showQuestionEditor, setShowQuestionEditor] = useState(false);
  const [showAddYoursEditor, setShowAddYoursEditor] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOption1, setPollOption1] = useState('');
  const [pollOption2, setPollOption2] = useState('');
  const [questionText, setQuestionText] = useState('');
  const [addYoursPrompt, setAddYoursPrompt] = useState('');
  const [addYoursSaving, setAddYoursSaving] = useState(false);

  const stickers: Array<{ type: StickerType; label: string; icon: string }> = [
    { type: 'poll', label: 'Poll', icon: '📊' },
    { type: 'quiz', label: 'Quiz', icon: '❓' },
    { type: 'question', label: 'Question', icon: '💬' },
    { type: 'countdown', label: 'Countdown', icon: '⏰' },
    { type: 'mention', label: 'Mention', icon: '👤' },
    { type: 'link', label: 'Link', icon: '🔗' },
    { type: 'slider', label: 'Slider', icon: '🎚️' },
    { type: 'add_yours', label: 'Add Yours', icon: '➕' },
  ];

  const handleAddPoll = () => {
    onAdd({
      sticker_type: 'poll',
      data: {
        question: pollQuestion || 'Poll',
        options: [
          { text: pollOption1 || 'Yes', votes: 0 },
          { text: pollOption2 || 'No', votes: 0 },
        ],
      },
    });
    setShowPollEditor(false);
    setPollQuestion('');
    setPollOption1('');
    setPollOption2('');
  };

  const handleAddQuestion = () => {
    onAdd({
      sticker_type: 'question',
      data: { question: questionText || 'Ask me anything', responses: [] },
    });
    setShowQuestionEditor(false);
    setQuestionText('');
  };

  const handleAddYours = async () => {
    const prompt = addYoursPrompt.trim() || 'Add yours';
    setAddYoursSaving(true);
    try {
      // Insert into story_add_yours table to get a prompt ID
      const { data, error } = await api
        .from('story_add_yours')
        .insert({
          prompt_text: prompt,
          creator_id: user?.id || null,
          parent_story_id: null,
        })
        .single();

      const promptId = (data as any)?.id || null;
      if (error) {
        // If the table doesn't exist or insert fails, still add the sticker locally
        console.warn('story_add_yours insert failed, adding locally:', error);
      }

      onAdd({
        sticker_type: 'add_yours',
        data: { prompt_text: prompt, prompt_id: promptId },
      });
      setShowAddYoursEditor(false);
      setAddYoursPrompt('');
    } catch (err) {
      console.error('Failed to create add yours prompt:', err);
      // Fallback: add sticker locally without a DB prompt id
      onAdd({
        sticker_type: 'add_yours',
        data: { prompt_text: prompt, prompt_id: null },
      });
      setShowAddYoursEditor(false);
      setAddYoursPrompt('');
      toast({ title: 'Notice', description: 'Saved prompt locally — will sync on share.' });
    } finally {
      setAddYoursSaving(false);
    }
  };

  if (showPollEditor) {
    return (
      <div className="bg-black/80 backdrop-blur-md rounded-2xl p-4 space-y-3">
        <h3 className="text-white font-semibold text-sm">Create Poll</h3>
        <input
          value={pollQuestion}
          onChange={(e) => setPollQuestion(e.target.value)}
          placeholder="Ask a question..."
          className="w-full bg-white/10 text-white rounded-lg px-3 py-2 text-sm placeholder:text-white/50"
        />
        <input
          value={pollOption1}
          onChange={(e) => setPollOption1(e.target.value)}
          placeholder="Option 1"
          className="w-full bg-white/10 text-white rounded-lg px-3 py-2 text-sm placeholder:text-white/50"
        />
        <input
          value={pollOption2}
          onChange={(e) => setPollOption2(e.target.value)}
          placeholder="Option 2"
          className="w-full bg-white/10 text-white rounded-lg px-3 py-2 text-sm placeholder:text-white/50"
        />
        <div className="flex gap-2">
          <button onClick={() => setShowPollEditor(false)} className="flex-1 text-white/70 text-sm py-2">
            Cancel
          </button>
          <button onClick={handleAddPoll} className="flex-1 bg-white text-black rounded-lg text-sm font-semibold py-2">
            Add Poll
          </button>
        </div>
      </div>
    );
  }

  if (showQuestionEditor) {
    return (
      <div className="bg-black/80 backdrop-blur-md rounded-2xl p-4 space-y-3">
        <h3 className="text-white font-semibold text-sm">Ask a Question</h3>
        <input
          value={questionText}
          onChange={(e) => setQuestionText(e.target.value)}
          placeholder="Ask me anything..."
          className="w-full bg-white/10 text-white rounded-lg px-3 py-2 text-sm placeholder:text-white/50"
        />
        <div className="flex gap-2">
          <button onClick={() => setShowQuestionEditor(false)} className="flex-1 text-white/70 text-sm py-2">
            Cancel
          </button>
          <button onClick={handleAddQuestion} className="flex-1 bg-white text-black rounded-lg text-sm font-semibold py-2">
            Add
          </button>
        </div>
      </div>
    );
  }

  if (showAddYoursEditor) {
    return (
      <div className="bg-black/80 backdrop-blur-md rounded-2xl p-4 space-y-3">
        <h3 className="text-white font-semibold text-sm">Add Yours</h3>
        <p className="text-white/60 text-xs">Create a prompt that invites others to add their own story.</p>
        <input
          value={addYoursPrompt}
          onChange={(e) => setAddYoursPrompt(e.target.value)}
          placeholder="e.g. Show me your pet..."
          maxLength={60}
          className="w-full bg-white/10 text-white rounded-lg px-3 py-2 text-sm placeholder:text-white/50"
        />
        <div className="flex gap-2">
          <button
            onClick={() => setShowAddYoursEditor(false)}
            className="flex-1 text-white/70 text-sm py-2"
            disabled={addYoursSaving}
          >
            Cancel
          </button>
          <button
            onClick={handleAddYours}
            disabled={addYoursSaving}
            className="flex-1 bg-white text-black rounded-lg text-sm font-semibold py-2 disabled:opacity-50"
          >
            {addYoursSaving ? 'Adding...' : 'Add'}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex gap-2 overflow-x-auto pb-2">
      {stickers.map(s => (
        <button
          key={s.type}
          onClick={() => {
            if (s.type === 'poll') setShowPollEditor(true);
            else if (s.type === 'question') setShowQuestionEditor(true);
            else if (s.type === 'add_yours') setShowAddYoursEditor(true);
            else if (s.type === 'mention') {
              onAdd({ sticker_type: 'mention', data: { username: '' } });
            } else if (s.type === 'link') {
              onAdd({ sticker_type: 'link', data: { url: '', label: 'Link' } });
            } else if (s.type === 'slider') {
              onAdd({ sticker_type: 'slider', data: { emoji: '❤️', rating: 0, avgRating: 0 } });
            } else if (s.type === 'countdown') {
              onAdd({ sticker_type: 'countdown', data: { target: new Date(Date.now() + 86400000).toISOString() } });
            } else if (s.type === 'quiz') {
              onAdd({ sticker_type: 'quiz', data: { question: 'Quiz', options: ['A', 'B', 'C'], correctIndex: 0 } });
            }
          }}
          className="flex flex-col items-center gap-1 bg-white/10 backdrop-blur-md rounded-xl px-3 py-2 min-w-[60px]"
        >
          <span className="text-xl">{s.icon}</span>
          <span className="text-white text-xs">{s.label}</span>
        </button>
      ))}
    </div>
  );
};

// Render a sticker overlay on a story
export const StickerOverlay: React.FC<{
  sticker: Sticker;
  onRespond?: (response: any, sticker?: Sticker) => void;
}> = ({ sticker, onRespond }) => {
  const { data } = sticker;
  // Wrap onRespond so the sticker object is always passed back (for DB updates)
  const respond = (response: any) => onRespond?.(response, sticker);

  switch (sticker.sticker_type) {
    case 'poll':
      return <PollSticker data={data} onRespond={respond} />;
    case 'question':
      return <QuestionSticker data={data} onRespond={respond} />;
    case 'slider':
      return <SliderSticker data={data} onRespond={respond} />;
    case 'countdown':
      return <CountdownSticker data={data} />;
    case 'link':
      return <LinkSticker data={data} />;
    case 'mention':
      return <MentionSticker data={data} />;
    case 'quiz':
      return <QuizSticker data={data} onRespond={respond} />;
    case 'add_yours':
      return <AddYoursSticker data={data} />;
    default:
      return null;
  }
};

const PollSticker: React.FC<{ data: any; onRespond?: (r: any) => void }> = ({ data, onRespond }) => {
  const [selected, setSelected] = useState<number | null>(null);
  const totalVotes = data.options?.reduce((a: number, o: any) => a + (o.votes || 0), 0) || 0;

  const handleVote = (index: number) => {
    if (selected !== null) return;
    setSelected(index);
    onRespond?.({ optionIndex: index });
  };

  return (
    <div className="bg-black/60 backdrop-blur-md rounded-2xl p-3 max-w-[280px] text-white">
      <p className="font-semibold text-sm mb-2">{data.question}</p>
      <div className="space-y-2">
        {data.options?.map((option: any, index: number) => {
          const pct = totalVotes > 0 ? Math.round(((option.votes || 0) / totalVotes) * 100) : 0;
          const isSelected = selected === index;
          return (
            <button
              key={index}
              onClick={() => handleVote(index)}
              className="w-full relative overflow-hidden rounded-full bg-white/15 py-2 px-4 text-left"
            >
              {selected !== null && (
                <div
                  className="absolute inset-y-0 left-0 bg-purple-500/80 transition-all"
                  style={{ width: `${pct}%` }}
                />
              )}
              <span className="relative text-sm font-medium flex items-center justify-between">
                {option.text}
                {isSelected && <span className="text-white">✓</span>}
                {selected !== null && <span className="text-white/80">{pct}%</span>}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
};

const QuestionSticker: React.FC<{ data: any; onRespond?: (r: any) => void }> = ({ data, onRespond }) => {
  const [response, setResponse] = useState('');
  const [submitted, setSubmitted] = useState(false);

  const handleSubmit = () => {
    if (!response.trim()) return;
    setSubmitted(true);
    onRespond?.({ text: response });
  };

  return (
    <div className="bg-black/60 backdrop-blur-md rounded-2xl p-3 max-w-[280px] text-white">
      <p className="font-semibold text-sm mb-2">{data.question}</p>
      {submitted ? (
        <p className="text-sm text-white/70 text-center py-2">Response sent!</p>
      ) : (
        <div className="flex gap-2">
          <input
            value={response}
            onChange={(e) => setResponse(e.target.value)}
            placeholder="Type your response..."
            className="flex-1 bg-white/15 rounded-full px-3 py-1.5 text-sm text-white placeholder:text-white/50"
          />
          <button
            onClick={handleSubmit}
            className="bg-purple-500 text-white rounded-full px-3 py-1.5 text-sm font-semibold"
          >
            Send
          </button>
        </div>
      )}
    </div>
  );
};

const SliderSticker: React.FC<{ data: any; onRespond?: (r: any) => void }> = ({ data, onRespond }) => {
  const [value, setValue] = useState(0);
  const [hasRated, setHasRated] = useState(false);

  const handleRelease = () => {
    if (hasRated) return;
    setHasRated(true);
    onRespond?.({ rating: value });
  };

  return (
    <div className="bg-black/60 backdrop-blur-md rounded-2xl p-3 max-w-[280px] text-white">
      <div className="flex items-center gap-2">
        <input
          type="range"
          min="0"
          max="100"
          value={value}
          onChange={(e) => setValue(Number(e.target.value))}
          onMouseUp={handleRelease}
          onTouchEnd={handleRelease}
          className="flex-1 accent-purple-500"
        />
        <span className="text-2xl">{data.emoji}</span>
      </div>
      {hasRated && <p className="text-xs text-center text-white/70 mt-1">Thanks for rating!</p>}
    </div>
  );
};

const CountdownSticker: React.FC<{ data: any }> = ({ data }) => {
  const [remaining, setRemaining] = useState('');
  const target = new Date(data.target).getTime();

  React.useEffect(() => {
    const update = () => {
      const diff = target - Date.now();
      if (diff <= 0) {
        setRemaining('Ended');
        return;
      }
      const days = Math.floor(diff / 86400000);
      const hours = Math.floor((diff % 86400000) / 3600000);
      const mins = Math.floor((diff % 3600000) / 60000);
      const secs = Math.floor((diff % 60000) / 1000);
      // Format: "Xd Xh Xm" when days > 0, otherwise "Xh Xm Xs"
      if (days > 0) {
        setRemaining(`${days}d ${hours}h ${mins}m`);
      } else {
        setRemaining(`${hours}h ${mins}m ${secs}s`);
      }
    };
    update();
    const interval = setInterval(update, 1000);
    return () => clearInterval(interval);
  }, [target]);

  return (
    <div className="bg-black/60 backdrop-blur-md rounded-2xl p-3 text-white">
      <p className="text-xs opacity-80">Countdown</p>
      <p className="font-bold text-lg">{remaining}</p>
    </div>
  );
};

const LinkSticker: React.FC<{ data: any }> = ({ data }) => (
  <a
    href={data.url}
    target="_blank"
    rel="noopener noreferrer"
    className="bg-black/60 backdrop-blur-md rounded-2xl px-4 py-2 text-sm font-semibold text-blue-400 hover:bg-black/70"
  >
    {data.label || data.url}
  </a>
);

const MentionSticker: React.FC<{ data: any }> = ({ data }) => {
  const navigate = useNavigate();
  const userId = data.userId || data.user_id;
  return (
    <button
      onClick={() => userId && navigate(`/profile/${userId}`)}
      className="bg-black/60 backdrop-blur-md rounded-full px-3 py-1 text-blue-400 text-sm font-semibold hover:bg-black/70"
    >
      @{data.username}
    </button>
  );
};

const QuizSticker: React.FC<{ data: any; onRespond?: (r: any) => void }> = ({ data, onRespond }) => {
  const [selected, setSelected] = useState<number | null>(null);

  const handleSelect = (index: number) => {
    if (selected !== null) return;
    setSelected(index);
    onRespond?.({ selectedIndex: index, correct: index === data.correctIndex });
  };

  return (
    <div className="bg-black/60 backdrop-blur-md rounded-2xl p-3 max-w-[280px] text-white">
      <p className="font-semibold text-sm mb-2">{data.question}</p>
      <div className="space-y-1">
        {data.options?.map((option: string, index: number) => {
          const isCorrect = selected !== null && index === data.correctIndex;
          const isWrong = selected === index && index !== data.correctIndex;
          return (
            <button
              key={index}
              onClick={() => handleSelect(index)}
              className={`w-full rounded-full py-2 px-4 text-sm font-medium transition-colors ${
                isCorrect ? 'bg-green-500 text-white' :
                isWrong ? 'bg-red-500 text-white' :
                'bg-white/15 text-white'
              }`}
            >
              {option}
            </button>
          );
        })}
      </div>
    </div>
  );
};

// Add Yours sticker — rendered as a tappable prompt inviting others to add their story.
// The interactive version (with response count + navigation) is rendered in StoryViewer;
// this is the static fallback used by StickerOverlay.
const AddYoursSticker: React.FC<{ data: any }> = ({ data }) => {
  const navigate = useNavigate();
  const promptId = data.prompt_id;
  return (
    <button
      onClick={() => promptId && navigate('/create', { state: { addYoursPromptId: promptId } })}
      className="bg-black/60 backdrop-blur-md rounded-2xl px-4 py-2 text-sm font-semibold text-white hover:bg-black/70 flex items-center gap-1.5"
    >
      <span>➕</span>
      <span>Add Yours: {data.prompt_text || 'Add yours'}</span>
    </button>
  );
};
