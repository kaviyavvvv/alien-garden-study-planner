import { AlertCircle, Loader2, LogIn, Sun, Trees } from 'lucide-react';

interface LoginScreenProps {
  onSignIn: () => void;
  isSigningIn: boolean;
  error: string | null;
}

export function LoginScreen({ onSignIn, isSigningIn, error }: LoginScreenProps) {
  return (
    <div className="min-h-screen ag-sunrise-bg flex flex-col justify-center items-center px-4 py-12">
      <div className="ag-page-enter w-full max-w-md ag-card p-7 sm:p-9 space-y-6">
        <div className="space-y-3">
          <div className="inline-flex items-center gap-3">
            <span className="w-12 h-12 rounded-2xl bg-amber-100 border border-amber-200 flex items-center justify-center shrink-0">
              <Trees className="w-6 h-6 text-emerald-700" aria-hidden="true" />
            </span>
            <div>
              <h1
                className="text-3xl font-bold tracking-tight text-[#163020]"
                style={{ fontFamily: 'var(--font-display)' }}
              >
                Alien Garden
              </h1>
              <p className="text-xs font-semibold text-emerald-700 inline-flex items-center gap-1">
                <Sun className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
                One topic today, a forest tomorrow.
              </p>
            </div>
          </div>
          <p className="text-sm text-[#3B5242] leading-relaxed">
            Plan your exam timetable, weigh topics in Study Court, grow one living
            knowledge forest, and teach concepts to a cheerful alien in 12 languages.
          </p>
        </div>

        <ul className="space-y-2.5 text-sm text-[#1F3A26] border-t border-b border-amber-100 py-4">
          <li className="flex items-start gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-500 mt-1.5 shrink-0" aria-hidden="true" />
            <span>Study Court calculates hours and marks at risk before scheduling</span>
          </li>
          <li className="flex items-start gap-2">
            <span className="w-2 h-2 rounded-full bg-amber-400 mt-1.5 shrink-0" aria-hidden="true" />
            <span>Grow from seed to a blooming forest, one Clear topic at a time</span>
          </li>
          <li className="flex items-start gap-2">
            <span className="w-2 h-2 rounded-full bg-emerald-600 mt-1.5 shrink-0" aria-hidden="true" />
            <span>Teach the Alien encourages every try and schedules gaps tomorrow</span>
          </li>
        </ul>

        {error && (
          <div
            role="alert"
            className="flex items-start gap-2.5 px-3.5 py-3 text-sm text-red-800 bg-red-50 border border-red-200 rounded-xl"
          >
            <AlertCircle className="w-4 h-4 text-red-700 shrink-0 mt-0.5" />
            <span className="leading-snug">{error}</span>
          </div>
        )}

        <button
          type="button"
          onClick={onSignIn}
          disabled={isSigningIn}
          className="ag-btn w-full inline-flex items-center justify-center gap-2.5 min-h-[50px] px-5 py-3 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-2xl shadow-sm cursor-pointer disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-600"
        >
          {isSigningIn ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>Signing in with Google...</span>
            </>
          ) : (
            <>
              <LogIn className="w-4 h-4" />
              <span>{error ? 'Retry Google sign-in' : 'Continue with Google'}</span>
            </>
          )}
        </button>

        <p className="text-xs text-[#546B5A] text-center">
          Your study plan, forest, and preferences are private to your account.
        </p>
      </div>
    </div>
  );
}
