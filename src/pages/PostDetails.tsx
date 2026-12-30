/* eslint-disable @typescript-eslint/no-explicit-any */
import { useEffect, useState } from "react";
import { SEO } from "../components/ui/Seo";
import {
  useParams,
  useNavigate,
  useSearchParams,
  useOutletContext,
  useNavigationType,
} from "react-router-dom";
import { motion, AnimatePresence } from "framer-motion";
import { subscribeToPost, subscribeToReplies } from "../lib/firebase";
import { FeedItem } from "../components/feed/FeedItem";
import { SubReplyThread } from "../components/feed/SubReplyThread";
import { useAuth } from "../context/AuthContext";
import { Post } from "../types";
import { getAuthorName } from "../utils";
import { FeedItemSkeleton } from "../components/ui/FeedItemSkeleton";
import { ErrorBoundary } from "../components/ui/ErrorBoundary";
import { toast } from "../lib/toast";
import { ComposeTrigger } from "../components/feed/ComposeTrigger";

let isInitialMount = true;

export const PostDetails = () => {
  const { postId } = useParams<{ postId: string }>();
  const [searchParams] = useSearchParams();
  const highlightReplyId = searchParams.get("reply");
  const highlightSubReplyId = searchParams.get("subreply");
  const navigate = useNavigate();
  const navType = useNavigationType();

  const shouldAnimateInitial = isInitialMount || navType !== "POP";

  useEffect(() => {
    isInitialMount = false;
  }, []);

  // grab the setters from Layout
  const {
    setActiveParent,
    setIsComposeOpen,
    setActiveReplyTo,
    recentlyRepliedToId,
    setRecentlyRepliedToId,
  }: any = useOutletContext();

  const [replies, setReplies] = useState<Post[]>([]);
  const [isLoadingReplies, setIsLoadingReplies] = useState(true);
  const [livePost, setLivePost] = useState<Post | null>(null);
  const [isLoadingPost, setIsLoadingPost] = useState(true);

  // Skeletons should only show if loading takes a while to prevent "flashing"
  const [showPostSkeleton, setShowPostSkeleton] = useState(false);
  const [showRepliesSkeleton, setShowRepliesSkeleton] = useState(false);

  const { user, loading: authLoading } = useAuth();

  useEffect(() => {
    let timeoutId: number;
    if (isLoadingPost || authLoading) {
      timeoutId = setTimeout(
        () => setShowPostSkeleton(true),
        400,
      ) as unknown as number;
    } else {
      setShowPostSkeleton(false);
    }
    return () => clearTimeout(timeoutId);
  }, [isLoadingPost, authLoading]);

  useEffect(() => {
    let t: number;
    if (isLoadingReplies) {
      t = setTimeout(
        () => setShowRepliesSkeleton(true),
        400,
      ) as unknown as number;
    } else {
      setShowRepliesSkeleton(false);
    }
    return () => clearTimeout(t);
  }, [isLoadingReplies]);

  // set the active parent for the FAB when the post loads
  useEffect(() => {
    if (livePost) {
      setActiveParent(livePost);
    }
    // cleanup: reset parent when leaving the thread
    return () => setActiveParent(null);
  }, [livePost, setActiveParent]);

  useEffect(() => {
    if (!postId) return;
    let hasLoaded = false;
    const unsubscribe = subscribeToPost(postId, (post) => {
      if (post) {
        hasLoaded = true;
        setLivePost(post);
      } else {
        // deleting a post from its own page already shows a message
        if (!hasLoaded) toast.info("That post is no longer available.");
        navigate("/", { replace: true });
      }
      setIsLoadingPost(false);
    });
    return () => unsubscribe();
  }, [postId, navigate]);

  useEffect(() => {
    if (!postId) return;
    setIsLoadingReplies(true);

    const unsubscribe = subscribeToReplies(postId, (list) => {
      setReplies(list);
      setIsLoadingReplies(false);
    });

    return () => unsubscribe();
  }, [postId]);

  // Only scroll to the reply if it is the primary target (no sub-reply following it)
  const scrollTargetId = highlightSubReplyId ? null : highlightReplyId;
  const isScrollTargetLoaded = replies.some((r) => r.id === scrollTargetId);

  // not keyed on `replies`, or every list change would scroll back to the target
  useEffect(() => {
    if (!isScrollTargetLoaded) return;

    let cleanUrlTimer: number | undefined;
    const scrollTimer = window.setTimeout(() => {
      const element = document.getElementById(`reply-${scrollTargetId}`);
      if (!element) return;
      element.scrollIntoView({ behavior: "smooth", block: "center" });

      cleanUrlTimer = window.setTimeout(() => {
        const newUrl = window.location.pathname;
        // the Back button relies on the router's history state
        window.history.replaceState(window.history.state, "", newUrl);
      }, 1000);
    }, 300);

    return () => {
      clearTimeout(scrollTimer);
      clearTimeout(cleanUrlTimer);
    };
  }, [scrollTargetId, isScrollTargetLoaded]);

  const handleBack = () => {
    // if there is internal history, go back
    if (window.history.state && window.history.state.idx > 0) {
      navigate(-1);
    } else {
      // mark the landing page as dismissed
      sessionStorage.setItem("landingDismissed", "true");
      navigate("/", { replace: true });
    }
  };

  const postAuthor = getAuthorName(livePost?.authorDisplay);

  return (
    <div className="flex flex-col gap-y-6">
      {livePost && (
        <SEO
          title={`Post by ${postAuthor}`}
          description="Join the conversation!"
        />
      )}

      <header className="fixed inset-x-0 top-0 z-50 flex items-center gap-x-2 border-b border-stone-200 bg-logo-offwhite px-3 pt-[env(safe-area-inset-top)] h-[calc(3.5rem+env(safe-area-inset-top))] rail:static rail:h-auto rail:border-0 rail:bg-transparent rail:p-0">
        <button
          className="p-2 -ml-2 rounded-control text-stone-400 hover:text-stone-900 transition-all active:scale-95"
          onClick={handleBack}
          aria-label="Back"
        >
          <i className="bi bi-arrow-left text-2xl"></i>
        </button>
        <h1 className="text-lg font-bold text-stone-900 tracking-tight">
          Discussion
        </h1>
      </header>

      <main className="flex flex-col gap-y-8">
        <section>
          {showPostSkeleton ? (
            <FeedItemSkeleton />
          ) : livePost ? (
            <ErrorBoundary
              resetKey={livePost}
              onError={() => {
                toast.error("Couldn't open that post.");
                navigate("/", { replace: true });
              }}
            >
              <FeedItem
                item={livePost}
                disableClick={true}
                isReply={false}
                onDiscuss={() => setIsComposeOpen(true)}
              />
            </ErrorBoundary>
          ) : null}
        </section>

        <div className="flex items-center gap-x-4 px-2">
          <h4 className="text-sm font-semibold text-stone-400">Discussion</h4>
          <div className="h-px w-full bg-stone-100"></div>
        </div>

        <section className="flex flex-col gap-y-4">
          <ComposeTrigger
            placeholder="Your thoughts?"
            signedOutPlaceholder="Sign in with your UCLA email to reply"
            className="hidden rail:flex"
          />
          <AnimatePresence initial={shouldAnimateInitial}>
            {showRepliesSkeleton && replies.length === 0 ? (
              <motion.div
                key="skeletons"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                className="flex flex-col gap-y-4"
              >
                {[1, 2].map((i) => (
                  <FeedItemSkeleton key={i} />
                ))}
              </motion.div>
            ) : (
              replies.map((reply) => (
                <motion.div
                  layout
                  key={reply.id}
                  id={`reply-${reply.id}`}
                  initial={shouldAnimateInitial ? { opacity: 0, y: 12 } : false}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, scale: 0.98 }}
                  transition={{ duration: 0.3, ease: "easeOut" }}
                  className="empty:hidden"
                >
                  <ErrorBoundary resetKey={reply}>
                    <FeedItem
                      item={reply}
                      isReply={true}
                      highlighted={
                        highlightReplyId === reply.id && !highlightSubReplyId
                      }
                      onReply={() => {
                        setActiveReplyTo(reply);
                        setIsComposeOpen(true);
                      }}
                    />
                    <SubReplyThread
                      parentPostId={postId!}
                      parentReply={reply}
                      targetSubReplyId={
                        highlightReplyId === reply.id ? highlightSubReplyId : null
                      }
                      recentlyRepliedToId={recentlyRepliedToId}
                      setRecentlyRepliedToId={setRecentlyRepliedToId}
                      onReply={() => {
                        setActiveReplyTo(reply);
                        setIsComposeOpen(true);
                      }}
                    />
                  </ErrorBoundary>
                </motion.div>
              ))
            )}
          </AnimatePresence>
        </section>
      </main>

      {/* takes over from the inline compose box on phones */}
      <div className="fixed inset-x-0 bottom-0 z-50 border-t border-stone-200 bg-logo-offwhite px-3 pt-2.5 pb-[calc(0.625rem+env(safe-area-inset-bottom))] rail:hidden">
        <button
          onClick={() => setIsComposeOpen(true)}
          disabled={!livePost}
          className="w-full rounded-full border border-stone-200 bg-white px-4 py-2.5 text-left text-stone-500"
        >
          {user ? "Your thoughts?" : "Sign in to reply"}
        </button>
      </div>
    </div>
  );
};
