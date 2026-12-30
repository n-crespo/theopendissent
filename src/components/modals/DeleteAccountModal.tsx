import { useEffect, useState } from "react";
import { deleteUserAccount } from "../../lib/firebase";
import { useAuth } from "../../context/AuthContext";
import { LoadingDots } from "../ui/LoadingDots";

interface Props {
  onClose: () => void;
  /** reports when deletion is running, so the dialog can't be dismissed */
  onBusyChange: (isBusy: boolean) => void;
}

const CONFIRMATION_PHRASE = "I want to delete my account";

export const DeleteAccountModal = ({ onClose, onBusyChange }: Props) => {
  const { user } = useAuth();
  const [inputValue, setInputValue] = useState("");
  const [deleteContent, setDeleteContent] = useState(true);
  const [isDeleting, setIsDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    onBusyChange(isDeleting);
    return () => onBusyChange(false);
  }, [isDeleting, onBusyChange]);

  const isConfirmed = inputValue === CONFIRMATION_PHRASE;

  const handleDelete = async () => {
    if (!isConfirmed || !user) return;

    setIsDeleting(true);
    setError(null);

    try {
      await deleteUserAccount(deleteContent);
      window.location.href = "/"; // Force a full page refresh to clear all local state
    } catch (err: any) {
      console.error("Account deletion error:", err);
      setError(
        err.message ||
          "An unexpected error occurred while deleting your account.",
      );
      setIsDeleting(false);
    }
  };

  return (
    <div className="flex flex-col gap-6">
      <div className="text-center">
        <h2 className="text-xl font-semibold text-stone-900">
          Delete your account?
        </h2>
        <p className="mt-1 text-sm text-stone-500">This can't be undone.</p>
      </div>

      <fieldset disabled={isDeleting}>
        <legend className="mb-1 text-sm font-semibold text-stone-900">
          Your posts and replies
        </legend>
        {[
          { value: true, label: "Delete them all" },
          { value: false, label: 'Keep them up as "Anonymous User"' },
        ].map(({ value, label }) => (
          <label
            key={label}
            className="flex cursor-pointer items-center gap-3 py-2 text-sm text-stone-700"
          >
            <input
              type="radio"
              name="delete-content"
              checked={deleteContent === value}
              onChange={() => setDeleteContent(value)}
              className="h-4 w-4 shrink-0 cursor-pointer accent-logo-red"
            />
            {label}
          </label>
        ))}
      </fieldset>

      <div>
        <label
          htmlFor="delete-confirmation"
          className="mb-2 block text-sm font-semibold text-stone-900"
        >
          Type "{CONFIRMATION_PHRASE}" to confirm
        </label>
        <input
          id="delete-confirmation"
          type="text"
          autoComplete="off"
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          disabled={isDeleting}
          className="w-full rounded-control border border-stone-200 px-4 py-2.5 text-base text-stone-900 outline-none transition-colors focus:border-logo-blue focus:ring-1 focus:ring-logo-blue/10 disabled:text-stone-500"
        />
      </div>

      {error && (
        <p role="alert" className="text-sm leading-relaxed text-danger">
          {error}
        </p>
      )}

      <div className="flex flex-col gap-2">
        <button
          onClick={handleDelete}
          disabled={!isConfirmed || isDeleting}
          className="inline-flex w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-logo-red px-4 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-danger disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-logo-red"
        >
          {isDeleting ? (
            <>
              <LoadingDots />
              Deleting...
            </>
          ) : (
            "Delete account"
          )}
        </button>

        <button
          onClick={onClose}
          disabled={isDeleting}
          className="w-full rounded-full px-4 py-2 text-sm font-semibold text-stone-600 transition-colors hover:bg-stone-100 disabled:opacity-50 disabled:hover:bg-transparent"
        >
          Cancel
        </button>
      </div>
    </div>
  );
};
