import wordsLogo from "../assets/KYRA'S CREATIONS.svg";
import wordsLogo3 from "../assets/KYRA'S CREATIONS3.000width.svg";
import justLogo from "../assets/JUSTLOGOkyra.svg";
import justKC from "../assets/justKC.svg";

type NavigationProps = {
  isAuthenticated: boolean;
  onGalleryClick: () => void;
  onCommissionClick: () => void;
  onHomeClick: () => void;
  onProfileClick: () => void;
};


export default function Navigation({ isAuthenticated, onHomeClick, onProfileClick }: NavigationProps) {
  const isMobile = window.innerWidth < 768;

  return (
    <header className="site-navbar sticky-top">
      <div className="container d-flex position-relative py-3 align-items-center justify-content-center">
        {/* <div className={`text-light fw-bold fs-4 ${window.location.pathname === '/' ? 'text-secondary' : 'text-primary'}`} style={{cursor: "pointer"}} onClick={onHomeClick}>Kyra&apos;s Creations</div> */}
        
        {/* <img src={wordsLogo} style={{ width: `${isMobile ? "230px" : "300px"}`, cursor: "pointer" }} onClick={onHomeClick}></img> */}
        <img src={wordsLogo3} style={{ width: `${isMobile ? "230px" : "300px"}`, cursor: "pointer" }} onClick={onHomeClick}></img>

        {/* <img src={justLogo} style={{ width: "100px", cursor: "pointer" }} onClick={onHomeClick}></img> */}

        {/* {isMobile ? (
        // <img src={justKC} style={{ width: "70px", cursor: "pointer" }} onClick={onHomeClick}></img>
        <img src={justLogo} style={{ width: "100px", cursor: "pointer" }} onClick={onHomeClick}></img>
        ) :         
        <img src={wordsLogo3} style={{ width: "300px", cursor: "pointer" }} onClick={onHomeClick}></img>
        } */}
        
        
        {/* <img src={justLogo} style={{ width: "100px", cursor: "pointer" }} onClick={onHomeClick}></img> */}

        {isAuthenticated ? <div className={`position-absolute end-0 fw-bold me-3 rounded-circle d-flex align-items-center justify-content-center ${window.location.pathname === '/admin/profile' ? 'text-white' : 'border border-secondary'}`} style={{ width: "30px", height: "30px", backgroundColor: window.location.pathname === '/admin/profile' ? '#5f6f3a' : undefined, cursor: 'pointer' }} onClick={onProfileClick}>K</div> : null}
      </div>
    </header>
  );
}
