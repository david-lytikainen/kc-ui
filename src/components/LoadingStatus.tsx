export default function LoadingStatus({ children }: { children: string }) {
  return (
    <span className="d-inline-flex align-items-center gap-2 text-nowrap" role="status">
      <span className="spinner-border spinner-border-sm" aria-hidden="true" />
      {children}
    </span>
  );
}
