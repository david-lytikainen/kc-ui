import { ComponentPropsWithoutRef } from "react";

type PendingButtonProps = ComponentPropsWithoutRef<"button"> & { pending: boolean };

export default function PendingButton({ className, pending, disabled, children, ...props }: PendingButtonProps) {
  return (
    <button className={className} {...props} disabled={disabled || pending} aria-busy={pending || undefined}>
      <span className="position-relative">
        <span className={pending ? "opacity-0" : undefined}>{children}</span>
        <span className={`position-absolute top-50 start-50 translate-middle ${pending ? "d-flex" : "d-none"}`} aria-hidden="true">
          <span className="spinner-border spinner-border-sm" />
        </span>
      </span>
    </button>
  );
}
