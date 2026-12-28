import { FormEvent, useEffect, useLayoutEffect, useRef, useState } from "react";

import { galleryApi, GallerySummary } from "../api";
import { normalizeEmailInput } from "../inputFormatting";
import LoadingStatus from "./LoadingStatus";
import RefreshableImage from "./RefreshableImage";


type GalleryPreviewProps = {
  mode?: "preview" | "full";
  refreshToken?: number;
  onOpenItem?: (itemId: number) => void;
  onOpenOrder: (orderNumber: string) => void;
  onOpenFullGallery?: () => void;
  onBackToHome?: () => void;
};


function getItemsPerSlide() {
  if (typeof window === "undefined") {
    return 3;
  }
  return window.innerWidth >= 768 ? 3 : 1;
}


export default function GalleryPreview({ mode = "preview", refreshToken = 0, onOpenFullGallery, onOpenItem, onOpenOrder, onBackToHome }: GalleryPreviewProps) {
  const [items, setItems] = useState<GallerySummary[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [itemsPerSlide, setItemsPerSlide] = useState(getItemsPerSlide);
  const [currentSlide, setCurrentSlide] = useState(0);
  const [inquiryItemId, setInquiryItemId] = useState<number | null>(null);
  const [inquiryItemTitle, setInquiryItemTitle] = useState<string>('');
  const [inquiryEmail, setInquiryEmail] = useState("");
  const [inquiryBody, setInquiryBody] = useState("");
  const [inquiryError, setInquiryError] = useState("");
  const [isSendingInquiry, setIsSendingInquiry] = useState(false);
  const inquiryDialog = useRef<HTMLDialogElement>(null);
  const [checkoutItemId, setCheckoutItemId] = useState<number | null>(null);

  const formatCurrency = (cents: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(cents / 100);
  const slideCount = Math.max(1, Math.ceil(items.length / itemsPerSlide));
  const visibleItems = mode === "full"
    ? items
    : items.slice(currentSlide * itemsPerSlide, (currentSlide + 1) * itemsPerSlide);
  const handleBuy = async (itemId: number) => {
    if (checkoutItemId !== null) return;
    setCheckoutItemId(itemId);
    try {
      setError("");
      const response = await galleryApi.createCheckout(itemId);
      window.location.href = response.url;
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : "Unable to start checkout.");
    } finally {
      setCheckoutItemId(null);
    }
  };

  const openInquiry = (itemId: number, itemTitle: string) => {
    setInquiryItemId(itemId);
    setInquiryItemTitle(itemTitle);
    inquiryDialog.current?.showModal();
  };

  const closeInquiry = () => inquiryDialog.current?.close();

  const resetInquiry = () => {
    setInquiryItemId(null);
    setInquiryEmail("");
    setInquiryBody("");
    setInquiryError("");
  };

  const handleInquiry = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (inquiryItemId === null || isSendingInquiry) return;
    const customerEmail = normalizeEmailInput(inquiryEmail);
    if (!customerEmail || !inquiryBody.trim()) {
      setInquiryError("Email and question message are required.");
      return;
    }

    try {
      setIsSendingInquiry(true);
      setInquiryError("");
      const order = await galleryApi.createInquiry(inquiryItemId, customerEmail, inquiryBody);
      closeInquiry();
      onOpenOrder(order.orderNumber);
    } catch (nextError) {
      setInquiryError(nextError instanceof Error ? nextError.message : "Unable to send question.");
    } finally {
      setIsSendingInquiry(false);
    }
  };

  useEffect(() => {
    let isActive = true;

    async function loadGallery() {
      try {
        setIsLoading(true);
        setError("");

        const nextItems = await galleryApi.listPublic();
        if (isActive) {
          setItems(nextItems);
          setCurrentSlide(0);
        }
      } catch (nextError) {
        if (isActive) {
          setItems([]);
          setError(nextError instanceof Error ? nextError.message : "Unable to load gallery.");
        }
      } finally {
        if (isActive) {
          setIsLoading(false);
        }
      }
    }

    void loadGallery();
    return () => {
      isActive = false;
    };
  }, [refreshToken]);

  // The full grid replaces a short loading screen after the route scroll reset.
  useLayoutEffect(() => {
    if (mode === "full" && !isLoading) {
      window.scrollTo({ top: 0, left: 0, behavior: "instant" as ScrollBehavior });
    }
  }, [mode, isLoading]);

  useEffect(() => {
    if (mode === "full") {
      return;
    }

    const handleResize = () => {
      setItemsPerSlide(getItemsPerSlide());
      setCurrentSlide(0);
    };

    handleResize();
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [mode]);

  return (
    <section id="gallery" className="g-2">

      {mode !== "preview" && onBackToHome ? 
      <button className="btn btn-outline-secondary me-auto mb-4" type="button" onClick={onBackToHome}>
        <i className="fa-solid fa-arrow-left" aria-hidden="true" /> Home
      </button>
      : null}

      {mode === "preview" && <div className="mt-4 mt-sm-5"></div>}
      {/* <div className="d-flex align-items-start gap-4 mt-2 mb-2"> */}
        {/* {mode === "preview" && onOpenFullGallery ? <button className="btn btn-outline-primary text-start fw-bold" type="button" onClick={onOpenFullGallery}>View Full Gallery</button> : null} */}
      {/* </div> */}
      
      <h2 className={`text-center ${mode === "preview" ? "mb-0" : ""}`}>Gallery</h2>

      {mode === "preview" && 
      <div className="text-center mb-1">
        <a className="text-muted small" href="/gallery" onClick={(event) => {
          if (!onOpenFullGallery || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
          event.preventDefault();
          onOpenFullGallery();
        }}>View full Gallery</a>
      </div>
      }
      

      {isLoading ? 
      <p className="text-muted"><LoadingStatus>Loading gallery...</LoadingStatus></p>
      : null}
      {error ? 
      <p className="text-danger">{error}</p> 
      : null}


      {!isLoading && items.length > 0 ? (
      <div className="col-12">
        <div className="row g-3">
        {visibleItems.map((item) => (
          <article className={mode === "full" ? "col-12 col-md-6 col-lg-4" : itemsPerSlide === 1 ? "col-12" : "col-12 col-md-4"} key={item.id}>
            <div className="card h-100 overflow-hidden">
              <button className="p-0 border-0 bg-transparent" type="button" onClick={() => onOpenItem?.(item.id)}>
                <RefreshableImage className="gallery-cover" src={item.imageUrl} alt={item.title} loading="lazy" renew={async () => (await galleryApi.getCover(item.id)).imageUrl} />
              </button>
              

              <div className="p-3">
                <div className="d-flex justify-content-between">
                  <button className="btn btn-link text-primary p-0 text-start text-decoration-none fw-bold" type="button" onClick={() => onOpenItem?.(item.id)}>{item.title}</button>
                  {item.priceCents !== null ? (
                    <div className="mb-0 fw-bold">{formatCurrency(item.priceCents)}</div>
                  ) : null}
                </div>

                <div className="d-flex justify-content-between align-items-end mt-2">
                  <div className="text-muted mb-0">{item.description}</div>
                  {item.priceCents !== null ? (
                  <div className="d-flex justify-content-between gap-2 align-items-center">
                    <div className="d-flex gap-1 align-items-center">
                      <button className="btn btn-outline-primary btn-sm me-1 px-2" type="button" disabled={isSendingInquiry} onClick={() => openInquiry(item.id, item.title)}><i className="fa-solid fa-message" aria-hidden="true" /></button>
                      <button className="btn btn-primary btn-sm px-3" type="button" onClick={() => void handleBuy(item.id)} disabled={checkoutItemId !== null} aria-busy={checkoutItemId === item.id || undefined}>
                        <span className="position-relative">
                          <span className={checkoutItemId === item.id ? "opacity-0" : undefined}>Buy Now</span>
                          {checkoutItemId === item.id && <span className="position-absolute top-50 start-50 translate-middle d-flex" aria-hidden="true"><span className="spinner-border spinner-border-sm" /></span>}
                        </span>
                      </button>
                    </div>
                  </div>
                  ) : 
                  <button className="btn btn-sm invisible" >Buy</button>
                  }
                </div>
              </div>
            </div>
          </article>
        ))}
        </div>
      </div>
      ) : null}

      {mode === "preview" && slideCount > 1 ? (
        <div className="d-flex justify-content-center align-items-center gap-3 mt-2">
          <button className="btn btn-outline-secondary" type="button" onClick={() => setCurrentSlide((current) => (current - 1 + slideCount) % slideCount)}>
            <i className="fa-solid fa-chevron-left"></i>
          </button>
          <span className="small text-muted" aria-live="polite">{currentSlide + 1} / {slideCount}</span>
          <button className="btn btn-outline-secondary" type="button" onClick={() => setCurrentSlide((current) => (current + 1) % slideCount)}>
            <i className="fa-solid fa-chevron-right"></i>
          </button>
        </div>
      ) : null}


      <dialog className="gallery-dialog border rounded-3 shadow p-3" ref={inquiryDialog} onClose={resetInquiry} onCancel={(event) => { if (isSendingInquiry) event.preventDefault(); }}>
        <form className="d-grid gap-2" onSubmit={handleInquiry}>
          <div className="d-flex align-items-start">
            <div className="h5">Inquire about "{inquiryItemTitle}"</div>
            <button className="btn-close ms-auto" type="button" disabled={isSendingInquiry} onClick={closeInquiry} />
          </div>
          <input className="form-control" aria-label="Your email" required value={inquiryEmail} onChange={(event) => setInquiryEmail(normalizeEmailInput(event.target.value))} placeholder="Your email" type="email" autoCapitalize="none" autoCorrect="off" inputMode="email" />
          <textarea className="form-control" required value={inquiryBody} onChange={(event) => setInquiryBody(event.target.value)} placeholder="Question" rows={3} />
          {inquiryError ? <p className="text-danger small mb-0" role="alert">{inquiryError}</p> : null}
          <div className="d-flex gap-2 flex-wrap">
            <button className="btn btn-primary w-100" type="submit" disabled={isSendingInquiry} aria-busy={isSendingInquiry || undefined}>
              <span className="position-relative">
                <span className={isSendingInquiry ? "opacity-0" : undefined}>Send question</span>
                {isSendingInquiry && <span className="position-absolute top-50 start-50 translate-middle d-flex" aria-hidden="true"><span className="spinner-border spinner-border-sm" /></span>}
              </span>
            </button>
          </div>
        </form>
      </dialog>

    </section>
  );
}
