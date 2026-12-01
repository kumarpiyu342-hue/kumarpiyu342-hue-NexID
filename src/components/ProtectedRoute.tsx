import type { ReactNode } from 'react';
import type { User } from 'firebase/auth';
import { AuthView } from './AuthView';

interface ProtectedRouteProps {
  user: User | null;
  authReady: boolean;
  onAuthenticated?: () => void;
  children: ReactNode;
}

export function ProtectedRoute({
  user,
  authReady,
  onAuthenticated,
  children,
}: ProtectedRouteProps) {
  if (!authReady) {
    return (
      <div className="max-w-6xl mx-auto px-4 sm:px-6 py-10 space-y-6">
        <div className="h-9 w-56 rounded-xl bg-slate-200 animate-pulse" />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((item) => (
            <div
              key={item}
              className="h-48 rounded-2xl bg-white border border-slate-200 animate-pulse"
            />
          ))}
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <AuthView
        title="Protected Dashboard"
        subtitle="Sign in with Email & Password or Google to manage multiple role cards, switch active profiles, and view scan analytics."
        onSuccess={onAuthenticated}
      />
    );
  }

  return <>{children}</>;
}
