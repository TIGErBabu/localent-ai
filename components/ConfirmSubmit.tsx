"use client";

// A form whose submit is gated by a native confirm() dialog, so a stray
// click cannot fire a destructive server action (close post, admin
// remove). The confirm runs in the browser only — the server action
// re-checks everything, so posting the action directly without the
// dialog still hits the same guards.
export default function ConfirmSubmit({
  action,
  message,
  buttonLabel,
  buttonClassName,
  hidden,
}: {
  action: (fd: FormData) => void;
  message: string;
  buttonLabel: string;
  buttonClassName: string;
  hidden: Record<string, string>;
}) {
  return (
    <form
      action={action}
      onSubmit={(e) => {
        if (!window.confirm(message)) e.preventDefault();
      }}
    >
      {Object.entries(hidden).map(([k, v]) => (
        <input key={k} type="hidden" name={k} value={v} />
      ))}
      <button type="submit" className={buttonClassName}>
        {buttonLabel}
      </button>
    </form>
  );
}
