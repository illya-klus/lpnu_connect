import React from 'react';

const SkeletonBlock: React.FC<{ className: string }> = ({ className }) => (
  <div className={`animate-pulse rounded bg-gray-200 ${className}`} />
);

export const PostCardSkeleton: React.FC = () => (
  <div className="mb-6 rounded-lg border border-black/10 bg-white p-5 shadow-sm">
    <div className="mb-4 flex items-center gap-3">
      <SkeletonBlock className="h-11 w-11 rounded-full" />
      <div className="min-w-0 flex-1 space-y-2">
        <SkeletonBlock className="h-4 w-32" />
        <SkeletonBlock className="h-3 w-44" />
      </div>
    </div>
    <div className="space-y-2">
      <SkeletonBlock className="h-4 w-full" />
      <SkeletonBlock className="h-4 w-11/12" />
      <SkeletonBlock className="h-4 w-2/3" />
    </div>
    <SkeletonBlock className="mt-4 h-48 w-full rounded-lg" />
    <div className="mt-4 flex gap-2 border-t border-gray-100 pt-3">
      <SkeletonBlock className="h-9 flex-1 rounded-lg" />
      <SkeletonBlock className="h-9 flex-1 rounded-lg" />
      <SkeletonBlock className="h-9 flex-1 rounded-lg" />
    </div>
  </div>
);

export const ProfileHeaderSkeleton: React.FC = () => (
  <div className="overflow-hidden rounded-lg border border-black/10 bg-white shadow-sm">
    <SkeletonBlock className="h-36 w-full rounded-none sm:h-44" />
    <div className="relative px-4 pb-6 sm:px-6">
      <SkeletonBlock className="-mt-14 h-28 w-28 rounded-full border-4 border-white sm:h-32 sm:w-32" />
      <div className="mt-4 space-y-2">
        <SkeletonBlock className="h-7 w-48" />
        <SkeletonBlock className="h-4 w-56" />
        <SkeletonBlock className="h-4 w-64" />
      </div>
    </div>
  </div>
);

export const CommunityCardSkeleton: React.FC = () => (
  <div className="rounded-lg border border-black/10 bg-white p-5 shadow-sm">
    <div className="mb-4 flex items-start justify-between gap-3">
      <SkeletonBlock className="h-6 w-36" />
      <SkeletonBlock className="h-4 w-20" />
    </div>
    <div className="space-y-2">
      <SkeletonBlock className="h-4 w-full" />
      <SkeletonBlock className="h-4 w-10/12" />
    </div>
    <div className="mt-5 flex gap-2">
      <SkeletonBlock className="h-8 w-20 rounded-full" />
      <SkeletonBlock className="h-8 w-24 rounded-full" />
    </div>
  </div>
);
