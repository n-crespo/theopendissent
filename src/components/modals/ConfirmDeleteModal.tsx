import { Badge } from "../ui/Badge";

interface ConfirmDeleteModalProps {
  onClose: () => void;
  onConfirm: () => void;
  itemName: string;
  authorDisplay?: string;
  isThreadAuthor?: boolean;
}

export const ConfirmDeleteModal = ({
  itemName,
  authorDisplay = "Anonymous User",
  isThreadAuthor = false,
  onConfirm,
  onClose,
}: ConfirmDeleteModalProps) => {
  return (
    <div className="flex flex-col">
      <h2 className="text-xl font-semibold mb-6 text-stone-900 text-center">
        Delete this post?
      </h2>

      <div className="w-full bg-white rounded-card p-4 mb-6 flex flex-col border border-stone-200 shadow-sm">
        <div className="flex items-center gap-x-3 mb-3">
          <div className="h-10 w-10 bg-stone-100 rounded-control flex items-center justify-center text-stone-500 shrink-0 border border-stone-200/50">
            <i className="bi bi-person-fill text-lg"></i>
          </div>
          <div className="flex flex-col">
            <span className="text-sm font-semibold text-stone-900 leading-tight flex items-center gap-x-1.5">
              <Badge label="You" variant="blue" />
              {isThreadAuthor && <Badge label="Author" variant="green" />}
              <span>
                {authorDisplay && authorDisplay !== "Anonymous User"
                  ? authorDisplay
                  : "Anonymous User"}
              </span>
            </span>
            <div className="flex items-center flex-wrap gap-x-1 text-2xs text-stone-400 font-medium tracking-tight">
              <span>Just now</span>
            </div>
          </div>
        </div>

        <div className="text-base text-stone-700 leading-relaxed whitespace-pre-wrap break-words">
          {itemName || "this item"}
        </div>
      </div>

      <p className="text-sm text-stone-500 text-center mb-6 leading-relaxed">
        This action is permanent and cannot be undone.
      </p>

      <div className="w-full flex flex-col gap-2">
        <button
          className="inline-flex w-full items-center justify-center rounded-full bg-logo-red px-4 py-2.5 text-sm font-semibold text-white cursor-pointer transition-colors hover:bg-danger"
          onClick={() => {
            onConfirm();
            onClose();
          }}
        >
          Delete permanently
        </button>

        <button
          className="w-full rounded-full px-4 py-2 text-sm font-semibold text-stone-600 transition-colors hover:bg-stone-100"
          onClick={onClose}
        >
          Nevermind, keep it
        </button>
      </div>
    </div>
  );
};
