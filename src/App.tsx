import { MouseEvent, useEffect, useLayoutEffect, useRef, useState } from "react";
import { authApi, User } from "./api";
import AuthPanel from "./components/AuthPanel";
import CommissionRequestForm from "./components/CommissionRequestForm";
import GalleryItemPage from "./components/GalleryItemPage";
import GalleryPreview from "./components/GalleryPreview";
import Navigation from "./components/Navigation";
import OrderPage from "./components/OrderPage";
import PrivacyPolicy from "./components/PrivacyPolicy";
import ProfilePage from "./components/ProfilePage";
import justLogo from "./assets/JUSTLOGOkyra.svg";

type AppView = "home" | "gallery" | "gallery_item" | "login" | "profile" | "order" | "privacy";
const privacyPath = "/privacy-policy";
const contactEmail = "kyrasartistkorner@gmail.com";

function parseRoute(): { view: AppView; orderNumber: string; galleryItemId: number | null } {
  const pathname = window.location.pathname;
  if (pathname === privacyPath || pathname === privacyPath + "/") {
    return { view: "privacy", orderNumber: "", galleryItemId: null };
  }

  if (pathname === "/admin") {
    return { view: "login", orderNumber: "", galleryItemId: null };
  }

  if (pathname === "/admin/profile") {
    return { view: "profile", orderNumber: "", galleryItemId: null };
  }

  if (pathname === "/gallery") {
    return { view: "gallery", orderNumber: "", galleryItemId: null };
  }

  const galleryMatch = pathname.match(/^\/gallery\/(\d+)\/?$/);
  if (galleryMatch) {
    return { view: "gallery_item", orderNumber: "", galleryItemId: Number(galleryMatch[1]) };
  }

  const match = pathname.match(/^\/order\/(KC-[0-9]{9}|[0-9]{6})\/?$/);
  if (match) {
    return { view: "order", orderNumber: match[1], galleryItemId: null };
  }

  return { view: "home", orderNumber: "", galleryItemId: null };
}


export default function App() {
  const initialRoute = parseRoute();
  const [view, setView] = useState<AppView>(initialRoute.view);
  const [orderNumber, setOrderNumber] = useState(initialRoute.orderNumber);
  const [galleryItemId, setGalleryItemId] = useState<number | null>(initialRoute.galleryItemId);
  const [token, setToken] = useState("");
  const [user, setUser] = useState<User | null>(null);
  const [authError, setAuthError] = useState("");
  const [galleryRefreshToken, setGalleryRefreshToken] = useState(0);
  const resetGalleryScroll = useRef(false);

  useLayoutEffect(() => {
    if (!resetGalleryScroll.current) return;
    resetGalleryScroll.current = false;
    // "instant" bypasses Bootstrap's smooth scrolling and predates its TypeScript DOM type.
    window.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior });
  }, [view, galleryItemId]);

  useEffect(() => {
    const storedToken = localStorage.getItem("token");
    if (!storedToken) {
      return;
    }
    const sessionToken = storedToken;

    async function hydrateSession() {
      try {
        const nextUser = await authApi.validateToken(sessionToken);
        setToken(sessionToken);
        setUser(nextUser);
      } catch (nextError) {
        localStorage.removeItem("token");
        setAuthError(nextError instanceof Error ? nextError.message : "Unable to restore session.");
      }
    }

    void hydrateSession();
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      const nextRoute = parseRoute();
      setView(nextRoute.view);
      setOrderNumber(nextRoute.orderNumber);
      setGalleryItemId(nextRoute.galleryItemId);
    };

    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  useEffect(() => {
    if (!user || view !== "login") {
      return;
    }

    window.history.replaceState({}, "", "/admin/profile");
    setView("profile");
  }, [user, view]);

  const showHome = () => {
    window.history.pushState({}, "", "/");
    setView("home");
    setOrderNumber("");
    setGalleryItemId(null);
  };

  const showPrivacyPolicy = (event: MouseEvent<HTMLAnchorElement>) => {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (view === "privacy") return;
    window.history.pushState({}, "", privacyPath);
    setView("privacy");
    setOrderNumber("");
    setGalleryItemId(null);
    window.scrollTo(0, 0);
  };

  const showProfile = (section?: "all-orders") => {
    window.history.pushState({}, "", section === "all-orders" ? "/admin/profile#all-orders" : "/admin/profile");
    setView("profile");
    setOrderNumber("");
    setGalleryItemId(null);
  };

  const showFullGallery = () => {
    if (view === "gallery") return;
    window.history.pushState({}, "", "/gallery");
    resetGalleryScroll.current = true;
    setView("gallery");
    setOrderNumber("");
    setGalleryItemId(null);
  };

  const openGalleryItem = (itemId: number) => {
    if (view === "gallery_item" && galleryItemId === itemId) return;
    window.history.pushState({}, "", `/gallery/${itemId}`);
    resetGalleryScroll.current = true;
    setGalleryItemId(itemId);
    setOrderNumber("");
    setView("gallery_item");
  };

  const openOrder = (nextOrderNumber: string) => {
    window.history.pushState({}, "", `/order/${nextOrderNumber}`);
    setOrderNumber(nextOrderNumber);
    setGalleryItemId(null);
    setView("order");
  };

  const handleAuthed = (nextToken: string, nextUser: User) => {
    setToken(nextToken);
    setUser(nextUser);
    setAuthError("");
    showProfile(window.location.hash === "#all-orders" ? "all-orders" : undefined);
  };

  const handleLogout = () => {
    localStorage.removeItem("token");
    setToken("");
    setUser(null);
    showHome();
  };
  const isMobile = window.innerWidth < 576;
  return (
    <div className="min-vh-100 d-flex flex-column">
      <Navigation
        isAuthenticated={Boolean(user)}
        onGalleryClick={showFullGallery}
        onCommissionClick={showHome}
        onHomeClick={showHome}
        onProfileClick={() => showProfile()}
      />

      <main className="container flex-grow-1 py-4 py-md-5">
        {authError ? <p className="text-danger mb-4">{authError}</p> : null}
        {view === "home" ? (
        <div className="d-grid">
          <div className="hero p-2 p-sm-5 mt-5">
            {/* <object data="/assets/gpt-vines.svg" type="image/svg+xml" className="position-absolute top-0 start-0 w-100 h-100 pe-none" style={{ transform: `${isMobile ? "scale(1.06, 1.06)" : "scale(1.01, 1.02)"}` }}/> */}
            {/* <object data="/assets/gpt-edges.svg" type="image/svg+xml" className="position-absolute top-0 start-0 w-100 h-100 pe-none" style={{ transform: `${isMobile ? "scale(1.06, 1.06)" : "scale(1.01, 1.02)"}` }}/> */}
            {/* <object data="/assets/gpt-half.svg" type="image/svg+xml" className="position-absolute top-0 start-0 w-100 h-100 pe-none" style={{ transform: `${isMobile ? "scale(1.06, 1.06)" : "scale(1.01, 1.02)"}` }}/> */}
            <object data="/assets/gpt-sides.svg" type="image/svg+xml" className="position-absolute top-0 start-0 w-100 h-100 pe-none" style={{ transform: `${isMobile ? "scale(1.03, 1.03)" : "scale(1.01, 1.02)"}` }}/>
          </div>
          <a className="btn btn-outline-primary w-100 mt-1 mb-5 delayed-show" href="#commission">Request a Commission</a>
          
          <div className="mb-5">
            <GalleryPreview refreshToken={galleryRefreshToken} onOpenFullGallery={showFullGallery} onOpenItem={openGalleryItem} onOpenOrder={openOrder} />
          </div>
          <div>
            <CommissionRequestForm onOrderCreated={openOrder} />
          </div>
        </div>
        ) : null}
        {view === "gallery" ? <GalleryPreview mode="full" onOpenItem={openGalleryItem} onOpenOrder={openOrder} onBackToHome={showHome} /> : null}
        {view === "gallery_item" && galleryItemId !== null ? <GalleryItemPage itemId={galleryItemId} onBackToGallery={showFullGallery} onOpenOrder={openOrder} /> : null}
        {view === "login" || (view === "profile" && (!user || !token)) ? <AuthPanel onAuthed={handleAuthed} /> : null}
        {view === "profile" && user && token ? <ProfilePage token={token} user={user} onGalleryChanged={() => setGalleryRefreshToken((current) => current + 1)} onOpenOrder={openOrder} onLogout={handleLogout} /> : null}
        {view === "order" && orderNumber ? <OrderPage key={orderNumber} orderNumber={orderNumber} token={token} onBackToAdmin={() => showProfile("all-orders")} /> : null}
        {view === "privacy" ? <PrivacyPolicy contactEmail={contactEmail} onHomeClick={() => {
          showHome();
          window.scrollTo(0, 0);
        }} /> : null}
      </main>


      <footer className="mt-5 py-2 border-top text-center small" style={{ background: "#F9FAF6" }}>
        <div className="container d-flex justify-content-between align-items-center">
          <img src={justLogo} style={{ height: "55px" }}></img>
        
          <div>
            <p className="small mb-2">- Kyra&apos;s Creations {new Date().getFullYear()} -</p>
            <div className="d-flex justify-content-center gap-3">
              <a className="text-decoration-none small" href={`mailto:${contactEmail}`}>Contact Us</a>
              <a className="text-decoration-none small" href={privacyPath} onClick={showPrivacyPolicy}>Privacy Policy</a>
            </div>
            <a className="d-inline-block fs-5 px-2 py-1" href="https://instagram.com" target="_blank" rel="noreferrer" aria-label="Instagram">
              <i className="fa-brands fa-instagram" aria-hidden="true" />
            </a>
          </div>
          
          <img src={justLogo} style={{ height: "55px" }}></img>
        </div>

      </footer>
    </div>
  );
}
