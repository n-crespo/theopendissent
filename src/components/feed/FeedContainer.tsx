import { useEffect, useMemo, useCallback } from "react";
import { useFeedSort } from "../../context/FeedSortContext";
import { Post } from "../../types";
import { isDisplayable } from "../../utils";
import { FeedList } from "./FeedList";
import { useOutletContext } from "react-router-dom";

/**
 * Smart container: Orchestrates data fetching and sorting logic.
 *
 * NOTE: usePosts is called in Layout (App.tsx), not here, so the feed state
 * survives navigation between routes. feedState is passed down via outlet context.
 */
export const FeedContainer = () => {
  const { sortType } = useFeedSort();
  const { activeTarget, setActiveTarget, feedState }: any = useOutletContext();
  const { posts, loading, loadMore, hasMore } = feedState;

  // handle auto-scrolling to newly created top-level posts
  useEffect(() => {
    if (activeTarget && !activeTarget.parentId) {
      const timer = setTimeout(() => {
        const el = document.getElementById(`post-${activeTarget.id}`);
        if (el) {
          el.scrollIntoView({ behavior: "smooth", block: "center" });
          setActiveTarget(null);
        }
      }, 400);
      return () => clearTimeout(timer);
    }
  }, [activeTarget, setActiveTarget]);

  // reset scroll position when the user changes the sort order
  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "smooth" });
  }, [sortType]);

  // memoize the load more callback to prevent unnecessary re-renders
  const handleLoadMore = useCallback(() => {
    if (!loading) {
      loadMore();
    }
  }, [loading, loadMore]);

  // broken posts are only dropped here because usePosts counts them to know if
  // there are more
  const filteredPosts = useMemo(
    () => posts.filter((p: Post) => isDisplayable(p)),
    [posts],
  );

  return (
    <FeedList
      posts={filteredPosts}
      loading={loading}
      hasMore={hasMore}
      onLoadMore={handleLoadMore}
      sortType={sortType}
    />
  );
};
