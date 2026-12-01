import { useState } from 'react';
import { Search } from 'lucide-react';
import { isValidProfileId } from '../lib/validation';

interface LookupViewProps {
  onOpenProfile: (profileId: string) => void;
}

export function LookupView({ onOpenProfile }: LookupViewProps) {
  const [queryId, setQueryId] = useState('');
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = queryId.trim().toUpperCase();
    if (!isValidProfileId(cleaned)) {
      setError('Enter a valid ID formatted like UID-8492.');
      return;
    }
    setError(null);
    onOpenProfile(cleaned);
  };

  return (
    <div className="max-w-xl mx-auto px-4 sm:px-6 py-14">
      <div className="rounded-3xl bg-white border border-slate-200 shadow-sm p-6 sm:p-8 space-y-5">
        <div className="space-y-1.5">
          <h1 className="font-display text-2xl font-bold text-slate-900">
            Lookup Public Profile
          </h1>
          <p className="text-sm text-slate-600">
            Enter a badge ID such as UID-8492 to open its public profile page.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-3">
          <div className="flex flex-col sm:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={queryId}
                onChange={(e) => setQueryId(e.target.value)}
                placeholder="UID-8492"
                className="w-full min-h-[46px] pl-10 pr-4 py-2.5 rounded-xl bg-slate-50 border border-slate-200 font-mono-code text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-cyan-600 focus:bg-white transition-colors"
              />
            </div>

            <button
              type="submit"
              className="min-h-[46px] px-5 py-2.5 rounded-xl bg-cyan-600 text-white font-semibold text-sm hover:bg-cyan-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Open Profile
            </button>
          </div>
          {error && <p className="text-xs text-rose-600">{error}</p>}
        </form>
      </div>
    </div>
  );
}
