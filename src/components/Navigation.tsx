type NavigationProps = {
  isAuthenticated: boolean;
  onGalleryClick: () => void;
  onCommissionClick: () => void;
  onHomeClick: () => void;
  onProfileClick: () => void;
};


export default function Navigation({ isAuthenticated, onHomeClick, onProfileClick }: NavigationProps) {
  return (
    <header className="site-navbar sticky-top">
      <div className="d-flex position-relative py-3 align-items-center justify-content-center">
        <div className={`text-light fw-bold fs-4 ${window.location.pathname === '/' ? 'text-secondary' : 'text-primary'}`} style={{cursor: "pointer"}} onClick={onHomeClick}>Kyra&apos;s Creations</div>

        {isAuthenticated ? <div className={`position-absolute end-0 fw-bold me-3 me-sm-5 rounded-circle d-flex align-items-center justify-content-center ${window.location.pathname === '/admin/profile' ? 'text-white' : 'border border-secondary'}`} style={{ width: "30px", height: "30px", backgroundColor: window.location.pathname === '/admin/profile' ? '#5f6f3a' : undefined, cursor: 'pointer' }} onClick={onProfileClick}>K</div> : null}
      </div>
    </header>
  );
}
