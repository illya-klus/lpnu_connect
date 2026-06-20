import React, { useCallback, useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import PostCard from '../components/PostCard';
import { PostCardSkeleton, ProfileHeaderSkeleton } from '../components/Skeletons';
import { useAuth } from '../context/AuthContext';
import { useToast } from '../context/ToastContext';
import { ApiError, apiJson } from '../lib/api';
import { formatRelativeTime } from '../lib/time';
import type { FeedPost, Profile as ProfileType } from '../types/api';

/** Public profile shape returned by GET /users/{uid}. */
interface PublicProfile {
  uid: string;
  name: string;
  faculty: string;
  dept?: string | null;
  course: number;
  group: string;
  bio?: string | null;
  interests: string[];
  avatar_url?: string | null;
  role: string;
  telegram?: string | null;
  phone?: string | null;
  show_contacts?: boolean;
}

const Profile: React.FC = () => {
  const { getIdToken, profile: ownProfile, updateProfile } = useAuth();
  const toast = useToast();
  const { uid: routeUid } = useParams<{ uid: string }>();
  // `isOwn` flips when we're either at /profile (no uid) or /profile/:uid where
  // uid happens to match the logged-in user.
  const isOwn = !routeUid || routeUid === ownProfile?.uid;
  const [otherProfile, setOtherProfile] = useState<PublicProfile | null>(null);
  const [otherProfileError, setOtherProfileError] = useState<string | null>(null);
  const [loadingOther, setLoadingOther] = useState(!isOwn);

  // The "profile" we render below is either our own or a fetched public one.
  const profile: ProfileType | PublicProfile | null = isOwn ? ownProfile : otherProfile;
  const [posts, setPosts] = useState<FeedPost[]>([]);
  const [postsError, setPostsError] = useState<string | null>(null);
  const [loadingPosts, setLoadingPosts] = useState(true);
  const [isEditingProfile, setIsEditingProfile] = useState(false);
  const [profileName, setProfileName] = useState('');
  const [profileFaculty, setProfileFaculty] = useState('');
  const [profileDept, setProfileDept] = useState('');
  const [profileCourse, setProfileCourse] = useState(1);
  const [profileGroup, setProfileGroup] = useState('');
  const [profileBio, setProfileBio] = useState('');
  const [profileInterests, setProfileInterests] = useState('');
  const [profileAvatarUrl, setProfileAvatarUrl] = useState('');
  const [avatarFileError, setAvatarFileError] = useState<string | null>(null);
  const [profileTelegram, setProfileTelegram] = useState('');
  const [profilePhone, setProfilePhone] = useState('');
  const [profileShowContacts, setProfileShowContacts] = useState(false);
  const [profileSaveError, setProfileSaveError] = useState<string | null>(null);
  const [profileSaveMessage, setProfileSaveMessage] = useState<string | null>(null);
  const [isSavingProfile, setIsSavingProfile] = useState(false);

  // When viewing someone else's profile, fetch it.
  useEffect(() => {
    if (isOwn) {
      setOtherProfile(null);
      setOtherProfileError(null);
      setLoadingOther(false);
      return;
    }
    let cancelled = false;
    const run = async () => {
      const token = await getIdToken();
      if (!token || !routeUid) return;
      setLoadingOther(true);
      setOtherProfileError(null);
      try {
        const data = await apiJson<PublicProfile>(`/users/${encodeURIComponent(routeUid)}`, { token });
        if (!cancelled) setOtherProfile(data);
      } catch (e) {
        if (cancelled) return;
        const message = e instanceof ApiError ? e.body : String(e);
        setOtherProfileError(message);
        toast.error({ title: 'Could not load profile.', message });
      } finally {
        if (!cancelled) setLoadingOther(false);
      }
    };
    void run();
    return () => {
      cancelled = true;
    };
  }, [isOwn, routeUid, getIdToken, toast]);

  const loadUserPosts = useCallback(async () => {
    const targetUid = isOwn ? ownProfile?.uid : otherProfile?.uid;
    if (!targetUid) {
      setLoadingPosts(false);
      return;
    }

    const token = await getIdToken();
    if (!token) {
      setLoadingPosts(false);
      return;
    }

    setLoadingPosts(true);
    setPostsError(null);
    try {
      const list = await apiJson<FeedPost[]>('/posts?limit=100', { token });
      setPosts(list.filter((post) => post.author_id === targetUid));
    } catch (e) {
      const message = e instanceof ApiError ? e.body : String(e);
      setPostsError(message);
      toast.error({ title: 'Could not load profile posts.', message });
    } finally {
      setLoadingPosts(false);
    }
  }, [getIdToken, isOwn, ownProfile?.uid, otherProfile?.uid, toast]);

  useEffect(() => {
    void loadUserPosts();
  }, [loadUserPosts]);

  useEffect(() => {
    if (!isOwn || !ownProfile) return;
    setProfileName(ownProfile.name);
    setProfileFaculty(ownProfile.faculty);
    setProfileDept(ownProfile.dept ?? '');
    setProfileCourse(ownProfile.course);
    setProfileGroup(ownProfile.group);
    setProfileBio(ownProfile.bio ?? '');
    setProfileInterests(ownProfile.interests.join(', '));
    setProfileAvatarUrl(ownProfile.avatar_url ?? '');
    setAvatarFileError(null);
    setProfileTelegram(ownProfile.telegram ?? '');
    setProfilePhone(ownProfile.phone ?? '');
    setProfileShowContacts(Boolean(ownProfile.show_contacts));
    setProfileSaveError(null);
    setProfileSaveMessage(null);
  }, [isOwn, ownProfile]);

  if (!profile) {
    if (otherProfileError && !loadingOther) {
      return (
        <div className="mx-auto max-w-[780px] py-12 text-center text-sm text-[#666666]">
          User not found.
        </div>
      );
    }
    return (
      <div className="mx-auto max-w-[780px] pb-10">
        <ProfileHeaderSkeleton />
        <section className="mt-4">
          <div className="mb-3 flex items-center justify-between">
            <div className="h-6 w-24 animate-pulse rounded bg-gray-200" />
            <div className="h-4 w-16 animate-pulse rounded bg-gray-200" />
          </div>
          <PostCardSkeleton />
          <PostCardSkeleton />
        </section>
      </div>
    );
  }

  const email = isOwn && ownProfile ? String(ownProfile.email ?? '') : '';
  const avatarUrl =
    profile.avatar_url ?? `https://ui-avatars.com/api/?name=${encodeURIComponent(profile.name)}`;
  const handlePostUpdated = (updated: FeedPost) => {
    setPosts((current) => current.map((post) => (post.id === updated.id ? updated : post)));
  };
  const handlePostDeleted = (postId: string) => {
    setPosts((current) => current.filter((post) => post.id !== postId));
  };
  const field =
    'w-full rounded-lg border border-black/15 bg-white px-3 py-2 text-sm text-[#191919] outline-none transition focus:border-[#0a66c2] focus:ring-1 focus:ring-[#0a66c2]';
  const resetProfileForm = () => {
    if (!ownProfile) return;
    setProfileName(ownProfile.name);
    setProfileFaculty(ownProfile.faculty);
    setProfileDept(ownProfile.dept ?? '');
    setProfileCourse(ownProfile.course);
    setProfileGroup(ownProfile.group);
    setProfileBio(ownProfile.bio ?? '');
    setProfileInterests(ownProfile.interests.join(', '));
    setProfileAvatarUrl(ownProfile.avatar_url ?? '');
    setAvatarFileError(null);
    setProfileTelegram(ownProfile.telegram ?? '');
    setProfilePhone(ownProfile.phone ?? '');
    setProfileShowContacts(Boolean(ownProfile.show_contacts));
    setProfileSaveError(null);
    setProfileSaveMessage(null);
  };
  const handleProfileSave = async (event: React.FormEvent) => {
    event.preventDefault();
    const interests = profileInterests
      .split(',')
      .map((interest) => interest.trim())
      .filter(Boolean);

    setIsSavingProfile(true);
    setProfileSaveError(null);
    setProfileSaveMessage(null);
    try {
      await updateProfile({
        name: profileName.trim(),
        faculty: profileFaculty.trim(),
        dept: profileDept.trim() || null,
        course: profileCourse,
        group: profileGroup.trim(),
        bio: profileBio.trim() || null,
        interests,
        avatar_url: profileAvatarUrl.trim() || null,
        telegram: profileTelegram.trim() || null,
        phone: profilePhone.trim() || null,
        show_contacts: profileShowContacts,
      });
      setIsEditingProfile(false);
      setProfileSaveMessage('Profile updated.');
      toast.success('Profile updated.');
    } catch (e) {
      const message = e instanceof ApiError ? e.body : String(e);
      setProfileSaveError(message);
      toast.error({ title: 'Could not update profile.', message });
    } finally {
      setIsSavingProfile(false);
    }
  };
  const handleAvatarFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;

    setAvatarFileError(null);
    if (!file.type.startsWith('image/')) {
      setAvatarFileError('Choose an image file.');
      toast.error('Choose an image file.');
      return;
    }
    if (file.size > 1_500_000) {
      setAvatarFileError('Choose an image under 1.5 MB.');
      toast.error('Choose an image under 1.5 MB.');
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setProfileAvatarUrl(reader.result);
      }
    };
    reader.onerror = () => {
      setAvatarFileError('Could not read this image.');
      toast.error('Could not read this image.');
    };
    reader.readAsDataURL(file);
    event.target.value = '';
  };

  return (
    <div className="mx-auto max-w-[780px] pb-10">
      <div className="overflow-hidden rounded-lg border border-black/10 bg-white shadow-sm">
        <div className="h-36 bg-gradient-to-r from-[#0a66c2] to-[#70b5f9] sm:h-44" />
        <div className="relative px-4 pb-6 sm:px-6">
          <img
            src={avatarUrl}
            alt=""
            className="-mt-14 h-28 w-28 rounded-full border-4 border-white object-cover shadow-md sm:h-32 sm:w-32"
          />
          <div className="mt-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
              <div>
                <h1 className="text-2xl font-semibold text-[#191919]">{profile.name}</h1>
                {email ? <p className="text-sm text-[#666666]">{email}</p> : null}
              </div>
              {isOwn ? (
                <button
                  type="button"
                  onClick={() => {
                    if (isEditingProfile) resetProfileForm();
                    setIsEditingProfile((editing) => !editing);
                  }}
                  className="rounded-full border border-black/15 px-4 py-2 text-sm font-semibold text-[#0a66c2] transition hover:bg-[#eef3f8]"
                >
                  {isEditingProfile ? 'Cancel edit' : 'Edit profile'}
                </button>
              ) : null}
            </div>
            <p className="mt-1 text-sm text-[#404040]">
              {profile.faculty} - {profile.group} - course {profile.course}
            </p>
            {profile.dept ? <p className="mt-1 text-sm text-[#666666]">{profile.dept}</p> : null}
            {profile.show_contacts ? (
              <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-sm text-[#404040]">
                {profile.telegram ? <span>Telegram: {profile.telegram}</span> : null}
                {profile.phone ? <span>Phone: {profile.phone}</span> : null}
              </div>
            ) : null}
            {profile.interests.length > 0 ? (
              <div className="mt-3 flex flex-wrap gap-2">
                {profile.interests.map((interest) => (
                  <span
                    key={interest}
                    className="rounded-full bg-[#eef3f8] px-3 py-1 text-xs font-semibold text-[#0a66c2]"
                  >
                    {interest}
                  </span>
                ))}
              </div>
            ) : null}
            <p className="mt-2 text-xs font-semibold uppercase text-[#0a66c2]">
              Role: {profile.role}
            </p>
          </div>
        </div>
      </div>

      {profile.bio ? (
        <div className="mt-4 rounded-lg border border-black/10 bg-white p-5 shadow-sm">
          <h2 className="text-lg font-semibold">About</h2>
          <p className="mt-2 text-sm text-[#404040]">{profile.bio}</p>
        </div>
      ) : null}

      {isOwn && isEditingProfile ? (
        <form
          onSubmit={(event) => void handleProfileSave(event)}
          className="mt-4 rounded-lg border border-black/10 bg-white p-5 shadow-sm"
        >
          <div className="mb-4">
            <h2 className="text-lg font-semibold text-[#191919]">Edit profile</h2>
            <p className="text-sm text-[#666666]">Update your public profile information.</p>
          </div>

          <div className="mb-5 flex flex-col gap-4 rounded-lg border border-black/10 bg-[#f7f7f7] p-4 sm:flex-row sm:items-center">
            <img
              src={
                profileAvatarUrl.trim() ||
                profile.avatar_url ||
                `https://ui-avatars.com/api/?name=${encodeURIComponent(profileName || profile.name)}`
              }
              alt=""
              className="h-20 w-20 shrink-0 rounded-full border border-black/10 bg-white object-cover"
            />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-[#191919]">Avatar</p>
              <p className="text-xs text-[#666666]">Upload an image or paste an avatar URL.</p>
              <div className="mt-3 flex flex-col gap-2 sm:flex-row">
                <label className="inline-flex cursor-pointer items-center justify-center rounded-full bg-[#0a66c2] px-4 py-2 text-sm font-semibold text-white transition hover:bg-[#084f96]">
                  Upload image
                  <input
                    type="file"
                    accept="image/*"
                    onChange={handleAvatarFileChange}
                    className="sr-only"
                  />
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setProfileAvatarUrl('');
                    setAvatarFileError(null);
                  }}
                  className="rounded-full border border-black/15 px-4 py-2 text-sm font-semibold text-[#404040] transition hover:bg-black/[0.04]"
                >
                  Remove avatar
                </button>
              </div>
              {avatarFileError ? (
                <p className="mt-2 text-sm text-red-700">{avatarFileError}</p>
              ) : null}
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[#191919]">Name</span>
              <input
                className={field}
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                required
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[#191919]">Faculty</span>
              <input
                className={field}
                value={profileFaculty}
                onChange={(e) => setProfileFaculty(e.target.value)}
                required
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[#191919]">Department</span>
              <input
                className={field}
                value={profileDept}
                onChange={(e) => setProfileDept(e.target.value)}
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[#191919]">Course</span>
              <input
                className={field}
                type="number"
                min={1}
                max={6}
                value={profileCourse}
                onChange={(e) => setProfileCourse(Number(e.target.value))}
                required
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[#191919]">Group</span>
              <input
                className={field}
                value={profileGroup}
                onChange={(e) => setProfileGroup(e.target.value)}
                required
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[#191919]">Telegram</span>
              <input
                className={field}
                value={profileTelegram}
                onChange={(e) => setProfileTelegram(e.target.value)}
                placeholder="@username"
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[#191919]">Phone</span>
              <input
                className={field}
                value={profilePhone}
                onChange={(e) => setProfilePhone(e.target.value)}
                placeholder="+380..."
              />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-semibold text-[#191919]">Interests</span>
              <input
                className={field}
                value={profileInterests}
                onChange={(e) => setProfileInterests(e.target.value)}
                placeholder="frontend, ai, robotics"
              />
            </label>
            <label className="block sm:col-span-2">
              <span className="mb-1 block text-xs font-semibold text-[#191919]">Avatar URL</span>
              <input
                className={field}
                value={profileAvatarUrl}
                onChange={(e) => {
                  setProfileAvatarUrl(e.target.value);
                  setAvatarFileError(null);
                }}
                placeholder="https://..."
              />
            </label>
          </div>

          <label className="mt-4 block">
            <span className="mb-1 block text-xs font-semibold text-[#191919]">Bio</span>
            <textarea
              className={`${field} min-h-24 resize-y`}
              value={profileBio}
              onChange={(e) => setProfileBio(e.target.value)}
            />
          </label>

          <label className="mt-4 flex items-center gap-3 rounded-lg border border-black/10 bg-[#f7f7f7] px-3 py-2">
            <input
              type="checkbox"
              checked={profileShowContacts}
              onChange={(e) => setProfileShowContacts(e.target.checked)}
              className="h-4 w-4 rounded border-black/20 text-[#0a66c2] focus:ring-[#0a66c2]"
            />
            <span className="text-sm font-medium text-[#191919]">Show contacts on my profile</span>
          </label>

          {profileSaveError ? (
            <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {profileSaveError}
            </div>
          ) : null}

          <div className="mt-5 flex flex-wrap justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                resetProfileForm();
                setIsEditingProfile(false);
              }}
              className="rounded-full border border-black/15 px-4 py-2 text-sm font-semibold text-[#404040] transition hover:bg-black/[0.04]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={
                isSavingProfile ||
                !profileName.trim() ||
                !profileFaculty.trim() ||
                !profileGroup.trim()
              }
              className="rounded-full bg-[#0a66c2] px-5 py-2 text-sm font-semibold text-white transition hover:bg-[#084f96] disabled:cursor-not-allowed disabled:bg-[#8ab7e2]"
            >
              {isSavingProfile ? 'Saving...' : 'Save profile'}
            </button>
          </div>
        </form>
      ) : null}

      {profileSaveMessage && !isEditingProfile ? (
        <div className="mt-4 rounded-lg border border-green-200 bg-green-50 px-3 py-2 text-sm text-green-700">
          {profileSaveMessage}
        </div>
      ) : null}

      <section className="mt-4">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="text-lg font-semibold text-[#191919]">Posts</h2>
          <span className="text-sm text-[#666666]">{posts.length} total</span>
        </div>

        {postsError ? (
          <div className="mb-4 rounded-lg border border-red-200 bg-red-50 p-4 text-sm text-red-800">
            {postsError}
          </div>
        ) : null}

        {loadingPosts && posts.length === 0 ? (
          <>
            <PostCardSkeleton />
            <PostCardSkeleton />
          </>
        ) : null}

        {!loadingPosts && !postsError && posts.length === 0 ? (
          <div className="rounded-lg border border-black/10 bg-white p-5 text-sm text-[#666666] shadow-sm">
            No posts yet.
          </div>
        ) : null}

        {posts.map((post) => (
          <PostCard
            key={post.id}
            postId={post.id}
            authorId={post.author_id}
            authorName={profile.name}
            authorSubtitle={`${profile.faculty} - ${profile.group}`}
            timeLabel={formatRelativeTime(post.created_at)}
            avatarUrl={avatarUrl}
            text={post.text}
            imageUrl={post.image_url}
            likeCount={post.like_count}
            commentCount={post.comment_count}
            isLikedByMe={post.is_liked_by_me}
            onChanged={loadUserPosts}
            onDeleted={handlePostDeleted}
            onUpdated={handlePostUpdated}
          />
        ))}
      </section>
    </div>
  );
};

export default Profile;
