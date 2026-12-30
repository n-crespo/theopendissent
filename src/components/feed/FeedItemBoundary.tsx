import { ReactNode } from "react";
import { Post } from "../../types";
import { useOwnedPosts } from "../../context/OwnedPostsContext";
import { usePostActions } from "../../hooks/usePostActions";
import { ErrorBoundary } from "../ui/ErrorBoundary";

interface FeedItemBoundaryProps {
  item: Post;
  children: ReactNode;
}

const BrokenItemNotice = ({ item }: { item: Post }) => {
  const isOwner = useOwnedPosts().has(item.id);
  const { triggerDelete } = usePostActions(item);
  const noun = item.parentPostId ? "reply" : "post";

  return (
    <div className="flex items-center gap-x-3 bg-white border border-stone-200 shadow-sm rounded-card p-[clamp(1rem,3vw,1.25rem)] text-sm text-stone-500">
      <i className="bi bi-exclamation-circle text-lg text-stone-400"></i>
      <p>This {noun} couldn't be displayed.</p>
      {isOwner && (
        <button
          onClick={(e) => {
            e.stopPropagation();
            triggerDelete();
          }}
          className="ml-auto -my-2 -mr-2 p-2 rounded-control text-stone-400 hover:text-logo-red hover:bg-red-50 transition-colors"
          aria-label={`Delete ${noun}`}
          title={`Delete ${noun}`}
        >
          <i className="bi bi-x-lg text-base"></i>
        </button>
      )}
    </div>
  );
};

export const FeedItemBoundary = ({ item, children }: FeedItemBoundaryProps) => (
  <ErrorBoundary
    // every database update produces a new item, so a repaired one recovers
    resetKey={item}
    fallback={<BrokenItemNotice item={item} />}
  >
    {children}
  </ErrorBoundary>
);
