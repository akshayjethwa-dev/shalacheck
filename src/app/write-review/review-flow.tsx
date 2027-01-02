// src/app/write-review/review-flow.tsx
'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { OtpForm } from './otp-form';

interface ReviewFlowProps {
  schoolId: string;
  schoolSlug: string;
  schoolName: string;
}

type Role = 'parent' | 'student' | 'alumni' | 'teacher';
type ClassBand = 'pre_primary' | 'primary' | 'middle' | 'secondary' | 'sr_secondary';

interface Ratings {
  teachingQuality: number;
  safety: number;
  infrastructure: number;
  administration: number;
  valueForMoney: number;
  activities: number;
}

const EMPTY_RATINGS: Ratings = {
  teachingQuality: 0,
  safety: 0,
  infrastructure: 0,
  administration: 0,
  valueForMoney: 0,
  activities: 0,
};

const RATING_LABELS: Record<keyof Ratings, string> = {
  teachingQuality: 'Teaching quality',
  safety: 'Safety',
  infrastructure: 'Infrastructure',
  administration: 'Administration',
  valueForMoney: 'Value for money',
  activities: 'Activities',
};

export function ReviewFlow({ schoolId, schoolSlug, schoolName }: ReviewFlowProps) {
  const router = useRouter();

  // Auth state
  const [idToken, setIdToken] = useState<string | null>(null);

  // Form state
  const [role, setRole] = useState<Role>('parent');
  const [classBand, setClassBand] = useState<ClassBand>('primary');
  const [ratings, setRatings] = useState<Ratings>(EMPTY_RATINGS);
  const [wouldRecommend, setWouldRecommend] = useState<boolean | null>(null);
  const [whatWorks, setWhatWorks] = useState('');
  const [whatCouldBeBetter, setWhatCouldBeBetter] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Step 9 — the handler OtpForm calls after OTP verification.
  // This is the snippet you asked about; it lives here, in the parent
  // of <OtpForm />, so the verified token stays in memory until submit.
  async function handleVerified(token: string) {
    setIdToken(token);
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!idToken) return;

    setError(null);

    // Client-side validation matching the server's rules
    const ratedCount = Object.values(ratings).filter((r) => r > 0).length;
    if (ratedCount < 4) {
      setError('Please rate at least 4 dimensions.');
      return;
    }
    if (wouldRecommend === null) {
      setError('Please answer "Would you recommend this school?"');
      return;
    }
    if (whatWorks.trim().length < 30) {
      setError('"What works well" must be at least 30 characters.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await fetch('/api/reviews/submit', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          schoolId,
          schoolSlug,
          role,
          classBand,
          ratings,
          wouldRecommend,
          whatWorks: whatWorks.trim(),
          whatCouldBeBetter: whatCouldBeBetter.trim(),
        }),
      });

      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        throw new Error(data.error || `Submit failed (${res.status})`);
      }

      router.push(`/schools/${schoolSlug}?review=submitted`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Something went wrong. Try again.');
    } finally {
      setSubmitting(false);
    }
  }

  // Step 1: phone verification
  if (!idToken) {
    return (
      <div className="mx-auto max-w-md space-y-6 py-8">
        <div>
          <h1 className="text-2xl font-semibold">Verify your phone</h1>
          <p className="mt-2 text-sm text-neutral-600">
            We verify your phone so every review comes from a real person.
            Your number is never shown publicly.
          </p>
        </div>
        <OtpForm onVerified={handleVerified} />
      </div>
    );
  }

  // Step 2: review form
  return (
    <form onSubmit={handleSubmit} className="mx-auto max-w-2xl space-y-8 py-8">
      <div>
        <h1 className="text-2xl font-semibold">Review {schoolName}</h1>
        <p className="mt-1 text-sm text-neutral-600">
          Your review will be checked by a moderator before it goes live.
        </p>
      </div>

      {/* Role and class band */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="text-sm font-medium">Your role</span>
          <select
            value={role}
            onChange={(e) => setRole(e.target.value as Role)}
            className="mt-1 w-full rounded-md border px-3 py-2"
          >
            <option value="parent">Parent</option>
            <option value="student">Student</option>
            <option value="alumni">Alumni</option>
            <option value="teacher">Teacher</option>
          </select>
        </label>

        <label className="block">
          <span className="text-sm font-medium">Child's class band</span>
          <select
            value={classBand}
            onChange={(e) => setClassBand(e.target.value as ClassBand)}
            className="mt-1 w-full rounded-md border px-3 py-2"
          >
            <option value="pre_primary">Pre-primary</option>
            <option value="primary">Primary (1–5)</option>
            <option value="middle">Middle (6–8)</option>
            <option value="secondary">Secondary (9–10)</option>
            <option value="sr_secondary">Senior secondary (11–12)</option>
          </select>
        </label>
      </div>

      {/* Ratings */}
      <fieldset className="space-y-4">
        <legend className="text-base font-medium">Ratings</legend>
        <p className="text-sm text-neutral-600">Rate at least 4 dimensions from 1 to 5.</p>
        {(Object.keys(RATING_LABELS) as (keyof Ratings)[]).map((key) => (
          <div key={key} className="flex items-center justify-between">
            <label className="text-sm">{RATING_LABELS[key]}</label>
            <div className="flex gap-1">
              {[1, 2, 3, 4, 5].map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setRatings((r) => ({ ...r, [key]: value }))}
                  aria-pressed={ratings[key] === value}
                  className={`h-9 w-9 rounded-md border text-sm ${
                    ratings[key] === value
                      ? 'bg-neutral-900 text-white'
                      : 'bg-white text-neutral-700 hover:bg-neutral-100'
                  }`}
                >
                  {value}
                </button>
              ))}
            </div>
          </div>
        ))}
      </fieldset>

      {/* Would recommend */}
      <fieldset>
        <legend className="text-base font-medium">
          Would you recommend this school?
        </legend>
        <div className="mt-2 flex gap-3">
          <button
            type="button"
            onClick={() => setWouldRecommend(true)}
            aria-pressed={wouldRecommend === true}
            className={`rounded-md border px-4 py-2 text-sm ${
              wouldRecommend === true
                ? 'bg-neutral-900 text-white'
                : 'bg-white hover:bg-neutral-100'
            }`}
          >
            Yes
          </button>
          <button
            type="button"
            onClick={() => setWouldRecommend(false)}
            aria-pressed={wouldRecommend === false}
            className={`rounded-md border px-4 py-2 text-sm ${
              wouldRecommend === false
                ? 'bg-neutral-900 text-white'
                : 'bg-white hover:bg-neutral-100'
            }`}
          >
            No
          </button>
        </div>
      </fieldset>

      {/* Free text */}
      <label className="block">
        <span className="text-sm font-medium">What works well</span>
        <textarea
          value={whatWorks}
          onChange={(e) => setWhatWorks(e.target.value)}
          rows={4}
          minLength={30}
          required
          className="mt-1 w-full rounded-md border px-3 py-2"
          placeholder="At least 30 characters. Be specific — what did you actually observe?"
        />
        <span className="mt-1 block text-xs text-neutral-500">
          {whatWorks.length}/30 minimum
        </span>
      </label>

      <label className="block">
        <span className="text-sm font-medium">What could be better</span>
        <textarea
          value={whatCouldBeBetter}
          onChange={(e) => setWhatCouldBeBetter(e.target.value)}
          rows={3}
          className="mt-1 w-full rounded-md border px-3 py-2"
          placeholder="Optional"
        />
      </label>

      {error && (
        <p role="alert" className="text-sm text-red-600">
          {error}
        </p>
      )}

      <div className="flex items-center gap-3">
        <button
          type="submit"
          disabled={submitting}
          className="rounded-md bg-neutral-900 px-4 py-2 text-sm text-white disabled:opacity-50"
        >
          {submitting ? 'Submitting...' : 'Submit review'}
        </button>
        <p className="text-xs text-neutral-500">
          Reviews are moderated. School cannot pay to edit or delete.
        </p>
      </div>
    </form>
  );
}