import React, { useCallback, useEffect, useState } from 'react';
import PostCard from '../components/PostCard';
import { CommunityCardSkeleton, PostCardSkeleton } from '../components/Skeletons';
import { ApiError, apiJson } from '../lib/api';
import { formatRelativeTime } from '../lib/time';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import type { Community, FeedPost, UserSearchResult } from '../types/api';

const COMMUNITY_POST_LIMIT = 10;

const CommunityPage: React.FC = () => {
  const { getIdToken, isModerator, profile } = useAuth();
  const toast = useToast();
  const [items, setItems] = useState<Community[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [name, setName] = useState('');
  const [desc, setDesc] = useState('');
  const [type, setType] = useState('custom');

  const [selectedCommunity, setSelectedCommunity] = useState<Community | null>(null);
  const [communityPosts, setCommunityPosts] = useState<FeedPost[]>([]);
  const [people, setPeople] = useState<Record<string, UserSearchResult>>({});
  const [postsError, setPostsError] = useState<string | null>(null);
  const [loadingPosts, setLoadingPosts] = useState(false);
  const [loadingMorePosts, setLoadingMorePosts] = useState(false);
  const [hasMorePosts, setHasMorePosts] = useState(true);

  const [isPostCreateOpen, setIsPostCreateOpen] = useState(false);
  const [postText, setPostText] = useState('');
  const [postImageUrl, setPostImageUrl] = useState('');
  const [postTags, setPostTags] = useState('');
  const [postCreateError, setPostCreateError] = useState<string | null>(null);
  const [isCreatingPost, setIsCreatingPost] = useState(false);

  const load = useCallback(async () => {
    const token = await getIdToken();
    if (!token) {
      setLoading(false);
      return;
    }
    setLoading(true);
    try {
      const list = await apiJson<Community[]>('/communities?limit=50', { token });
      setItems(list);
      setError(null);
    } catch (e) {
      const message = e instanceof ApiError ? e.body : String(e);
      setError(message);
      toast.error({ title: 'Could not load groups.', message });
    } finally {
      setLoading(false);
    }
  }, [getIdToken, toast]);

  const loadPeople = useCallback(async () => {
    const token = await getIdToken();
    if (!token) return;
    const users = await apiJson<UserSearchResult[]>('/users/search?limit=100', { token });
    const next: Record<string, UserSearchResult> = {};
    users.forEach((user) => {
      next[user.uid] = user;
    });
    setPeople(next);
  }, [getIdToken]);

  const loadCommunityPosts = useCallback(
    async (communityId: string, mode: 'replace' | 'append' = 'replace', cursor?: string) => {
      const token = await getIdToken();
      if (!token) return;
      if (mode === 'append' && !cursor) return;

      if (mode === 'append') setLoadingMorePosts(true);
      else setLoadingPosts(true);
      setPostsError(null);

      const params = new URLSearchParams({
        scope: 'community',
        community_id: communityId,
        limit: String(COMMUNITY_POST_LIMIT),
      });
      if (cursor) params.set('cursor', cursor);

      try {
        const list = await apiJson<FeedPost[]>(`/posts?${params.toString()}`, { token });
        setCommunityPosts((current) => {
          if (mode === 'replace') return list;
          const seen = new Set(current.map((post) => post.id));
          return [...current, ...list.filter((post) => !seen.has(post.id))];
        });
        setHasMorePosts(list.length === COMMUNITY_POST_LIMIT);
      } catch (e) {
        const message = e instanceof ApiError ? e.body : String(e);
        setPostsError(message);
        toast.error({ title: 'Could not load community posts.', message });
      } finally {
        setLoadingPosts(false);
        setLoadingMorePosts(false);
      }
    },
    [getIdToken, toast],
  );

  useEffect(() => {
    void load();
    void loadPeople().catch(() => {});
  }, [load, loadPeople]);

  useEffect(() => {
    if (!selectedCommunity) return;
    setCommunityPosts([]);
    setHasMorePosts(true);
    void loadCommunityPosts(selectedCommunity.id);
  }, [loadCommunityPosts, selectedCommunity]);

  useEffect(() => {
    if (!isCreateOpen && !isPostCreateOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (isCreateOpen && !isCreating) setIsCreateOpen(false);
      if (isPostCreateOpen && !isCreatingPost) setIsPostCreateOpen(false);
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isCreateOpen, isCreating, isPostCreateOpen, isCreatingPost]);

  const closeCreateModal = () => {
    if (isCreating) return;
    setIsCreateOpen(false);
    setCreateError(null);
  };

  const closePostCreateModal = () => {
    if (isCreatingPost) return;
    setIsPostCreateOpen(false);
    setPostCreateError(null);
  };

  const create = async () => {
    const token = await getIdToken();
    if (!token || !name.trim() || isCreating) return;

    setIsCreating(true);
    setCreateError(null);
    try {
      await apiJson<Community>('/communities', {
        method: 'POST',
        token,
        body: JSON.stringify({ name: name.trim(), description: desc.trim(), type }),
      });
      setName('');
      setDesc('');
      setType('custom');
      setIsCreateOpen(false);
      await load();
      toast.success('Group created.');
    } catch (e) {
      const message = e instanceof ApiError ? e.body : String(e);
      setCreateError(message);
      toast.error({ title: 'Could not create group.', message });
    } finally {
      setIsCreating(false);
    }
  };

  const createCommunityPost = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!selectedCommunity || !postText.trim() || isCreatingPost) return;
    const token = await getIdToken();
    if (!token) return;

    const tags = postTags
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean);

    setIsCreatingPost(true);
    setPostCreateError(null);
    try {
      const created = await apiJson<FeedPost>('/posts', {
        method: 'POST',
        token,
        body: JSON.stringify({
          text: postText.trim(),
          tags,
          scope: 'community',
          community_id: selectedCommunity.id,
          image_url: postImageUrl.trim() || null,
        }),
      });
      setCommunityPosts((current) => [created, ...current]);
      setPostText('');
      setPostImageUrl('');
      setPostTags('');
      setIsPostCreateOpen(false);
      toast.success('Community post published.');
    } catch (e) {
      const message = e instanceof ApiError ? e.body : String(e);
      setPostCreateError(message);
      toast.error({ title: 'Could not publish community post.', message });
    } finally {
      setIsCreatingPost(false);
    }
  };

  const remove = async (id: string) => {
    if (!confirm('Delete this group?')) return;
    const token = await getIdToken();
    if (!token) return;
    try {
      await apiJson(`/communities/${id}`, { method: 'DELETE', token });
      if (selectedCommunity?.id === id) setSelectedCommunity(null);
      await load();
      toast.success('Group deleted.');
    } catch (e) {
      toast.error(e instanceof ApiError ? e.body : 'Could not delete group.');
    }
  };

  // Prefer the author embedded in the post payload; fall back to people cache.
  const authorName = (post: { author_id?: string; author?: { name?: string } }) => {
    const uid = post.author_id;
    if (post.author?.name) return post.author.name;
    if (!uid) return 'Unknown';
    if (profile?.uid === uid && profile.name) return profile.name;
    return people[uid]?.name ?? uid.slice(0, 8);
  };

  const authorSubtitle = (uid: string | undefined) => {
    if (!uid) return 'Member';
    const user = people[uid];
    if (!user) return profile?.uid === uid ? 'You' : 'Member';
    return `${user.faculty} - ${user.group}`;
  };

  const handlePostUpdated = (updated: FeedPost) => {
    setCommunityPosts((current) => current.map((post) => (post.id === updated.id ? updated : post)));
  };

  const handlePostDeleted = (postId: string) => {
    setCommunityPosts((current) => current.filter((post) => post.id !== postId));
  };

  if (selectedCommunity) {
    const lastPostId = communityPosts[communityPosts.length - 1]?.id;

    return (
      <div className="mx-auto max-w-[900px] pb-10">
        <button
          type="button"
          onClick={() => setSelectedCommunity(null)}
          className="mb-4 text-sm font-semibold text-[#0a66c2] hover:underline"
        >
          Back to groups
        </button>

        <div className="mb-5 rounded-lg border border-black/10 bg-white p-5 shadow-sm">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div>
              <h1 className="text-2xl font-semibold text-[#191919]">{selectedCommunity.name}</h1>
              <p className="mt-1 text-sm text-[#404040]">{selectedCommunity.description}</p>
              <p className="mt-2 text-xs text-[#666666]">
                {selectedCommunity.member_count} members - {selectedCommunity.type}
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setIsPostCreateOpen(true)}
                className="rounded-full bg-[#0a66c2] px-5 py-2 text-sm font-semibold text-white transition hover:bg-[#084f96]"
              >
                New post
              </button>
              {selectedCommunity.is_member ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-green-50 px-4 py-2 text-sm font-semibold text-green-700">
                  <span aria-hidden>✓</span> Joined
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    void (async () => {
                      const token = await getIdToken();
                      if (!token) return;
                      try {
                        await apiJson(`/communities/${selectedCommunity.id}/join`, {
                          method: 'POST',
                          token,
                        });
                        toast.success('Joined.');
                      } catch (e) {
                        if (e instanceof ApiError && e.status === 409) {
                          toast.success('You are already a member.');
                        } else {
                          toast.error(e instanceof ApiError ? e.body : 'Could not join.');
                          return;
                        }
                      }
                      await load();
                    })()
                  }
                  className="rounded-full bg-[#0a66c2] px-5 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-[#084f96]"
                >
                  Join
                </button>
              )}
            </div>
          </div>
        </div>

        {postsError ? (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            {postsError}
          </div>
        ) : null}

        {loadingPosts && communityPosts.length === 0 ? (
          <>
            <PostCardSkeleton />
            <PostCardSkeleton />
          </>
        ) : null}

        {communityPosts.map((post) => (
          <PostCard
            key={post.id}
            postId={post.id}
            authorId={post.author_id}
            authorName={authorName(post)}
            authorSubtitle={authorSubtitle(post.author_id)}
            timeLabel={formatRelativeTime(post.created_at)}
            avatarUrl={
              post.author?.avatar_url ??
              `https://ui-avatars.com/api/?name=${encodeURIComponent(authorName(post))}&background=e9e5df&color=191919`
            }
            text={post.text}
            imageUrl={post.image_url}
            likeCount={post.like_count}
            commentCount={post.comment_count}
            isLikedByMe={post.is_liked_by_me}
            onChanged={() => void loadCommunityPosts(selectedCommunity.id)}
            onDeleted={handlePostDeleted}
            onUpdated={handlePostUpdated}
          />
        ))}

        {loadingMorePosts ? <PostCardSkeleton /> : null}

        {!loadingPosts && !postsError && communityPosts.length === 0 ? (
          <div className="rounded-lg border border-black/10 bg-white p-5 text-center text-sm text-[#666666] shadow-sm">
            No posts in this community yet.
          </div>
        ) : null}

        {!loadingPosts && communityPosts.length > 0 && hasMorePosts ? (
          <div className="mt-2 flex justify-center">
            <button
              type="button"
              onClick={() => void loadCommunityPosts(selectedCommunity.id, 'append', lastPostId)}
              disabled={loadingMorePosts}
              className="rounded-full border border-black/15 bg-white px-5 py-2 text-sm font-semibold text-[#0a66c2] shadow-sm transition hover:bg-[#eef3f8] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {loadingMorePosts ? 'Loading...' : 'Load more'}
            </button>
          </div>
        ) : null}

        {isPostCreateOpen ? (
          <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 px-4 py-8 sm:items-center">
            <button
              type="button"
              aria-label="Close create community post modal"
              className="absolute inset-0 cursor-default"
              onClick={closePostCreateModal}
            />
            <form
              onSubmit={(event) => void createCommunityPost(event)}
              className="relative z-10 w-full max-w-xl rounded-lg bg-white shadow-2xl"
            >
              <div className="flex items-center justify-between border-b border-black/10 px-5 py-4">
                <div>
                  <h2 className="text-lg font-semibold text-[#191919]">Post to {selectedCommunity.name}</h2>
                  <p className="text-sm text-[#666666]">Share an update with this community.</p>
                </div>
                <button
                  type="button"
                  onClick={closePostCreateModal}
                  className="flex h-9 w-9 items-center justify-center rounded-full text-[#666666] transition hover:bg-black/[0.05] hover:text-[#191919]"
                  aria-label="Close"
                >
                  <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2"
                      d="M6 18L18 6M6 6l12 12"
                    />
                  </svg>
                </button>
              </div>
              <div className="space-y-4 px-5 py-4">
                <textarea
                  value={postText}
                  onChange={(event) => setPostText(event.target.value)}
                  placeholder="What do you want to share?"
                  className="min-h-32 w-full resize-y rounded-lg border border-black/15 px-3 py-2 text-sm outline-none transition focus:border-[#0a66c2] focus:ring-1 focus:ring-[#0a66c2]"
                  maxLength={5000}
                  autoFocus
                />
                <div className="grid gap-3 sm:grid-cols-2">
                  <input
                    value={postTags}
                    onChange={(event) => setPostTags(event.target.value)}
                    placeholder="Tags: labs, event"
                    className="h-10 rounded-lg border border-black/15 px-3 text-sm outline-none transition focus:border-[#0a66c2] focus:ring-1 focus:ring-[#0a66c2]"
                  />
                  <input
                    type="url"
                    value={postImageUrl}
                    onChange={(event) => setPostImageUrl(event.target.value)}
                    placeholder="Image URL"
                    className="h-10 rounded-lg border border-black/15 px-3 text-sm outline-none transition focus:border-[#0a66c2] focus:ring-1 focus:ring-[#0a66c2]"
                  />
                </div>
                {postCreateError ? (
                  <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                    {postCreateError}
                  </div>
                ) : null}
              </div>
              <div className="flex justify-end gap-2 border-t border-black/10 px-5 py-4">
                <button
                  type="button"
                  onClick={closePostCreateModal}
                  className="rounded-full border border-black/15 px-4 py-2 text-sm font-semibold text-[#404040] transition hover:bg-black/[0.04]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!postText.trim() || isCreatingPost}
                  className="rounded-full bg-[#0a66c2] px-5 py-2 text-sm font-semibold text-white transition hover:bg-[#084f96] disabled:cursor-not-allowed disabled:bg-[#8ab7e2]"
                >
                  {isCreatingPost ? 'Posting...' : 'Post'}
                </button>
              </div>
            </form>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[900px]">
      <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold text-[#191919]">Groups</h1>
          <p className="text-sm text-[#666666]">Create, join, and read community feeds.</p>
        </div>
        <button
          type="button"
          onClick={() => {
            setIsCreateOpen(true);
            setCreateError(null);
          }}
          className="rounded-full bg-[#0a66c2] px-5 py-2 text-sm font-semibold text-white transition hover:bg-[#084f96]"
        >
          Create group
        </button>
      </div>

      {error ? <p className="mb-4 text-sm text-red-600">{error}</p> : null}

      <div className="grid gap-4 sm:grid-cols-2">
        {loading && items.length === 0
          ? Array.from({ length: 4 }).map((_, index) => <CommunityCardSkeleton key={index} />)
          : null}

        {items.map((g) => (
          <article
            key={g.id}
            className="flex flex-col rounded-lg border border-black/10 bg-white p-5 shadow-sm"
          >
            <div className="flex items-start justify-between gap-2">
              <h2 className="text-lg font-semibold text-[#191919]">{g.name}</h2>
              <span className="shrink-0 text-xs text-[#666666]">{g.member_count} members</span>
            </div>
            <p className="mt-2 flex-1 text-sm text-[#404040]">{g.description}</p>
            <div className="mt-4 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => setSelectedCommunity(g)}
                className="rounded-full bg-[#0a66c2] px-4 py-1.5 text-sm font-semibold text-white"
              >
                Open feed
              </button>
              {g.is_member ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-green-50 px-3 py-1.5 text-sm font-semibold text-green-700">
                  <span aria-hidden>✓</span> Joined
                </span>
              ) : (
                <button
                  type="button"
                  onClick={() =>
                    void (async () => {
                      const token = await getIdToken();
                      if (!token) return;
                      try {
                        await apiJson(`/communities/${g.id}/join`, { method: 'POST', token });
                        toast.success('Joined.');
                      } catch (e) {
                        if (e instanceof ApiError && e.status === 409) {
                          toast.success('You are already a member.');
                        } else {
                          toast.error(e instanceof ApiError ? e.body : 'Could not join.');
                          return;
                        }
                      }
                      await load();
                    })()
                  }
                  className="rounded-full bg-[#0a66c2] px-4 py-1.5 text-sm font-semibold text-white shadow-sm transition hover:bg-[#084f96]"
                >
                  Join
                </button>
              )}
              {isModerator ? (
                <button
                  type="button"
                  onClick={() => void remove(g.id)}
                  className="rounded-full border border-red-200 px-4 py-1.5 text-sm font-semibold text-red-700"
                >
                  Delete
                </button>
              ) : null}
            </div>
          </article>
        ))}
      </div>

      {!loading && !error && items.length === 0 ? (
        <div className="mt-4 rounded-lg border border-black/10 bg-white p-5 text-sm text-[#666666] shadow-sm">
          No groups yet.
        </div>
      ) : null}

      {isCreateOpen ? (
        <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/45 px-4 py-8 sm:items-center">
          <button
            type="button"
            aria-label="Close create community modal"
            className="absolute inset-0 cursor-default"
            onClick={closeCreateModal}
          />
          <form
            onSubmit={(event) => {
              event.preventDefault();
              void create();
            }}
            className="relative z-10 w-full max-w-lg rounded-lg bg-white shadow-2xl"
          >
            <div className="flex items-center justify-between border-b border-black/10 px-5 py-4">
              <div>
                <h2 className="text-lg font-semibold text-[#191919]">Create group</h2>
                <p className="text-sm text-[#666666]">Start a new community for classmates.</p>
              </div>
              <button
                type="button"
                onClick={closeCreateModal}
                className="flex h-9 w-9 items-center justify-center rounded-full text-[#666666] transition hover:bg-black/[0.05] hover:text-[#191919]"
                aria-label="Close"
              >
                <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="2"
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>
            </div>

            <div className="space-y-4 px-5 py-4">
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[#191919]">Name</span>
                <input
                  className="w-full rounded-lg border border-black/15 bg-white px-3 py-2 text-sm text-[#191919] outline-none transition focus:border-[#0a66c2] focus:ring-1 focus:ring-[#0a66c2]"
                  placeholder="Group name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  required
                  autoFocus
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[#191919]">Description</span>
                <textarea
                  className="min-h-24 w-full resize-y rounded-lg border border-black/15 bg-white px-3 py-2 text-sm text-[#191919] outline-none transition focus:border-[#0a66c2] focus:ring-1 focus:ring-[#0a66c2]"
                  placeholder="What is this group about?"
                  value={desc}
                  onChange={(e) => setDesc(e.target.value)}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-semibold text-[#191919]">Type</span>
                <select
                  className="h-10 w-full rounded-lg border border-black/15 bg-white px-3 text-sm text-[#191919] outline-none transition focus:border-[#0a66c2] focus:ring-1 focus:ring-[#0a66c2]"
                  value={type}
                  onChange={(e) => setType(e.target.value)}
                >
                  <option value="custom">Custom</option>
                  <option value="study">Study</option>
                  <option value="faculty">Faculty</option>
                  <option value="project">Project</option>
                </select>
              </label>

              {createError ? (
                <div className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
                  {createError}
                </div>
              ) : null}
            </div>

            <div className="flex justify-end gap-2 border-t border-black/10 px-5 py-4">
              <button
                type="button"
                onClick={closeCreateModal}
                className="rounded-full border border-black/15 px-4 py-2 text-sm font-semibold text-[#404040] transition hover:bg-black/[0.04]"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={!name.trim() || isCreating}
                className="rounded-full bg-[#0a66c2] px-5 py-2 text-sm font-semibold text-white transition hover:bg-[#084f96] disabled:cursor-not-allowed disabled:bg-[#8ab7e2]"
              >
                {isCreating ? 'Creating...' : 'Create group'}
              </button>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
};

export default CommunityPage;
