import { ReactNode } from "react";
import { Post } from "../../types";
import { ErrorBoundary } from "../ui/ErrorBoundary";

interface FeedItemBoundaryProps {
  item: Post;
  children: ReactNode;
}

/** Swaps a post or reply that can't be rendered for a small notice card. */
export const FeedItemBoundary = ({ item, children }: FeedItemBoundaryProps) => (
  <ErrorBoundary
    // every database update produces a new item, so a repaired one recovers
    resetKey={item}
    fallback={
      <div className="flex items-center gap-x-3 bg-white border border-stone-200 shadow-sm rounded-card p-[clamp(1rem,3vw,1.25rem)] text-sm text-stone-500">
        <i className="bi bi-exclamation-circle text-lg text-stone-400"></i>
        <p>This {item.parentPostId ? "reply" : "post"} can't be displayed.</p>
      </div>
    }
  >
    {children}
  </ErrorBoundary>
);
