import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ApiError, apiJson } from '../lib/api';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import type { Comment, FeedPost, LikeResponse, Report } from '../types/api';

interface PostCardProps {
  postId: string;
  authorId: string;
  authorName: string;
  authorSubtitle: string;
  timeLabel: string;
  avatarUrl: string;
  text: string;
  imageUrl?: string | null;
  likeCount: number;
  commentCount: number;
  /** Whether the current viewer has already liked this post — drives the
   *  filled "Liked" state on initial render. */
  isLikedByMe?: boolean;
  /** When set, renders a "from <community>" badge on the post. */
  communityName?: string | null;
  onChanged?: () => void;
  onDeleted?: (postId: string) => void;
  onUpdated?: (post: FeedPost) => void;
}

const PostCard: React.FC<PostCardProps> = ({
  postId,
  authorId,
  authorName,
  authorSubtitle,
  timeLabel,
  avatarUrl,
  text,
  imageUrl,
  likeCount: initialLikes,
  commentCount: initialCommentCount,
  isLikedByMe = false,
  communityName,
  onChanged,
  onDeleted,
  onUpdated,
}) => {
  const { profile, getIdToken } = useAuth();
  const toast = useToast();
  const [likes, setLikes] = useState(initialLikes);
  const [commentCount, setCommentCount] = useState(initialCommentCount);
  const [showComments, setShowComments] = useState(false);
  const [comments, setComments] = useState<Comment[]>([]);
  const [commentInput, setCommentInput] = useState('');
  const [liked, setLiked] = useState(isLikedByMe);
  const [showReportForm, setShowReportForm] = useState(false);
  const [reportReason, setReportReason] = useState('');
  const [reportError, setReportError] = useState<string | null>(null);
  const [reportSuccess, setReportSuccess] = useState(false);
  const [isReporting, setIsReporting] = useState(false);
  const [showActions, setShowActions] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [editText, setEditText] = useState(text);
  const [editImageUrl, setEditImageUrl] = useState(imageUrl ?? '');
  const [editImageLoadFailed, setEditImageLoadFailed] = useState(false);
  const [postImageLoadFailed, setPostImageLoadFailed] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const isAuthor = profile?.uid === authorId;

  useEffect(() => {
    setLikes(initialLikes);
    setCommentCount(initialCommentCount);
    setLiked(isLikedByMe);
  }, [initialLikes, initialCommentCount, isLikedByMe, postId]);

  useEffect(() => {
    setEditText(text);
    setEditImageUrl(imageUrl ?? '');
    setEditImageLoadFailed(false);
    setPostImageLoadFailed(false);
    setShowReportForm(false);
    setReportReason('');
    setReportError(null);
    setReportSuccess(false);
    setIsEditing(false);
    setShowActions(false);
    setActionError(null);
  }, [imageUrl, postId, text]);

  const loadComments = useCallback(async () => {
    const token = await getIdToken();
    if (!token) return;
    const list = await apiJson<Comment[]>(`/posts/${postId}/comments?limit=50`, { token });
    setComments(list);
  }, [getIdToken, postId]);

  useEffect(() => {
    if (showComments) void loadComments();
  }, [showComments, loadComments]);

  const handleLike = async () => {
    const token = await getIdToken();
    if (!token) return;
    try {
      const res = await apiJson<LikeResponse>(`/posts/${postId}/like`, { method: 'POST', token });
      setLikes(res.like_count);
      setLiked(res.liked);
      onChanged?.();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.body : 'Could not update like.');
    }
  };

  const handleAddComment = async (e: React.FormEvent) => {
    e.preventDefault();
    const t = commentInput.trim();
    if (!t) return;
    const token = await getIdToken();
    if (!token) return;
    try {
      await apiJson<Comment>(`/posts/${postId}/comments`, {
        method: 'POST',
        token,
        body: JSON.stringify({ text: t }),
      });
      setCommentInput('');
      setCommentCount((c) => c + 1);
      await loadComments();
      onChanged?.();
      toast.success('Comment added.');
    } catch (err) {
      toast.error(err instanceof ApiError ? err.body : 'Could not add comment.');
    }
  };

  const handleReportPost = async (e: React.FormEvent) => {
    e.preventDefault();
    const reason = reportReason.trim();
    if (!reason || isReporting) return;

    const token = await getIdToken();
    if (!token) return;

    setIsReporting(true);
    setReportError(null);
    setReportSuccess(false);
    try {
      await apiJson<Report>('/reports', {
        method: 'POST',
        token,
        body: JSON.stringify({
          entity_type: 'post',
          entity_id: postId,
          reason,
        }),
      });
      setReportReason('');
      setShowReportForm(false);
      setReportSuccess(true);
      toast.success('Report submitted.');
    } catch (err) {
      const message = err instanceof ApiError ? err.body : 'Could not submit report.';
      setReportError(message);
      toast.error(message);
    } finally {
      setIsReporting(false);
    }
  };

  const handleEditPost = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedText = editText.trim();
    if (!trimmedText || isSaving) return;

    const token = await getIdToken();
    if (!token) return;

    setIsSaving(true);
    setActionError(null);
    try {
      const updated = await apiJson<FeedPost>(`/posts/${postId}`, {
        method: 'PATCH',
        token,
        body: JSON.stringify({
          text: trimmedText,
          image_url: editImageUrl.trim() || null,
        }),
      });
      onUpdated?.(updated);
      setIsEditing(false);
      toast.success('Post updated.');
    } catch (err) {
      const message = err instanceof ApiError ? err.body : 'Could not update post.';
      setActionError(message);
      toast.error(message);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeletePost = async () => {
    if (isDeleting || !confirm('Delete this post?')) return;

    const token = await getIdToken();
    if (!token) return;

    setIsDeleting(true);
      setActionError(null);
    try {
      await apiJson(`/posts/${postId}`, { method: 'DELETE', token });
      onDeleted?.(postId);
      toast.success('Post deleted.');
    } catch (err) {
      const message = err instanceof ApiError ? err.body : 'Could not delete post.';
      setActionError(message);
      toast.error(message);
      setIsDeleting(false);
    }
  };

  const cancelEdit = () => {
    setEditText(text);
    setEditImageUrl(imageUrl ?? '');
    setEditImageLoadFailed(false);
    setIsEditing(false);
    setActionError(null);
  };

  const meAvatar =
    profile?.avatar_url ??
    `https://ui-avatars.com/api/?name=${encodeURIComponent(profile?.name ?? 'Me')}&background=0a66c2&color=fff`;

  return (
    <div className="mb-6 rounded-lg border border-black/10 bg-white p-5 shadow-sm transition-shadow hover:shadow-md">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Link to={`/profile/${authorId}`} aria-label={`Open ${authorName}'s profile`}>
            <img
              src={avatarUrl}
              alt=""
              className="h-11 w-11 shrink-0 rounded-full object-cover transition hover:opacity-90"
            />
          </Link>
          <div className="min-w-0">
            <Link
              to={`/profile/${authorId}`}
              className="block truncate text-[15px] font-bold text-gray-900 hover:text-[#0a66c2] hover:underline"
            >
              {authorName}
            </Link>
            <p className="truncate text-xs text-gray-500">
              {authorSubtitle} - {timeLabel}
            </p>
            {communityName ? (
              <p className="mt-0.5 inline-flex items-center gap-1 text-[11px] font-semibold text-[#0a66c2]">
                <span aria-hidden>↳</span> in {communityName}
              </p>
            ) : null}
          </div>
        </div>

        {isAuthor ? (
          <div className="relative shrink-0">
            <button
              type="button"
              onClick={() => setShowActions((open) => !open)}
              aria-label="Post actions"
              className="flex h-9 w-9 items-center justify-center rounded-full text-gray-500 transition hover:bg-black/[0.04] hover:text-gray-900"
            >
              <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M12 6.75h.01M12 12h.01M12 17.25h.01"
                />
              </svg>
            </button>
            {showActions ? (
              <div className="absolute right-0 z-10 mt-1 w-36 overflow-hidden rounded-lg border border-black/10 bg-white py-1 text-sm shadow-lg">
                <button
                  type="button"
                  onClick={() => {
                    setIsEditing(true);
                    setShowActions(false);
                    setActionError(null);
                  }}
                  className="block w-full px-4 py-2 text-left font-medium text-gray-700 hover:bg-black/[0.04]"
                >
                  Edit
                </button>
                <button
                  type="button"
                  onClick={() => void handleDeletePost()}
                  disabled={isDeleting}
                  className="block w-full px-4 py-2 text-left font-medium text-red-700 hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60"
                >
                  {isDeleting ? 'Deleting...' : 'Delete'}
                </button>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {actionError ? (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
          {actionError}
        </div>
      ) : null}

      {isEditing ? (
        <form onSubmit={(e) => void handleEditPost(e)} className="mb-4 space-y-3">
          <textarea
            value={editText}
            onChange={(e) => setEditText(e.target.value)}
            className="min-h-28 w-full resize-y rounded-lg border border-black/15 bg-white px-3 py-2 text-[15px] leading-relaxed text-gray-800 outline-none transition focus:border-[#0a66c2] focus:ring-1 focus:ring-[#0a66c2]"
            maxLength={5000}
          />
          <input
            type="url"
            value={editImageUrl}
            onChange={(e) => {
              setEditImageUrl(e.target.value);
              setEditImageLoadFailed(false);
            }}
            placeholder="Image URL"
            className="w-full rounded-lg border border-black/15 bg-white px-3 py-2 text-sm text-gray-800 outline-none transition focus:border-[#0a66c2] focus:ring-1 focus:ring-[#0a66c2]"
          />
          {editImageUrl.trim() && !editImageLoadFailed ? (
            <div className="overflow-hidden rounded-lg border border-black/10">
              <img
                src={editImageUrl.trim()}
                alt=""
                onLoad={() => setEditImageLoadFailed(false)}
                onError={() => setEditImageLoadFailed(true)}
                className="max-h-56 w-full object-cover"
              />
            </div>
          ) : null}
          {editImageUrl.trim() && editImageLoadFailed ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-800">
              Image preview could not be loaded. Check the URL or try another image link.
            </div>
          ) : null}
          <div className="flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={cancelEdit}
              className="rounded-full border border-black/15 px-4 py-2 text-sm font-semibold text-gray-700 transition hover:bg-black/[0.04]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!editText.trim() || isSaving}
              className="rounded-full bg-[#0a66c2] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#084f96] disabled:cursor-not-allowed disabled:bg-[#8ab7e2]"
            >
              {isSaving ? 'Saving...' : 'Save'}
            </button>
          </div>
        </form>
      ) : (
        <>
          <p className="mb-4 text-[15px] leading-relaxed text-gray-800">{text}</p>

          {imageUrl && !postImageLoadFailed ? (
            <div className="mb-4 overflow-hidden rounded-xl border border-gray-100">
              <img
                src={imageUrl}
                alt=""
                onLoad={() => setPostImageLoadFailed(false)}
                onError={() => setPostImageLoadFailed(true)}
                className="max-h-[400px] w-full object-cover"
              />
            </div>
          ) : null}
        </>
      )}

      <div className="mb-3 flex items-center justify-between border-b border-gray-100 pb-3 text-xs text-gray-500">
        <span>{likes} likes</span>
        <span>{commentCount} comments</span>
      </div>

      <div className="flex justify-between gap-2">
        <button
          type="button"
          onClick={() => void handleLike()}
          className={`flex flex-1 items-center justify-center gap-2 rounded-lg py-2 text-sm font-medium transition-colors ${
            liked ? 'bg-[#eef3f8] text-[#0a66c2]' : 'text-[#666666] hover:bg-black/[0.04]'
          }`}
        >
          <svg
            className={`h-5 w-5 ${liked ? 'fill-current' : ''}`}
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
              d="M4.318 6.318a4.5 4.5 0 000 6.364L12 20.364l7.682-7.682a4.5 4.5 0 00-6.364-6.364L12 7.636l-1.318-1.318a4.5 4.5 0 00-6.364 0z"
            />
          </svg>
          {liked ? 'Liked' : 'Like'}
        </button>
        <button
          type="button"
          onClick={() => setShowComments(!showComments)}
          className={`flex flex-1 items-center justify-center gap-2 rounded-lg py-2 text-sm font-medium transition-colors ${
            showComments ? 'bg-black/[0.06] text-[#191919]' : 'text-[#666666] hover:bg-black/[0.04]'
          }`}
        >
          <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
              d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"
            />
          </svg>
          Comment
        </button>
        <button
          type="button"
          onClick={() => {
            setShowReportForm((open) => !open);
            setReportError(null);
            setReportSuccess(false);
          }}
          className={`flex flex-1 items-center justify-center gap-2 rounded-lg py-2 text-sm font-medium transition-colors ${
            showReportForm ? 'bg-red-50 text-red-700' : 'text-[#666666] hover:bg-black/[0.04]'
          }`}
        >
          <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth="2"
              d="M12 9v4m0 4h.01M10.29 3.86L1.82 18a2 2 0 001.71 3h16.94a2 2 0 001.71-3L13.71 3.86a2 2 0 00-3.42 0z"
            />
          </svg>
          Report
        </button>
      </div>

      {reportSuccess ? (
        <div className="mt-3 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-700">
          Report submitted.
        </div>
      ) : null}

      {showReportForm ? (
        <form onSubmit={(e) => void handleReportPost(e)} className="mt-4 rounded-lg border border-red-100 bg-red-50/60 p-3">
          <label className="block">
            <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-red-700">
              Report reason
            </span>
            <textarea
              value={reportReason}
              onChange={(e) => setReportReason(e.target.value)}
              placeholder="Describe what is wrong with this post"
              className="min-h-20 w-full resize-y rounded-lg border border-red-200 bg-white px-3 py-2 text-sm text-gray-800 outline-none transition focus:border-red-500 focus:ring-1 focus:ring-red-500"
              maxLength={1000}
            />
          </label>
          {reportError ? (
            <div className="mt-2 rounded-lg border border-red-200 bg-white px-3 py-2 text-sm text-red-700">
              {reportError}
            </div>
          ) : null}
          <div className="mt-3 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setShowReportForm(false);
                setReportReason('');
                setReportError(null);
              }}
              className="rounded-full border border-black/15 px-4 py-2 text-sm font-semibold text-gray-700 transition hover:bg-black/[0.04]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!reportReason.trim() || isReporting}
              className="rounded-full bg-red-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-red-700 disabled:cursor-not-allowed disabled:bg-red-300"
            >
              {isReporting ? 'Submitting...' : 'Submit report'}
            </button>
          </div>
        </form>
      ) : null}

      {showComments ? (
        <div className="mt-4 border-t border-gray-100 pt-4">
          <div className="mb-4 max-h-[300px] space-y-3 overflow-y-auto pr-2">
            {comments.length ? (
              comments.map((c) => {
                const displayName = c.author?.name ?? c.author_id.slice(0, 8);
                const avatarSrc =
                  c.author?.avatar_url ??
                  `https://ui-avatars.com/api/?name=${encodeURIComponent(displayName)}&size=64`;
                return (
                  <div key={c.id} className="flex gap-2.5">
                    <Link to={`/profile/${c.author_id}`} aria-label={`Open ${displayName}'s profile`}>
                      <img
                        src={avatarSrc}
                        alt=""
                        className="h-8 w-8 shrink-0 rounded-full object-cover transition hover:opacity-90"
                      />
                    </Link>
                    <div className="flex-1 rounded-2xl rounded-tl-none bg-gray-50 px-3.5 py-2">
                      <Link
                        to={`/profile/${c.author_id}`}
                        className="block text-[13px] font-bold text-gray-900 hover:text-[#0a66c2] hover:underline"
                      >
                        {displayName}
                      </Link>
                      <p className="mt-0.5 text-[13px] leading-snug text-gray-700">{c.text}</p>
                    </div>
                  </div>
                );
              })
            ) : (
              <p className="py-2 text-center text-xs text-gray-400">No comments yet.</p>
            )}
          </div>
          {profile ? (
            <form onSubmit={(e) => void handleAddComment(e)} className="flex items-center gap-2">
              <img src={meAvatar} alt="" className="h-8 w-8 shrink-0 rounded-full" />
              <div className="relative flex-1">
                <input
                  type="text"
                  placeholder="Add a comment..."
                  value={commentInput}
                  onChange={(e) => setCommentInput(e.target.value)}
                  className="w-full rounded-full border border-transparent bg-[#f3f2ef] py-2 pl-4 pr-10 text-sm outline-none transition-all focus:border-[#0a66c2] focus:bg-white focus:ring-1 focus:ring-[#0a66c2]"
                />
                <button
                  type="submit"
                  disabled={!commentInput.trim()}
                  className={`absolute right-2 top-1.5 rounded-full p-1 transition-colors ${
                    commentInput.trim() ? 'text-[#0a66c2] hover:bg-[#eef3f8]' : 'text-[#999999]'
                  }`}
                >
                  <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="2"
                      d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8"
                    />
                  </svg>
                </button>
              </div>
            </form>
          ) : null}
        </div>
      ) : null}
    </div>
  );
};

export default PostCard;
